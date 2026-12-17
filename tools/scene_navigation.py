"""Plan consecutive straight segments from the estimated car pose."""

import math
import copy
from threading import Lock

from run_car_route import route_actions, timed_actions


def subtract(a, b):
    return [x - y for x, y in zip(a, b)]


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def cross(a, b):
    x, y, z = a
    i, j, k = b
    return [y * k - z * j, z * i - x * k, x * j - y * i]


def front_at(start, stop, old_front):
    heading_length = math.hypot(*subtract(old_front, start))
    displacement = subtract(stop, start)
    length = math.hypot(*displacement)
    return [x + heading_length * d / length for x, d in zip(stop, displacement)] if length else old_front


class SceneNavigation:
    """Used under the gateway's motion lock, including route generation."""

    def __init__(self, scene, level, forward_rate, left_rate, right_rate):
        self.scene = scene
        self.targets = {item["id"]: item for item in scene["targets"] if item["web_ready"]}
        self.scale = scene["cm_per_scene_unit"]
        self.level = level
        self.forward_rate = forward_rate
        self.left_rate = left_rate
        self.right_rate = right_rate
        self.turn_curves = {}
        self.revision = 0
        self.source = "start"
        self.pose = None

    def edit_pose(self, source, pose=None):
        self.source = source
        self.pose = pose
        self.revision += 1

    def plan(self, target_id):
        target = self.targets.get(target_id)
        if not target or self.source == "unknown" or target_id == self.source:
            return None
        geometry = target["geometry"].copy()
        view = target["gs_navigation"]["geometry"].copy()
        turn, distance = target["turn_deg"], target["distance_cm"]
        if self.pose is not None:
            local_pose, gs_pose = self.pose
            geometry.update(local_pose)
            view.update(gs_pose)
            up = geometry["up"]
            up = [value / math.hypot(*up) for value in up]
            delta = subtract(geometry["stop"], geometry["start"])
            delta = [value - dot(delta, up) * axis for value, axis in zip(delta, up)]
            distance = math.hypot(*delta) * self.scale
            if distance < 0.1:
                return None
            heading = subtract(geometry["front"], geometry["start"])
            turn = math.degrees(math.atan2(dot(cross(heading, delta), up), dot(heading, delta)))

        preview = route_actions(turn, distance, self.level)
        turn_rate = self.right_rate if turn < 0 else self.left_rate
        timed = None
        if (not distance or self.forward_rate) and (not turn or turn_rate):
            timed = timed_actions(turn, distance, self.level, self.forward_rate, turn_rate, curves=self.turn_curves)
            if any(not math.isfinite(step[3]) for step in timed):
                timed = None
        return {
            "turn_deg": turn, "distance_cm": distance, "geometry": geometry, "gs_geometry": view,
            "live_ready": bool(timed), "preview": preview, "timed": timed,
        }

    def finish(self, target_id, route):
        poses = []
        for geometry in (route["geometry"], route["gs_geometry"]):
            poses.append({
                "start": geometry["stop"],
                "front": front_at(geometry["start"], geometry["stop"], geometry["front"]),
            })
        self.edit_pose(target_id, poses)

    def plan_home(self):
        """Plan a straight leg back to the pose recorded at start."""
        if self.pose is None or self.source in ("unknown", "start"):
            return None
        local_home = self.scene.get("geometry")
        gs_home = (self.scene.get("gs_navigation") or {}).get("geometry")
        if not local_home or not gs_home:
            return None
        move = self._route_between(local_home, self.pose[0])
        if move is None:
            return None
        turn, distance = move
        preview = route_actions(turn, distance, self.level)
        turn_rate = self.right_rate if turn < 0 else self.left_rate
        timed = None
        if (not distance or self.forward_rate) and (not turn or turn_rate):
            timed = timed_actions(turn, distance, self.level, self.forward_rate, turn_rate, curves=self.turn_curves)
            if any(not math.isfinite(step[3]) for step in timed):
                timed = None
        return {
            "turn_deg": turn, "distance_cm": distance,
            "geometry": local_home, "gs_geometry": gs_home,
            "live_ready": bool(timed), "preview": preview, "timed": timed, "home": True,
        }

    def finish_home(self):
        local_home = self.scene.get("geometry")
        gs_home = (self.scene.get("gs_navigation") or {}).get("geometry")
        if not local_home or not gs_home:
            self.edit_pose("unknown")
            return
        self.edit_pose("start", [
            {"start": local_home["start"], "front": local_home["front"]},
            {"start": gs_home["start"], "front": gs_home["front"]},
        ])

    def _route_between(self, home, pose):
        up = home["up"]
        up = [value / math.hypot(*up) for value in up]
        heading = subtract(pose["front"], pose["start"])
        delta = subtract(home["start"], pose["start"])
        delta = [value - dot(delta, up) * axis for value, axis in zip(delta, up)]
        distance = math.hypot(*delta) * self.scale
        if distance < 0.1:
            return None
        turn = math.degrees(math.atan2(dot(cross(heading, delta), up), dot(heading, delta)))
        return turn, distance

    def status(self):
        routes = {}
        for target_id in self.targets:
            route = self.plan(target_id)
            if route:
                routes[target_id] = {key: value for key, value in route.items() if key not in ("preview", "timed")}
        return {"source": self.source, "revision": self.revision, "routes": routes}


class AutoSceneNavigation(SceneNavigation):
    """Replan each leg on the new scene's observed, footprint-inflated floor grid."""

    def __init__(self, scene, level, forward_rate, left_rate, right_rate):
        super().__init__(scene, level, forward_rate, left_rate, right_rate)
        self.grid = scene["navigation_grid"]
        self.initial_pose = scene["geometry"]
        self._status_cache = {}
        self._planning_lock = Lock()
        self.history = ()

    def edit_pose(self, source, pose=None):
        if source in ('unknown', 'start'):
            self.history = ()
        super().edit_pose(source, pose)

    def snapshot_state(self):
        # Immutable history replacement lets planning finish outside the stop lock.
        return self.source, self.revision, self.pose, self.history

    def plan_snapshot(self, target_id, state):
        snapshot = copy.copy(self)
        snapshot.source, snapshot.revision, snapshot.pose = state[:3]
        if len(state) > 3:
            snapshot.history = state[3]
        if target_id == '__home':
            return snapshot.plan_home()
        return snapshot.plan(target_id)

    def status(self, state=None):
        state = state or self.snapshot_state()
        source, revision, pose = state[:3]
        # This lock is deliberately independent of the gateway's motion/stop lock.
        with self._planning_lock:
            cached = self._status_cache.get(revision)
            if cached is not None:
                return cached
            routes = {}
            for target_id in self.targets:
                route = self.plan_snapshot(target_id, state)
                if route:
                    routes[target_id] = {key: value for key, value in route.items() if key not in ("preview", "timed")}
            home = self.plan_snapshot('__home', state)
            result = {"source": source, "revision": revision, "routes": routes,
                      "pose": dict(pose[0], up=self.initial_pose['up']) if pose else (self.initial_pose if source == 'start' else None),
                      "home_route": {k:v for k,v in home.items() if k not in ('preview','timed')} if home else None,
                      "home_unavailable_reason": ("已在拍摄时起点。" if source == 'start' else
                          "当前位置未确认，不能估算返程。" if source == 'unknown' else
                          "原路线返程未通过车身、障碍或未知区域检查。") if not home else "",
                      "after_contact": bool(state[3] and state[3][-1].get("contact_target")),
                      "needs_scene_refresh": False}
            self._status_cache.clear()
            self._status_cache[revision] = result
            return result

    def plan(self, target_id):
        from auto_navigation_geometry import plan_grid_route

        target = self.targets.get(target_id)
        if not target or self.source == "unknown" or target_id == self.source:
            return None
        current = self.pose[0] if self.pose else self.initial_pose
        retreat = None
        if self.history and self.history[-1].get("contact_target"):
            from contact_navigation import contact_exit
            exit_plan = contact_exit(self.grid, self.history[-1], current)
            if not exit_plan:
                return None
            retreat, current = exit_plan
        if target.get("task") == "contact":
            from contact_navigation import plan_next_contact
            route = plan_next_contact(self.grid, current, target)
        else:
            route = plan_grid_route(self.grid, current["start"], current["front"], target["geometry"]["stop"])
        if route is None:
            return None
        if retreat:
            route["departure_pose"] = current
            route["retreat_cm"] = retreat["distance_cm"]
            route["departure_index"] = len(retreat["waypoints"]) - 1
            route["waypoints"] = retreat["waypoints"][:-1] + route["waypoints"]
            route["legs"] = retreat["legs"] + route["legs"]
            route["distance_cm"] += retreat["distance_cm"]
            route["turn_deg"] = route["legs"][0]["turn_deg"]
            route["geometry"].update(start=self.pose[0]["start"], front=self.pose[0]["front"])
        route["geometry"]["target"] = target["geometry"]["target"]
        route.pop("path", None)
        return self._prepare_route(route)

    def _prepare_route(self, route):
        preview, timed = [], []
        calibrated = True
        for leg in route["legs"]:
            angle, distance = leg["turn_deg"], leg["distance_cm"]
            backward = leg.get('backward', False)
            preview.extend(route_actions(angle, distance, self.level, backward))
            rate = self.right_rate if angle < 0 else self.left_rate
            if (angle and not rate) or (distance and not self.forward_rate):
                calibrated = False
            elif calibrated:
                timed.extend(timed_actions(angle, distance, self.level, self.forward_rate, rate, backward, self.turn_curves))
        if not preview:
            return None
        geometry = route["geometry"]
        route["gs_geometry"] = {key: [-value[0], -value[1], value[2]] for key, value in geometry.items()}
        route["gs_geometry"]["waypoints"] = [[-p[0], -p[1], p[2]] for p in route["waypoints"]]
        calibrated = calibrated and all(math.isfinite(step[3]) and step[3] > 0 for step in timed)
        route.update(preview=preview, timed=timed if calibrated else None, live_ready=calibrated)
        return route

    def plan_home(self):
        from return_navigation import plan_retrace_home
        if self.source in ('unknown', 'start') or not self.pose:
            return None
        route = plan_retrace_home(self.grid, self.history, self.pose[0], self.initial_pose)
        return self._prepare_route(route) if route else None

    def finish_home(self):
        local = {k:self.initial_pose[k] for k in ('start','front')}
        viewed = {k:[-p[0],-p[1],p[2]] for k,p in local.items()}
        self.edit_pose('start', [local, viewed])

    def finish(self, target_id, route):
        path = route["waypoints"]
        if len(path) < 2:
            self.edit_pose("unknown")
            return
        final = path[-1]
        length = math.hypot(*subtract(route["geometry"]["front"], route["geometry"]["start"]))
        delta = subtract(final, path[-2])
        distance = math.hypot(*delta)
        if not distance or not length:
            self.edit_pose("unknown")
            return
        front = [value + length * axis / distance for value, axis in zip(final, delta)]
        local = {"start": final, "front": front}
        viewed = {key: [-p[0], -p[1], p[2]] for key, p in local.items()}
        # Store the remaining path home. A completed withdrawal has already
        # undone the previous contact: returning must not drive into that cup.
        geometry = copy.deepcopy(route["geometry"])
        if "departure_pose" in route:
            departure = route["departure_pose"]
            previous = self.history[-1]
            prefix = previous["waypoints"][:-2] + [departure["start"]]
            self.history = self.history[:-1]
            if len(prefix) > 1:
                shortened = dict(geometry=dict(previous["geometry"], stop=departure["start"]),
                                 waypoints=prefix)
                self.history += (copy.deepcopy(shortened),)
            geometry.update(start=departure["start"], front=departure["front"])
            path = path[route["departure_index"]:]
        record = copy.deepcopy(dict(geometry=geometry, waypoints=path))
        if route.get('contact_target'):
            record['contact_target'] = True
            record['approach_stop'] = copy.deepcopy(route["approach_stop"])
            record['return_contact_cells'] = copy.deepcopy(self.targets[target_id]['contact_plan']['target_cells'])
        self.history = self.history + (record,)
        self.edit_pose(target_id, [local, viewed])
