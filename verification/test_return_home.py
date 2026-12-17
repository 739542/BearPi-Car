"""Return along completed motion, with no board I/O."""
import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from threading import Event, Thread

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from scene_navigation import AutoSceneNavigation
from voice_gateway import VoiceGateway, HOME_TARGET
from verification import test_contact_navigation


class ReturnHome(unittest.TestCase):
    def test_short_pivots_do_not_refresh_just_before_zero(self):
        from run_car_route import execute, timed_actions

        for degrees, latency in ((-21.746933, .10), (34.783206, .16), (-21.746933, .05)):
            with self.subTest(degrees=degrees, latency=latency):
                now, sent = [0.], []

                class Clock:
                    def is_set(self):
                        return False

                    def wait(self, seconds):
                        now[0] += seconds

                def post(body):
                    sent.append((now[0], body))
                    now[0] += latency
                    return {"session": 1}

                with patch("run_car_route.time.monotonic", side_effect=lambda: now[0]), \
                        patch("run_car_route.time.perf_counter", side_effect=lambda: now[0]):
                    execute(timed_actions(degrees, 25, 20, 14., 200.), post, Clock())
                self.assertEqual(sent[1][1], "drive 1 1 " + ("20 -20" if degrees < 0 else "-20 20"))
                self.assertEqual(sent[2][1], "drive 1 2 0 0")
                self.assertAlmostEqual(sent[2][0] - sent[1][0], abs(degrees) / 200.)
                self.assertTrue(all(body.endswith(" 20 20") for _, body in sent[3:-1]))
                self.assertEqual(sent[-1][1], "stop")

    def test_stop_ack_loss_recovers_without_replaying_drive(self):
        from urllib.error import URLError
        sent = []
        def post(body):
            sent.append(body)
            if body == "arm":
                return {"session": 4}
            if body == "stop" and sent.count("stop") == 1:
                raise URLError(TimeoutError("timed out"))
            return {}

        nav = self.two_cups()
        g = VoiceGateway(None, 0, 0, 20, None, post=post, navigation=nav)
        route = nav.plan("cup")
        # Advance a deterministic clock past the final heartbeat, independent
        # of Windows timer rounding. The lost reply must only repeat stop.
        with patch("run_car_route.time.monotonic", side_effect=[0., 0., 0., .01, .011]):
            g.run(None, Event(), route["preview"], [("forward",20,20,.01)], "cup", route)
        self.assertEqual(sent, ["arm", "drive 4 1 20 20", "stop", "stop"])
        self.assertEqual(g.state, "completed")
        self.assertEqual(nav.source, "cup")
        self.assertIsNotNone(nav.plan("other"))
        self.assertIsNotNone(nav.plan_home())

    def test_missing_motion_ack_or_all_stop_replies_cannot_fake_arrival(self):
        for lose_drive, lose_stop in ((True, False), (False, True), (True, True)):
            sent = []
            def post(body):
                sent.append(body)
                if body == "arm":
                    return {"session": 4}
                if (lose_drive and body.startswith("drive ")) or (lose_stop and body == "stop"):
                    raise TimeoutError("timed out")
                return {}

            nav = self.two_cups()
            g = VoiceGateway(None, 0, 0, 20, None, post=post, navigation=nav)
            route = nav.plan("cup")
            with patch("run_car_route.time.monotonic", side_effect=[0., 0., 0., .01, .011]):
                g.run(None, Event(), route["preview"], [("forward",20,20,.01)], "cup", route)
            self.assertEqual(g.state, "error")
            self.assertEqual(nav.source, "unknown")
            self.assertEqual(sum(body.startswith("drive ") for body in sent), 1)
            self.assertEqual(sent.count("stop"), 3 if lose_stop else 1)
            if lose_drive:
                self.assertIn("轮控", g.error)
            if lose_stop:
                self.assertIn("停车", g.error)

    def navigation(self, contact=True):
        scene = test_contact_navigation.ContactNavigation().contact_scene()
        scene['targets'][0]['web_ready'] = True
        if not contact:
            scene['targets'][0].pop('task')
            scene['targets'][0]['geometry']['stop'] = [30, 26, 0]
        return AutoSceneNavigation(scene, 20, 10, 60, 120)

    def finish_target(self, nav):
        route = nav.plan('cup')
        self.assertIsNotNone(route)
        nav.finish('cup', route)
        return route

    def test_contact_preserves_pose_and_scene_but_not_duplicate_destination(self):
        nav = self.navigation()
        route = self.finish_target(nav)
        self.assertEqual(nav.source, 'cup')
        np.testing.assert_allclose(nav.pose[0]['start'], route['geometry']['stop'])
        self.assertFalse(nav.status()['needs_scene_refresh'])
        self.assertTrue(nav.status()['after_contact'])
        self.assertIsNone(nav.plan('cup'))
        status = nav.status()
        self.assertEqual(status['pose']['start'], nav.pose[0]['start'])
        self.assertIsNotNone(status['home_route'])
        self.assertEqual(status['routes'], {})

    def test_contact_return_backs_away_and_restores_original_heading(self):
        nav = self.navigation()
        outbound = self.finish_target(nav)
        home = nav.plan_home()
        self.assertIsNotNone(home)
        self.assertTrue(home['home'])
        self.assertAlmostEqual(home['distance_cm'], outbound['distance_cm'])
        self.assertTrue(all(a[1] < 0 and a[2] < 0 for a in home['preview']))
        self.assertEqual(home['geometry']['start'], nav.pose[0]['start'])
        self.assertEqual(home['geometry']['stop'], nav.initial_pose['start'])
        self.assertEqual(nav.grid['occupied'][39][30], True)
        nav.finish_home()
        self.assertEqual(nav.source, 'start')
        self.assertEqual(nav.pose[0]['front'], nav.initial_pose['front'])
        self.assertFalse(nav.status()['after_contact'])
        self.assertIsNotNone(nav.plan('cup'))
        self.assertIsNone(nav.plan_home())

    def two_cups(self):
        nav = self.navigation()
        cells = [[r, c] for r in range(23, 26) for c in range(50, 53)]
        for r, c in cells:
            nav.grid['occupied'][r][c] = True
        nav.targets['other'] = dict(id='other', task='contact', geometry=dict(target=[51,24,1]),
            contact_plan=dict(approach_stop=[39.5,24,0], target_cells=cells, gap_cm=2.,
                              overlap_cm=1., direction=[1,0,0]))
        return nav

    def test_two_contacts_then_home_skips_the_released_cup(self):
        nav = self.two_cups()
        first = self.finish_target(nav)
        frozen = nav.snapshot_state()
        second = nav.plan('other')
        self.assertIsNotNone(second)
        self.assertEqual(second['geometry']['start'], first['geometry']['stop'])
        self.assertEqual(second['preview'][0][0], 'backward')
        self.assertAlmostEqual(second['retreat_cm'], 7.)
        self.assertAlmostEqual(second['timed'][0][3], .7)
        self.assertTrue(second['contact_target'])
        self.assertTrue(nav.grid['occupied'][39][30])
        nav.finish('other', second)
        home = nav.plan_home()
        self.assertIsNotNone(home)
        self.assertEqual(home['geometry']['start'], second['geometry']['stop'])
        self.assertEqual(home['geometry']['stop'], nav.initial_pose['start'])
        self.assertNotIn(first['geometry']['stop'], home['waypoints'])
        self.assertEqual(nav.plan_snapshot(HOME_TARGET, frozen)['waypoints'][0], first['geometry']['stop'])
        nav.finish_home()
        self.assertIn('cup', nav.status()['routes'])
        self.assertFalse(nav.history)

    def test_exit_respects_unknown_and_non_target_obstacles(self):
        for layer, value in [('occupied', True), ('observed', False)]:
            nav = self.two_cups()
            self.finish_target(nav)
            nav.grid[layer][40][35] = value
            self.assertIsNone(nav.plan('other'))
            self.assertIsNone(nav.plan_home())
            self.assertEqual(nav.source, 'cup')

    def test_unknown_or_fresh_start_has_no_return_route(self):
        nav = self.navigation()
        self.assertIsNone(nav.plan_home())
        self.finish_target(nav)
        nav.edit_pose('unknown')
        self.assertIsNone(nav.plan_home())
        self.assertIsNone(nav.status()['pose'])

    def test_return_never_exempts_other_obstacles_or_unknown_cells(self):
        for layer, value in [('occupied', True), ('observed', False)]:
            with self.subTest(layer=layer):
                nav = self.navigation()
                self.finish_target(nav)
                nav.grid = copy.deepcopy(nav.grid)
                nav.grid[layer][23][30] = value
                self.assertIsNone(nav.plan_home())

    def test_multi_leg_return_reverses_turns_with_direction_specific_rates(self):
        nav = self.navigation(False)
        path = [[30, 15, 0], [30, 20, 0], [35, 20, 0]]
        route = dict(geometry=copy.deepcopy(nav.initial_pose), waypoints=path)
        route['geometry']['stop'] = path[-1]
        nav.finish('cup', route)
        home = nav.plan_home()
        self.assertIsNotNone(home)
        self.assertEqual(home['waypoints'], list(reversed(path)))
        self.assertEqual([a[0] for a in home['preview']], ['backward', 'turn left', 'backward'])
        self.assertAlmostEqual(home['timed'][1][3], 90 / 60)
        nav.finish_home()
        self.assertEqual(nav.pose[0]['front'], [30, 16, 0])

    def test_initial_turn_is_undone_at_home_after_translation(self):
        nav = self.navigation(False)
        route = dict(geometry=copy.deepcopy(nav.initial_pose), waypoints=[[30,15,0],[35,15,0]])
        route['geometry']['stop'] = [35,15,0]
        nav.finish('cup', route)
        home = nav.plan_home()
        self.assertEqual([a[0] for a in home['preview']], ['backward', 'turn left'])
        self.assertAlmostEqual(home['timed'][-1][3], 1.5)

    def test_missing_motion_calibration_cannot_execute_home(self):
        nav = self.navigation()
        self.finish_target(nav)
        nav.forward_rate = None
        home = nav.plan_home()
        self.assertIsNotNone(home)
        self.assertFalse(home['live_ready'])

    def test_multiple_completed_targets_return_in_reverse_order(self):
        nav = self.navigation(False)
        for target, path, front in [
            ('first', [[30,15,0],[30,20,0]], [30,16,0]),
            ('second', [[30,20,0],[35,20,0]], [30,21,0]),
        ]:
            geometry = dict(start=path[0], front=front, up=[0,0,1], stop=path[-1])
            nav.finish(target, dict(geometry=geometry, waypoints=path))
        home = nav.plan_home()
        self.assertEqual(home['waypoints'], [[35,20,0],[30,20,0],[30,15,0]])
        self.assertEqual([a[0] for a in home['preview']], ['backward','turn left','backward'])

    def test_status_snapshot_keeps_its_own_history_after_pose_changes(self):
        nav = self.navigation()
        self.finish_target(nav)
        old = nav.snapshot_state()
        nav.edit_pose('unknown')
        self.assertIsNotNone(nav.plan_snapshot(HOME_TARGET, old))
        self.assertIsNone(nav.plan_snapshot(HOME_TARGET, nav.snapshot_state()))

    def test_final_home_rotation_must_check_swept_corners(self):
        nav = self.navigation(False)
        route = dict(geometry=copy.deepcopy(nav.initial_pose),waypoints=[[30,15,0],[35,15,0]])
        route['geometry']['stop'] = [35,15,0]
        nav.finish('cup',route)
        self.assertIsNotNone(nav.plan_home())
        # Both 0/90 degree poses fit; only the swept corner hits this cell.
        nav.grid = copy.deepcopy(nav.grid)
        nav.grid['occupied'][25][30] = True
        self.assertIsNone(nav.plan_home())

    def test_gateway_stop_during_return_planning_prevents_motion(self):
        sent=[]
        gateway=VoiceGateway(None,0,0,20,None,post=sent.append)
        gateway.navigation_rates=(10,60,120)
        self.addCleanup(gateway.close)
        gateway.activate_scene(test_contact_navigation.ContactNavigation().contact_scene())
        self.finish_target(gateway.navigation)
        entered,release=Event(),Event()
        original=gateway.navigation.plan_snapshot
        replies=[]
        def slow(*args):
            entered.set();release.wait(3)
            return original(*args)
        revision=str(gateway.navigation.revision)
        with patch.object(gateway.navigation,'plan_snapshot',side_effect=slow):
            planner=Thread(target=lambda:replies.append(gateway.navigate(HOME_TARGET,revision,gateway.scene_id)))
            planner.start()
            self.assertTrue(entered.wait(2))
            try:
                self.assertEqual(gateway.submit(24)[0],202)
            finally:
                release.set();planner.join(3)
        self.assertFalse(planner.is_alive())
        self.assertEqual(replies[0][0],409)
        self.assertNotIn('arm',sent)

    def test_gateway_rejects_home_without_speed_and_interruption_clears_history(self):
        gateway=VoiceGateway(None,0,0,20,None,post=lambda body:None)
        gateway.navigation_rates=(None,60,120)
        self.addCleanup(gateway.close)
        gateway.activate_scene(test_contact_navigation.ContactNavigation().contact_scene())
        self.finish_target(gateway.navigation)
        self.assertEqual(gateway.navigate(HOME_TARGET,str(gateway.navigation.revision),gateway.scene_id)[0],409)
        gateway.navigation.forward_rate=10
        def interrupt(actions,post,cancel):
            cancel.set()
        with patch('voice_gateway.execute',side_effect=interrupt):
            self.assertEqual(gateway.navigate(HOME_TARGET,str(gateway.navigation.revision),gateway.scene_id)[0],202)
            with gateway.lock:worker=gateway.worker
            if worker:worker.join(3)
        self.assertEqual(gateway.navigation.source,'unknown')
        self.assertEqual(gateway.navigation.history,())

    def test_gateway_contact_then_return_uses_stub_and_checks_scene_revision(self):
        sent = []
        gateway = VoiceGateway(None, 0, 0, 20, None, post=sent.append)
        gateway.navigation_rates = (10, 60, 120)
        self.addCleanup(gateway.close)
        self.assertEqual(gateway.activate_scene(test_contact_navigation.ContactNavigation().contact_scene())[0], 200)

        def move(target, revision=None, scene_id=None):
            with patch('voice_gateway.execute') as execute:
                result = gateway.navigate(target, revision or str(gateway.navigation.revision),
                                          scene_id or gateway.scene_id)
                with gateway.lock:
                    worker = gateway.worker
                if worker:
                    worker.join(3)
                return result, execute

        self.assertEqual(move('cup')[0][0], 202)
        revision = str(gateway.navigation.revision)
        self.assertEqual(move(HOME_TARGET, '0')[0][0], 409)
        self.assertEqual(move(HOME_TARGET, revision, 'old')[0][0], 409)
        result, execute = move(HOME_TARGET)
        self.assertEqual(result[0], 202)
        self.assertTrue(all(a[1] < 0 and a[2] < 0 for a in execute.call_args.args[0]))
        self.assertEqual(gateway.navigation.source, 'start')
        self.assertEqual(sent, [])


if __name__ == '__main__':
    unittest.main()
