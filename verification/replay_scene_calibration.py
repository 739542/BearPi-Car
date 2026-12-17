"""Replay local photo jobs without inference, cache changes, a server or a car.

Run with the vision Python environment. Pass job directories, or omit them to
check the latest completed reconstruction for each named set of photos.
"""
import argparse
import json
from pathlib import Path
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import auto_scene_targets as targets


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def latest_jobs():
    jobs = {}
    for result in sorted((ROOT / "local_reconstructions").glob("*/result.json"),
                         key=lambda p: p.stat().st_mtime, reverse=True):
        folder = result.parent
        if (folder/"semantic_scene.json").is_file() and (folder/"semantics").is_dir():
            jobs.setdefault(read(folder/"inputs.json")["name"], folder)
    return list(jobs.values())


def replay(folder):
    import pycolmap
    inputs, result = read(folder/"inputs.json"), read(folder/"result.json")
    before = read(folder/"semantic_scene.json")
    options = {k: inputs[k] for k in ("marker_size_cm", "car_width_cm", "car_length_cm",
               "car_shape", "table_support_mode", "cup_action", "marker_max_reprojection_px") if k in inputs}
    model = pycolmap.Reconstruction(str(folder/result["sparse_model"]))
    with patch.object(targets, "_write_scene", lambda _, scene: scene):
        after = targets.automatic_scene(folder, model, result, reuse_masks=True, **options)

    def routes(scene):
        return {t["id"] for t in scene["targets"] if t.get("reachability") == "reachable"}
    old, new = routes(before), routes(after)
    ready = after["calibration"]["state"] == "ready"
    lost = old - new
    problems = []
    if before["calibration"]["state"] == "ready" and not ready:
        problems.append("lost calibration")
    if lost:
        problems.append("lost routes: " + str(sorted(lost)))
    if new and (not ready or not after.get("navigation_grid")):
        problems.append("route without validated calibration/grid")
    if any("缓存" in warning for warning in after["semantics"]["warnings"]):
        problems.append("incomplete mask cache")
    print(json.dumps(dict(name=inputs["name"], job=folder.name, ready=ready,
                          reason=after["calibration"].get("reason"), routes=sorted(new),
                          gained=sorted(new-old), problems=problems), ensure_ascii=False), flush=True)
    return not problems


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jobs", type=Path, nargs="*")
    jobs = parser.parse_args().jobs or latest_jobs()
    if not jobs:
        parser.error("No cached photo jobs found")
    results = [replay(folder.resolve()) for folder in jobs]
    sys.exit(0 if all(results) else 1)
