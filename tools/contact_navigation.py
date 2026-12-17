"""Target-specific final contact, with all other obstacles kept intact."""
import copy
import math
from collections import Counter
import numpy as np


def target_contact_cells(grid, points):
    origin,u,v,up=[np.asarray(grid[k],float) for k in ('origin','basis_u','basis_v','up')]
    scale,cell=grid['cm_per_scene_unit'],grid['cell_cm']
    counts=Counter()
    for point in np.asarray(points,float):
        delta=point-origin
        if not .5 <= delta@up*scale <= 20:continue
        col,row=np.floor(np.array([delta@u,delta@v])*scale/cell).astype(int)
        counts[(int(row),int(col))]+=1
    # A cell containing even one non-target point is never exempted.
    return [[row,col] for row,col,total in grid.get('obstacle_cell_counts',[])
            if total>0 and counts[(row,col)]==total]


def _turn_room(grid):
    """Extra space needed by the corners when a rectangular car pivots."""
    vehicle = grid["vehicle"]
    length = vehicle["length_cm"]
    return math.ceil((math.hypot(length, vehicle["width_cm"]) - length) / 2)


def contact_exit(grid, record, current):
    """Reverse the contact leg before changing heading, using the home checks."""
    from return_navigation import plan_retrace_home
    path = np.asarray(record["waypoints"], float)
    approach, end = path[-2:]
    scale = grid["cm_per_scene_unit"]
    direction = end - approach
    length = np.linalg.norm(direction)
    if length * scale < .01:
        return None
    direction /= length
    incoming = (approach - path[-3] if len(path) > 2 else
                np.asarray(record["geometry"]["front"]) - path[0])
    baseline = np.linalg.norm(incoming)
    if baseline * scale < .01:
        return None
    incoming /= baseline
    # Only extend the retreat along a straight that was actually driven.
    # Keep its first waypoint so the preceding turn can still be undone.
    extra = 0.
    if len(path) > 2 and np.allclose(incoming, direction, rtol=0, atol=1e-7):
        extra = min(_turn_room(grid), max(0., baseline * scale - grid["cell_cm"]))
    staging = approach - incoming * extra / scale
    heading_length = np.linalg.norm(np.asarray(current["front"]) - current["start"])
    pose = dict(start=staging.tolist(), front=(staging+incoming*heading_length).tolist(), up=grid["up"])
    tail = dict(record, geometry=dict(pose, stop=end.tolist()),
                waypoints=([staging.tolist()] if extra else []) + path[-2:].tolist())
    retreat = plan_retrace_home(grid, [tail], current, pose)
    if not retreat:
        return None
    # Adjacent reverse segments were checked separately with different masks.
    # They share a heading, so execute them as one continuous movement.
    if extra:
        retreat["legs"] = [dict(turn_deg=0., distance_cm=retreat["distance_cm"], backward=True)]
    return retreat, pose


def _near_face(grid, cells, center, heading):
    """First occupied target boundary across the width of a centred bumper."""
    if not cells:
        return None
    scale, step = grid["cm_per_scene_unit"], grid["cell_cm"]
    u, v, up = [np.asarray(grid[k], float) for k in ("basis_u", "basis_v", "up")]
    side = np.cross(up, heading)
    rc = np.asarray(cells)
    if (np.any(rc < 0) or np.any(rc >= [grid["height"], grid["width"]])
            or not all(grid["occupied"][r][c] for r, c in cells)):
        return None
    points = ((np.asarray(grid["origin"]) - center) * scale
              + (rc[:, ::-1] + .5) @ np.stack([u, v]) * step)
    # Use the leading edge of the cell, not its centre. Keep the witness
    # inside the front edge so a tyre brushing past cannot count as contact.
    corner = -.5 * step * (np.sign(heading @ u)*u + np.sign(heading @ v)*v)
    points += corner
    points = points[abs(points @ side) <= grid["vehicle"]["width_cm"]/2]
    if not len(points):
        return None
    depths = points @ heading
    face = points[depths <= depths.min() + 1.e-6]
    return center + face[np.argmin(abs(face @ side))] / scale


def plan_next_contact(grid, pose, target):
    """Recompute the bumper approach from this leg's pose, including after retreat."""
    from vehicle_footprint import plan_rectangle_route
    if grid.get("vehicle", {}).get("shape") != "rectangle":
        return None
    spec = target["contact_plan"]
    cells, gap, overlap = spec["target_cells"], spec["gap_cm"], spec["overlap_cm"]
    start, front = [np.asarray(pose[k], float) for k in ("start", "front")]
    up = np.asarray(grid["up"], float)
    scale = grid["cm_per_scene_unit"]
    goal = np.asarray(target["geometry"]["target"], float)
    center = goal - up * ((goal-start) @ up)
    forward = front-start
    if np.linalg.norm(forward) < 1.e-9 or np.linalg.norm(center-start) < 1.e-9:
        return None
    forward /= np.linalg.norm(forward)
    room = _turn_room(grid)

    def attempt(base, angle, via=False):
        delta = center-base
        if np.linalg.norm(delta) < 1.e-9:
            return None
        axis = delta / np.linalg.norm(delta)
        rad = math.radians(angle)
        heading = axis*math.cos(rad) + np.cross(up, axis)*math.sin(rad)
        touch = _near_face(grid, cells, center, heading)
        if touch is None:
            return None
        approach = center + heading * ((touch-center) @ heading -
                                       (grid["vehicle"]["length_cm"]/2 + gap) / scale)
        if via:
            base = approach - heading * room / scale
        if (approach-base) @ heading * scale < .05:
            return None
        bridge = None
        facing = front
        if np.linalg.norm(base-start)*scale > .05:
            bridge = plan_rectangle_route(grid, start, front, base, max_expansions=1500 if via else 0)
            if not bridge:
                return None
            facing = base + (base - bridge["waypoints"][-2])
        route = plan_contact_route(grid, base, facing, approach, goal, cells, gap, overlap,
                                   heading, straight_only=True)
        if not route:
            return None
        if bridge:
            route["legs"] = bridge["legs"] + route["legs"]
            route["waypoints"] = bridge["waypoints"][:-1] + route["waypoints"]
            route["geometry"].update(start=start.tolist(), front=front.tolist())
            route["distance_cm"] += bridge["distance_cm"]
            route["turn_deg"] = bridge["turn_deg"]
        return route

    # If the rear corners cannot pivot at the start, first gain turning room
    # in the current heading. Re-aim from there, not from the original photo.
    for base in (start, start + forward * room / scale):
        route = attempt(base, 0)
        if route:
            return route
    for angle in (0, 30, -30, 60, -60, 90, -90, 135, -135, 180):
        route = attempt(start, angle, via=True)
        if route:
            return route
    return None


def plan_contact_route(grid,start,front,approach_stop,target,cells,gap_cm=2.,overlap_cm=1.,direction=None,
                       straight_only=False):
    from auto_navigation_geometry import plan_grid_route
    from vehicle_footprint import rectangle_motion_clear, plan_rectangle_route
    if grid.get('vehicle',{}).get('shape')!='rectangle':return None
    if not all(math.isfinite(x) and x>=0 for x in (gap_cm,overlap_cm)):return None
    start,front,approach,target=[np.asarray(p,float) for p in (start,front,approach_stop,target)]
    up=np.asarray(grid['up'],float);scale=grid['cm_per_scene_unit']
    route=(plan_rectangle_route(grid,start,front,approach,max_expansions=0) if straight_only
           else plan_grid_route(grid,start,front,approach))
    if route is None:
        if np.linalg.norm(start-approach)*scale>.05:return None
        route=dict(geometry=dict(start=start.tolist(),front=front.tolist(),up=up.tolist()),legs=[],waypoints=[start.tolist()])
    previous=(np.asarray(route['waypoints'][-1])-np.asarray(route['waypoints'][-2])) if len(route['waypoints'])>1 else front-start
    previous/=np.linalg.norm(previous)
    heading=np.array(direction,float) if direction is not None else previous.copy()
    heading-=heading@up*up
    if np.linalg.norm(heading)<1e-9:return None
    heading/=np.linalg.norm(heading)
    floor_target = target - up * ((target-approach) @ up)
    if abs((floor_target-approach) @ np.cross(up,heading))*scale > grid["vehicle"]["width_cm"]/2:
        return None
    contact = _near_face(grid, cells, floor_target, heading)
    if contact is None:
        return None
    gap_cm = float((contact-approach) @ heading * scale - grid["vehicle"]["length_cm"]/2)
    if gap_cm < 0:
        return None
    origin,u,v=[np.asarray(grid[k],float) for k in ('origin','basis_u','basis_v')]
    project=lambda p:np.array([(p-origin)@u,(p-origin)@v])*scale
    old=math.atan2(previous@v,previous@u);new=math.atan2(heading@v,heading@u)
    # Any required final alignment happens while the cup is still an obstacle.
    if not rectangle_motion_clear(grid,project(approach),old,new,project(approach)):return None
    contact_grid=dict(grid)
    occupied=np.asarray(grid['occupied'],bool).copy()
    for row,col in cells:
        if not (0<=row<occupied.shape[0] and 0<=col<occupied.shape[1]):return None
        occupied[row,col]=False
    contact_grid['occupied']=occupied.tolist()
    distance=gap_cm+overlap_cm
    end=approach+heading*distance/scale
    if not rectangle_motion_clear(contact_grid,project(approach),new,new,project(end)):return None
    route=copy.deepcopy(route)
    turn=math.degrees((new-old+math.pi)%(2*math.pi)-math.pi)
    if abs(turn)<1e-6:turn=0.
    if route['legs'] and not turn:route['legs'][-1]['distance_cm']+=distance
    else:route['legs'].append(dict(turn_deg=turn,distance_cm=distance))
    route['waypoints'].append(end.tolist())
    route['geometry'].update(target=target.tolist(),stop=end.tolist(),contact=contact.tolist())
    route.update(turn_deg=route['legs'][0]['turn_deg'],distance_cm=sum(l['distance_cm'] for l in route['legs']),
                 contact_target=True,contact_overlap_cm=overlap_cm,contact_direction=heading.tolist(),
                 approach_stop=approach.tolist(),contact_point=contact.tolist(),
                 planner='rectangle_contact_motion')
    return route
