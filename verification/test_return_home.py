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

    def test_contact_preserves_estimated_pose_but_invalidates_object_routes(self):
        nav = self.navigation()
        route = self.finish_target(nav)
        self.assertEqual(nav.source, 'cup')
        np.testing.assert_allclose(nav.pose[0]['start'], route['geometry']['stop'])
        self.assertTrue(nav.scene_invalidated)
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
        self.assertTrue(nav.scene_invalidated)
        self.assertIsNone(nav.plan('cup'))
        self.assertIsNone(nav.plan_home())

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
