"""Desktop voice bindings on two simulated targets. No hardware access."""
from pathlib import Path
import sys
from threading import Event
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from voice_gateway import VoiceGateway
from verification import test_return_home


class SceneVoice(unittest.TestCase):
    def setUp(self):
        self.sent = []
        self.gateway = VoiceGateway(None, 0, 0, 20, None, post=self.sent.append,
                                    left_rate=60, right_rate=120, scene_voice=True)
        self.addCleanup(self.gateway.close)
        self.gateway.navigation_rates = (10, 60, 120)
        self.gateway.report_car_connection("online")
        nav = test_return_home.ReturnHome().two_cups()
        self.scene = nav.scene
        self.scene["targets"] = [dict(id="candidate", status="unlocalized", unavailable_reason="未核实"),
                                 *nav.targets.values()]
        self.assertEqual(self.gateway.activate_scene(self.scene)[0], 200)
        mock = patch("voice_gateway.execute")
        self.execute = mock.start()
        self.addCleanup(mock.stop)

    def enable(self):
        g = self.gateway
        self.assertEqual(g.set_voice_enabled(dict(scene_id=g.scene_id, enabled=True))[0], 200)

    def wait_idle(self):
        for name in ("voice_planner", "worker"):
            with self.gateway.lock:
                thread = getattr(self.gateway, name)
            if thread:
                thread.join(5)
                self.assertFalse(thread.is_alive())

    def test_two_targets_and_home_without_web_requests(self):
        g = self.gateway
        self.assertEqual(g.submit(7)[0], 409)
        self.enable()
        self.assertEqual([g.voice_slots[k]["id"] for k in "AB"], ["cup", "other"])
        for command, source in [(7, "cup"), (8, "other"), (9, "start")]:
            self.assertEqual(g.submit(command)[0], 202)
            self.wait_idle()
            self.assertIsNone(g.voice_error)
            self.assertEqual(g.last_command_id, command)
            self.assertEqual(g.navigation.source, source)
        self.assertEqual(self.execute.call_count, 3)
        self.assertEqual(g.last_target, "__home")
        self.assertEqual(self.sent, [])

    def test_turns_use_calibration_and_manual_motion_invalidates_position(self):
        g = self.gateway
        self.enable()
        for command, expected in [(5, (-20, 20, .5)), (6, (20, -20, .25))]:
            self.assertEqual(g.submit(command)[0], 202)
            self.wait_idle()
            self.assertEqual(self.execute.call_args.args[0][0][1:], expected)
            self.assertEqual(g.navigation.source, "unknown")
            self.assertEqual(g.submit(7)[0], 409)
        for command in (1, 10, 22, 23, 255):
            self.assertEqual(g.submit(command)[0], 422)
        self.assertEqual(self.execute.call_count, 2)

    def test_blocked_or_missing_slot_never_redirects_to_another_target(self):
        g = self.gateway
        self.scene["targets"][1]["unavailable_reason"] = "受阻"
        g.activate_scene(self.scene)
        self.enable()
        self.assertEqual(g.submit(7), (409, {"error": "受阻"}))
        self.assertEqual(g.voice_slots["B"]["id"], "other")
        self.scene["targets"].pop()
        self.scene["targets"][1].pop("unavailable_reason")
        g.activate_scene(self.scene)
        self.enable()
        self.assertEqual(g.submit(8)[0], 409)
        self.execute.assert_not_called()

    def test_offline_or_new_scene_disables_live_control_and_stop_still_works(self):
        g = self.gateway
        self.enable()
        g.report_car_connection("offline")
        g.report_car_connection("online")
        self.assertEqual(g.submit(5)[0], 409)
        self.enable()
        old = g.scene_id
        g.activate_scene(self.scene)
        self.assertEqual(g.set_voice_enabled(dict(scene_id=old, enabled=True))[0], 409)
        self.assertEqual(g.submit(7)[0], 409)
        self.assertEqual(g.submit(24)[0], 202)
        self.wait_idle()
        self.assertEqual(self.sent, ["stop"])
        self.execute.assert_not_called()

    def test_stop_preempts_slow_planner(self):
        g = self.gateway
        self.enable()
        started, release = Event(), Event()
        plan = g.navigation.plan_snapshot

        def slow(*args):
            started.set()
            release.wait(3)
            return plan(*args)

        with patch.object(g.navigation, "plan_snapshot", side_effect=slow):
            self.assertEqual(g.submit(7)[0], 202)
            try:
                self.assertTrue(started.wait(1))
                self.assertEqual(g.submit(8)[0], 409)
                self.assertEqual(g.submit(24)[0], 202)
            finally:
                release.set()
            self.wait_idle()
        self.assertEqual(self.sent, ["stop"])
        self.execute.assert_not_called()
