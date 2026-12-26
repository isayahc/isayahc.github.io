"""Record SCARA handoffs with OpenForma's pinned interaction runtime.

Usage: python3 record.py /path/to/OpenForma
Requirements: Python 3.11+, numpy, pydantic 2 and Git.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
from pathlib import Path
import subprocess
import sys
from typing import Any

REVISION = "40f5c6b0c957fb008830620c356f3dcd73faa2c0"
OUTPUT = Path(__file__).resolve().parent / "traces.js"
ARM, REACH, CUBE, LIFT, MASS = 200, 320, 30, 95, 25
POSE_INTERVAL = 0.08  # Seconds per sample
GRIP, RELEASE, END = 60, 152, 244


def pose(x: float, y: float, z: float, yaw: float = 0) -> list[list[float]]:
    """Construct a right-handed rigid pose in millimetres and radians."""
    c, s = math.cos(yaw), math.sin(yaw)
    return [[c, -s, 0, x], [s, c, 0, y], [0, 0, 1, z], [0, 0, 0, 1]]


def motion(tick: int, gap: int) -> tuple[float, float, float, float, float]:
    """Produce shoulder, elbow, tool height, wrist yaw and jaw aperture."""
    def blend(start: int, end: int) -> float:
        """Apply smooth easing with zero endpoint velocity."""
        u = min(1, max(0, (tick - start) / (end - start)))
        return u * u * (3 - 2 * u)

    approach, swing, home = blend(0, 24), blend(86, 126), blend(198, END)
    heading = (1 - approach) * 0.36 + swing * math.pi / 2 + home * (0.36 - math.pi / 2)
    elbow = 2 * math.acos(REACH / (2 * ARM)) + (1 - approach + home) * 0.43
    shoulder = heading - elbow / 2
    bottom = LIFT * (1 - blend(24, 48) + blend(GRIP, 86))
    bottom += (gap - LIFT) * (blend(126, RELEASE) - blend(170, 198))
    opening = CUBE + 19 * (1 - blend(48, GRIP) + blend(RELEASE, 170))
    return shoulder, elbow, bottom + CUBE / 2, heading, opening


def run(api: Any, gap: int) -> dict[str, Any]:
    """Feed FK poses to OpenForma and record the resulting cube support chain."""
    actors = [
        api.Entity(body_id=name, kind="fixed", initial_pose_mm=pose(x, y, 0))
        for name, x, y in (("source", REACH, 0), ("target", 0, REACH))
    ]
    surfaces = [
        api.Surface(surface_id=actor.body_id + "_top", body_id=actor.body_id,
                    bounds_xy_mm=[-50, -50, 50, 50], height_mm=0)
        for actor in actors
    ]
    actions = ["grasp", "carry", "release"]
    d = CUBE / 2
    actors.extend([
        api.Entity(body_id="gripper", kind="actor", actions=["move", *actions],
                   initial_pose_mm=pose(0, 0, LIFT + d)),
        api.Entity(body_id="cube", kind="movable", actions=actions,
                   initial_pose_mm=pose(REACH, 0, d), initial_support="source_top",
                   contact_mm=[[x, y, -d] for x in (-d, d) for y in (-d, d)]),
    ])
    runtime = api.InteractionRuntime(api.InteractionSpec(entities=actors, surfaces=surfaces))
    frames: list[list[float | str]] = []
    error = ""
    for tick in range(END + 1):
        a, b, z, yaw, aperture = motion(tick, gap)
        x = ARM * (math.cos(a) + math.cos(a + b))
        y = ARM * (math.sin(a) + math.sin(a + b))
        runtime.update({"gripper": pose(x, y, z, yaw)}, {})
        if tick == GRIP:
            runtime.commands([api.InteractionCommand(
                action="grasp", entity="cube", actor="gripper")], "grasp", after=True)
        if tick == RELEASE:
            try:
                runtime.commands([api.InteractionCommand(
                    action="release", entity="cube", actor="gripper",
                    surface="target_top")], "place")
            except ValueError as exc:
                if str(exc) != "Unsupported placement: cube on target_top.":
                    raise
                error = str(exc)
        snapshot = runtime.snapshot()
        owner = snapshot["relationships"]["cube"]["parent"]
        cube = snapshot["poses_mm"]["cube"]
        values = [a, b, z, yaw, aperture, *(row[3] for row in cube[:3]),
                  math.atan2(cube[1][0], cube[0][0])]
        frames.append([*[round(n, 6) for n in values], owner])
        if error:
            break
    target = MASS if owner == "target" else 0
    assert frames[GRIP][-1] == "gripper"
    assert math.isclose(float(frames[RELEASE][7]) - d, gap)
    assert (gap, target, len(frames)) in ((0, 25, 245), (5, 0, 153))
    return {"gap": gap, "target": target, "events": snapshot["events"],
            "error": error, "frames": frames}


def main() -> None:
    """Verify upstream implementation, run both experiments and emit static traces."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    root = parser.parse_args().checkout.resolve()
    for name in ("domains/base.py", "processes/execution/interactions.py"):
        path = "forma_core/" + name
        original = subprocess.check_output(["git", "show", f"{REVISION}:{path}"], cwd=root)
        file = root / path
        if original != file.read_bytes():
            raise SystemExit(f"Check out {REVISION} of OpenForma first.")
        # Load only the two verified modules, avoiding unrelated app dependencies
        # imported by the full process execution package.
        name = path.removesuffix(".py").replace("/", ".")
        spec = importlib.util.spec_from_file_location(name, file)
        if spec is None or spec.loader is None:
            raise ImportError(name)
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        spec.loader.exec_module(module)
    api = sys.modules["forma_core.processes.execution.interactions"]
    data = {"revision": REVISION, "arm": ARM, "reach": REACH, "mass": MASS,
            "size": CUBE, "dt": POSE_INTERVAL, "release": RELEASE,
            "tolerance": api.InteractionSpec.model_fields["contact_tolerance_mm"].default,
            "cases": [run(api, gap) for gap in (0, 5)]}
    OUTPUT.write_text("// Generated by record.py with OpenForma.\nwindow.ScaraTraces=" +
                      json.dumps(data, separators=(",", ":")) + ";\n", encoding="utf-8")
    for case in data["cases"]:
        print(f"{case['gap']} mm, {len(case['frames'])} samples, {case['target']} g on target")


if __name__ == "__main__":
    main()
