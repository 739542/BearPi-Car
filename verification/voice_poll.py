"""Exercise the gateway's car polling against a local HTTP server."""

from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import sys
from threading import Event, Thread
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import voice_gateway


class CarPollingTest(unittest.TestCase):
    def test_live_switch_stops_gets_and_discards_commands_until_empty(self):
        shutdown, online, received = Event(), Event(), Event()
        late, release, resumed = Event(), Event(), Event()
        paths, commands = [], []
        replies = iter((7, 24, None, 8, 5))

        class Car(BaseHTTPRequestHandler):
            def do_GET(self):
                paths.append(self.path)
                if self.path == "/voice/status":
                    if online.is_set():
                        resumed.set()
                    data = b'{"version":"v13"}'
                else:
                    command = next(replies, None)
                    if command == 5:
                        late.set()
                        release.wait(1)
                    data = b'{"command_id":%d}' % command if command else b""
                self.send_response(200 if data else 204)
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *args):
                pass

        g = voice_gateway.VoiceGateway(None, 0, 0, 20, None, post=lambda _: {}, scene_voice=True)
        g.switchable_mailbox = True

        def report(state):
            g.report_car_connection(state)
            if state == "online":
                online.set()

        def submit(command):
            commands.append(command)
            if command == 8:
                received.set()
            return 202, {}

        g.submit = submit
        with HTTPServer(("127.0.0.1", 0), Car) as car:
            base = f"http://127.0.0.1:{car.server_port}"
            g.car_status_url = base + "/voice/status"
            server = Thread(target=car.serve_forever)
            reader = Thread(target=voice_gateway.read_car_tasks,
                            args=(base + "/tasks/next", g, shutdown, report))
            server.start()
            reader.start()
            try:
                self.assertTrue(online.wait(2))
                self.assertEqual(paths, ["/voice/status"])
                self.assertEqual(g.set_voice_enabled({"enabled": True})[0], 200)
                self.assertTrue(received.wait(2))
                self.assertFalse(g.status()["voice_starting"])
                self.assertTrue(late.wait(2))
                self.assertEqual(g.set_voice_enabled({"enabled": False})[0], 200)
                release.set()
                self.assertTrue(resumed.wait(2))
                self.assertEqual(paths, ["/voice/status"] + ["/tasks/next"] * 5 + ["/voice/status"])
                self.assertEqual(commands, [24, 8])
            finally:
                release.set()
                shutdown.set()
                g.voice_changed.set()
                reader.join()
                car.shutdown()
                server.join()

    def test_voice_off_skips_status_checks_during_movement(self):
        g = voice_gateway.VoiceGateway(None, 0, 0, 20, None, post=lambda _: {}, scene_voice=True)
        g.switchable_mailbox = True
        g.worker = object()
        shutdown = Event()
        with patch.object(voice_gateway, "build_opener") as factory, \
                patch.object(shutdown, "wait", side_effect=lambda _: shutdown.set()):
            voice_gateway.read_car_tasks("http://127.0.0.1/tasks/next", g, shutdown)
        factory.return_value.open.assert_not_called()

    def test_empty_bad_and_duplicate_responses_do_not_dispatch(self):
        poll = getattr(voice_gateway, "read_car_tasks", None)
        self.assertTrue(callable(poll), "The gateway needs a car task reader")
        shutdown = Event()
        received = []
        requests = []
        responses = iter((
            (204, b""), (200, b'{"command_id":true}'), (200, b'{"command_id":0}'),
            (200, b'{"command_id":5,"event_id":10}'), (200, b'{"command_id":5,"event_id":11}'),
            (200, b'{"command_id":5,"event_id":12}'), (200, b'{"command_id":24}'),
            (200, b'{"command_id":24}'),
        ))

        class Car(BaseHTTPRequestHandler):
            def do_GET(self):
                requests.append((self.path, self.headers.get("X-Car-Control")))
                status, body = next(responses, (204, b""))
                self.send_response(status)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        class Gateway:
            def submit(self, command_id):
                received.append(command_id)
                if received.count(24) == 2:
                    shutdown.set()
                return 202, {"accepted": True}

        with HTTPServer(("127.0.0.1", 0), Car) as car, patch.object(
                voice_gateway, "monotonic", side_effect=[1., 1.2, 3., 3.1, 3.2]):
            server = Thread(target=car.serve_forever)
            server.start()
            try:
                url = f"http://127.0.0.1:{car.server_port}/tasks/next"
                thread = Thread(target=poll, args=(url, Gateway(), shutdown))
                thread.start()
                self.assertTrue(shutdown.wait(5), "The stop event should reach the gateway")
            finally:
                shutdown.set()
                thread.join()
                car.shutdown()
                server.join()

        self.assertEqual(received, [5, 5, 24, 24])
        self.assertEqual(requests, [("/tasks/next", "1")] * 8)


if __name__ == "__main__":
    unittest.main()
