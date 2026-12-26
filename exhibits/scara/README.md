# SCARA handoff

This experiment reconstructs the [pick-and-place tutorial](../../tutorials/gmi-openforma/index.html) with two new runs. OpenForma's [interaction runtime](https://github.com/Mapped-Assembly/OpenForma/blob/40f5c6b0c957fb008830620c356f3dcd73faa2c0/forma_core/processes/execution/interactions.py#L190-L217) makes the release decision and computes each cube pose. The browser replays these recorded states. The robot housing, joint schedule and 320 mm radial reach are illustrative.

Each 200 mm link contributes to the gripper position through forward kinematics. The 30 mm cube starts on a 100 mm square pad. The jaws grasp at sample 60, lift by 95 mm and carry the cube through 90°. At sample 152, OpenForma checks all four bottom anchors against the target's upward-facing surface with its default 3 mm tolerance.

| Endpoint | Final owner | Target mass | Frames | Simulated time |
| --- | --- | ---: | ---: | ---: |
| Flush | Target pad | 25 g | 245 | 19.52 s |
| 5 mm high | Gripper | 0 g | 153 | 12.16 s |

The rejected release leaves the original grasp intact and stops the run before the return step. The assumed mass of 25 g follows cube ownership. These runs verify kinematic support and custody. They provide no force, friction, collision, torque or physical safety evidence.

## Reproduce the data

Use Python 3.11 or later with NumPy and Pydantic 2. From this directory, provide a local checkout of OpenForma at revision `40f5c6b0c957fb008830620c356f3dcd73faa2c0`.

```sh
python3 record.py /path/to/OpenForma
```

The recorder checks both upstream source files against the pinned Git revision, drives the arm and writes `traces.js`. Each feedback frame stores shoulder angle, relative elbow angle, grip height, tool yaw, jaw aperture, cube X, Y and Z, cube yaw and the final parent at that sample. Angles use radians and lengths use millimetres. Samples are 80 ms apart. The graphic interpolates between samples and labels the release gap at the destination.

The section markup lives in the homepage under `#verification`. Load `traces.js` before `scara.js` and include `scara.css`. No server calls are needed during playback.
