# MA-06 Lunar Hexapod

Open the repository's `index.html` in a WebGL 2 browser. The opening scene runs locally. The robot, its terrain and the illustrated sky are generated in JavaScript using Three.js. The original gear transfer lives at `gripper.html`.

The robot is a kinematic concept. The height field drives the foot placements, and inverse kinematics determines the joint angles. This study does not calculate forces, traction, dynamic balance or material strength. The terrain and Earth are artistic representations.

## Explore

- Drag to orbit. In full screen, use two fingers or the wheel to zoom.
- Select **Camera → Gait analysis** to see joint centers and scrub a stride. Orange marks stance. Blue marks swing.
- Select **Explode** to separate the assemblies at the current pose. **Assemble** restores the prior view when the camera has been left alone.
- With the viewport focused, use arrows to orbit, plus and minus to zoom, Space to play or pause, E to separate parts and R to reset the camera.
- Reduced motion starts paused. The render loop stops offscreen and in hidden tabs. The two WebP posters are renders of the opening pose.

## Check the motion

Open [check-motion.html](check-motion.html) locally. It samples 2,048 intervals over 32 strides and compares the endpoints at the terrain wrap. It measures world-space foot slip during stance, center contact, ankle alignment, simultaneous stance count and continuity of the vehicle transforms. It uses the production geometry and inverse kinematics without allocating a WebGL renderer.

## Make the portable file

From the repository root, with Python 3.10 or later, run

```sh
python3 lunar/export.py MA-06-Lunar-Hexapod.html
```

The export embeds both 3D viewers, project thumbnails, type, styles, scripts and license notices. The remaining project pages, demos, tutorial and external profiles are ordinary links. The generated file is a distribution artifact and does not need to be checked in.

## Source map

- [rover.js](rover.js) builds the rigid assemblies, solves the three joint angles per leg and poses the separated parts.
- [terrain.js](terrain.js) builds the periodic height field, mountains, Earth, stars, foot impressions and dust.
- [stage.js](stage.js) frames and lights the model.
- [viewer.js](viewer.js) handles input, animation, camera presets, projected leaders and the gait display.
- [viewer.css](viewer.css) styles the scene and the header.
- [Vendor notes](../vendor/README.md) document the shared Three.js build. Space Grotesk Bold is subset under the [SIL Open Font License](type/OFL.txt).
