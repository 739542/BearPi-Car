"""Offline timed-v1 transport tests. No physical car or network required."""
import sys
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
import unittest
from pathlib import Path
from threading import Event, Thread
from unittest.mock import patch
from urllib.error import URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import run_car_route as route


class TimedDriveTest(unittest.TestCase):
    actions = [('right', 20, -20, .109), ('forward', 20, 20, 1.785)]

    def setUp(self):
        self.calls = []
        self.clock = 0.
        self.ends = {}
        self.lose = set()

    def sleep(self, seconds):
        self.clock += seconds

    def post(self, cmd):
        self.calls.append(cmd)
        if cmd == 'arm':
            return {'session': '3', 'timed': 1}
        if cmd == 'stop':
            return {}
        verb, session, number, *args = cmd.split()
        self.assertEqual(session, '3')
        self.assertIn(verb, ('timed', 'progress'))
        if verb == 'timed':
            self.assertNotIn(number, self.ends)
            self.assertTrue(all(t <= self.clock for t in self.ends.values()))
            self.ends[number] = self.clock + int(args[2]) / 1000
        if cmd in self.lose:
            self.lose.remove(cmd)
            self.sleep(.35)
            raise URLError(TimeoutError())
        return {'seq': int(number), 'state': 'done' if self.clock >= self.ends[number] else 'running'}

    def execute(self, post):
        with patch.object(route.time, 'monotonic', lambda: self.clock), patch.object(route.time, 'sleep', self.sleep):
            route.execute(self.actions, post)

    def test_lost_move_and_progress_replies(self):
        self.lose = {'timed 3 1 20 -20 109', 'progress 3 2'}
        self.execute(self.post)
        self.assertEqual([c for c in self.calls if c.startswith('timed')],
                         ['timed 3 1 20 -20 109', 'timed 3 2 20 20 1785'])
        self.assertEqual(self.calls[-1], 'stop')
        self.assertGreaterEqual(self.clock, self.ends['2'])

    def test_wrong_receipt(self):
        def post(cmd):
            data = self.post(cmd)
            if cmd.startswith('progress'):
                data.update(seq=2, state='done')
            return data
        with self.assertRaises(OSError):
            self.execute(post)
        self.assertEqual(list(self.ends), ['1'])
        self.assertEqual(self.calls[-1], 'stop')

    def test_cup_2_to_cup_lost_start_over_http(self):
        # Match the actual scene. Drop the retreat before the board accepts it.
        self.actions = [('backward', -20, -20, .500), ('left', -20, 20, .409),
                        ('forward', 20, 20, 1.487)]
        commands = []
        board = self
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                cmd = self.rfile.read(int(self.headers['Content-Length'])).decode()
                commands.append(cmd)
                if cmd.startswith('timed') and len(commands) == 2:
                    return
                if self.path != '/control' or self.headers.get('X-Car-Control') != '1':
                    self.send_error(403)
                    return
                if cmd == 'progress 3 1' and not board.ends:
                    self.send_response(409)
                    data = {'code': 'busy'}
                else:
                    self.send_response(200)
                    data = board.post(cmd)
                raw = json.dumps(data).encode()
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        with HTTPServer(('127.0.0.1', 0), Handler) as server:
            worker = Thread(target=server.serve_forever, args=(.02,))
            worker.start()
            try:
                with patch.object(route, 'CAR_CONTROL', f'http://127.0.0.1:{server.server_port}/control'):
                    self.execute(route.car_poster())
            finally:
                server.shutdown()
                worker.join()
        self.assertEqual(commands[:4], ['arm', 'timed 3 1 -20 -20 500', 'progress 3 1', 'timed 3 1 -20 -20 500'])
        self.assertEqual(list(self.ends), ['1', '2', '3'])
        self.assertEqual(commands[-1], 'stop')

    def test_never_retry_after_ack_or_stop_or_expiry(self):
        for code, ack, delay in [('busy', True, 0), ('segment_interrupted', False, 0),
                                 ('stop_pending', False, 0), ('rejected', False, 0),
                                 ('busy', False, .60)]:
            with self.subTest(code=code, ack=ack, delay=delay):
                commands = []
                def post(cmd):
                    commands.append(cmd)
                    if cmd.startswith('timed'):
                        if ack:
                            return {'seq': 1, 'state': 'running'}
                        self.sleep(delay)
                        raise ConnectionResetError()
                    if cmd.startswith('progress'):
                        raise route.ControlRejected(409, code)
                    return self.post(cmd)
                with self.assertRaisesRegex(OSError, code):
                    self.execute(post)
                self.assertEqual(commands, ['arm', 'timed 3 1 20 -20 109', 'progress 3 1', 'stop'])

    def test_late_acceptance_conflict_only_queries_again(self):
        commands = []
        def post(cmd):
            commands.append(cmd)
            if len(commands) == 2:
                raise ConnectionResetError()
            if len(commands) == 3:
                self.post(commands[1])  # original accepted after the progress check
                raise route.ControlRejected(409, 'busy')
            if len(commands) == 4:
                raise route.ControlRejected(409, 'busy')
            return self.post(cmd)
        self.execute(post)
        self.assertEqual(commands[1], commands[3])
        self.assertEqual(commands[4], 'progress 3 1')
        self.assertEqual(list(self.ends), ['1', '2'])

    def test_stop(self):
        cancel = Event()
        def post(cmd):
            data = self.post(cmd)
            if cmd.startswith('timed'):
                cancel.set()
            return data
        route.execute(self.actions, post, cancel)
        self.assertEqual(self.calls, ['arm', 'timed 3 1 20 -20 109', 'stop'])

    def test_disconnect(self):
        def post(cmd):
            if cmd.startswith('progress'):
                raise TimeoutError()
            return self.post(cmd)
        with self.assertRaises(OSError):
            self.execute(post)
        self.assertEqual(self.calls, ['arm', 'timed 3 1 20 -20 109', 'stop'])

    def test_legacy(self):
        def post(cmd):
            self.calls.append(cmd)
            return {'session': '7'}
        self.execute(post)
        self.assertEqual(self.calls[1], 'drive 7 1 20 -20')
        self.assertEqual(self.calls[-1], 'stop')


if __name__ == '__main__':
    unittest.main()
