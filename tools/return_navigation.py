"""Validate inverse completed motion; this module never sends motor commands."""
import math

import numpy as np

from vehicle_footprint import rectangle_motion_clear


def plan_retrace_home(grid, history, current, initial):
    """Backtrack translations, undo turns at their original checked locations.

    Only the initial retreat from contact can exempt the contacted target's
    exclusive cells. Unknown floor and all other obstacles remain unchanged.
    """
    if not history or grid.get('vehicle', {}).get('shape') != 'rectangle':
        return None
    origin, u, v, up = [np.asarray(grid[k], float) for k in ('origin', 'basis_u', 'basis_v', 'up')]
    scale = float(grid['cm_per_scene_unit'])
    project = lambda p: np.array([(p-origin) @ u, (p-origin) @ v]) * scale
    angle = lambda vector: math.atan2(vector @ v, vector @ u)
    wrap = lambda value: (value + math.pi) % (2 * math.pi) - math.pi
    close = lambda a, b: np.linalg.norm(np.asarray(a)-np.asarray(b)) * scale < .01
    events = []
    previous_end = initial['start']
    previous_front = np.asarray(initial['front'])-initial['start']
    try:
        for record in history:
            path = np.asarray(record['waypoints'], float)
            geometry = record['geometry']
            if (len(path) < 2 or not np.isfinite(path).all()
                    or not close(path[0], previous_end)
                    or not close(geometry['start'], path[0])
                    or not close(geometry['stop'], path[-1])):
                return None
            heading = np.asarray(geometry['front'])-geometry['start']
            if abs(wrap(angle(heading)-angle(previous_front))) > 1e-5:
                return None
            for index, (start, stop) in enumerate(zip(path, path[1:])):
                delta = stop-start
                distance = float(np.linalg.norm(delta)*scale)
                if distance < 1e-7:
                    continue
                if max(abs((np.asarray([start,stop])-origin) @ up))*scale > .5:
                    return None
                old, new = angle(heading), angle(delta)
                turn = wrap(new-old)
                if abs(turn) > 1e-7:
                    events.append(('turn', start, old, new, math.degrees(turn), None))
                cells = None
                if record.get('contact_target') and index == len(path)-2:
                    if not close(start, record['approach_stop']):
                        return None
                    cells = record['return_contact_cells']
                events.append(('move', (start,stop), new, new, distance, cells))
                heading = delta
            previous_end, previous_front = path[-1], heading
        if (not close(current['start'], previous_end)
                or abs(wrap(angle(np.asarray(current['front'])-current['start'])-angle(previous_front))) > 1e-5):
            return None
        legs, waypoints = [], [list(current['start'])]
        for kind, position, old, new, amount, cells in reversed(events):
            if kind == 'turn':
                if not rectangle_motion_clear(grid, project(position), new, old, project(position)):
                    return None
                legs.append(dict(turn_deg=-amount, distance_cm=0.))
            else:
                start, stop = position
                checked_grid = grid
                if cells is not None:
                    occupied = np.asarray(grid['occupied'], bool).copy()
                    for row, col in cells:
                        if not (0 <= row < occupied.shape[0] and 0 <= col < occupied.shape[1]):
                            return None
                        occupied[row,col] = False
                    checked_grid = dict(grid, occupied=occupied.tolist())
                if not rectangle_motion_clear(checked_grid, project(stop), new, new, project(start)):
                    return None
                legs.append(dict(turn_deg=0., distance_cm=amount, backward=True))
                waypoints.append(start.tolist())
        if not legs:
            return None
        return dict(home=True, planner='rectangle_retrace_home',
                    turn_deg=legs[0]['turn_deg'], distance_cm=sum(leg['distance_cm'] for leg in legs),
                    legs=legs, waypoints=waypoints,
                    geometry=dict(start=list(current['start']), front=list(current['front']),
                                  up=list(initial['up']), target=list(initial['start']), stop=list(initial['start'])))
    except (KeyError, ValueError, TypeError, IndexError):
        return None
