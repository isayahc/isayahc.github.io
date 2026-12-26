# MA-07 · Space Miner

The homepage opens in live free flight. The drone finds a seam, uses its thrusters to approach, fires its laser, then flies toward the ore and draws it in with the tractor. **Take control** puts you in the same flight with the existing velocity, heading, asteroids and loose ore. Both modes support fullscreen. Sound is optional.

Press **T** or choose **Watch flight** in Pause to hand the drone back to the autopilot. A flight key, a tap on the scene or **Take control** returns control to you. Free flight also switches to autopilot after 24 seconds without input. Disable that option in Pause for longer stretches of unassisted coasting. The option starts off for visitors who prefer reduced motion. Timed sectors and paused games never start autopilot on their own.

The world continues to move while you watch. Your fuel, hull, flight clock, cargo and score stay unchanged. Autopilot can deplete a seam and clear loose ore. The remaining asteroids and fragments are yours to mine when you take over.

## First flight

Point at a nearby veined rock and hold Fire until it breaks. Give the drone a short forward burn, release thrust and coast toward the ore. Hold Tractor within 16 m. Brake before you overshoot or turn around and fly back. A piece counts when it reaches the cargo bay.

To feel how the controls work, thrust sideways, release the key, then turn to face the other way. The view turns with the drone. Its velocity stays fixed in space until thrust or a collision changes it.

| Action | Desktop | Touch |
| --- | --- | --- |
| Turn or pitch | Move the mouse or use the arrow keys | Drag across the sky |
| Roll | Q and E | Curved arrows |
| Thrust and strafe | W A S D | Drag the left stick |
| Rise or descend | R and F | Vertical arrows |
| Brake | X | Brake |
| Fire on the sight | Hold the left mouse button or Space | Hold Fire |
| Attract nearby ore | Shift or right mouse button | Tractor |
| Switch between the chase and nose cameras | V | Camera button |
| Capture or release the mouse | M | — |
| Fullscreen | G or fullscreen button | Fullscreen button |
| Watch or take control | T | Pause → Watch flight or Take control |
| Pause | Escape or P | Pause button |

On desktop, clicking **Take control** requests mouse capture. With the cursor free, drag to turn and click a rock to fire at it. Touch also supports tapping a rock. The laser has a 94 m reach. Aiming into open space produces a miss. Excessive heat disables the laser until it cools.

The small ring with wings marks the direction of motion. It turns amber when flying backward. The radar shows rocks, cyan ore, a line for velocity, a 16 m tractor radius and a white square marking launch. Vertical stems distinguish rocks above and below the flight plane. A diamond points toward the nearest fragment, including when it is behind you.

Gold, cyan and violet veins yield four, five and six pieces respectively. Loose ore drifts for 90 seconds. The intake attracts pieces automatically within 5.5 m. Four damaging impacts or an empty tank end the run. To try a timed challenge, pause and select **Play sector 1**. The three sectors ask for 12, 18 and 26 ore. Free flight has no quota. Best times and free-flight hauls use local storage when available.


## Inspecting the drone

The homepage and Watch flight open in **Tracking**. The camera looks ahead over the right shoulder and follows the drone through turns. Choose **Camera → Front view** to see the optics and landing gear from ahead. Choose **Camera → Auto orbit** to circle the drone. Leaving the game restores Tracking.

Drag to orbit. Pinch to zoom or use the wheel in fullscreen. With the canvas focused, use the arrow keys to orbit, plus and minus to zoom, Space to pause, E to separate the assemblies and R to reset the camera. **Camera → Flight replay** opens the original 48-second inspection timeline with speed, pulses and range. Return to Tracking to resume the live view. **Explode → CAD files** downloads STEP solids, editable feature trees, the part manifest and the initial scene.

## Implementation

- [FormaRust's workbench](https://github.com/Mapped-Assembly/FormaRust/tree/e86690be556897795a942e702d2e8e31220e3dee/crates/forma-core) generates 29 solid designs from [cad.rs](engine/src/bin/cad.rs). The STEP files, feature trees and display meshes share source geometry. The assembly has 62 placements across 16 moving groups. [The Rust adapter](engine/src/lib.rs) builds a FormaRust `Scene`, obtains the engine lever arm from a scene transform and supplies the poses for inspection and flight.
- [The flight model](engine/src/mining.rs) advances in Rust at 120 fixed steps per simulated second. [The attitude controller](engine/src/attitude.rs) integrates a unit quaternion. It handles yaw, pitch and roll without a pitch limit or automatic leveling. Releasing rotation commands stops the turn using control jets. Translational velocity remains in the local inertial frame. X commands thrust against that velocity. This is a custom WebAssembly simulation with simplified jet torques and spherical collision bodies. It omits long-range orbital gravity and does not use MuJoCo.
- [Autopilot](engine/src/mining/autopilot.rs) updates its thruster and mining inputs at 20 Hz. It tracks an asteroid by its world address and predicts closest approach to surrounding rocks. Manual and automatic controls use the same 120 Hz flight model.
- [The asteroid field](engine/src/belt.rs) contains a launch area and two interleaved drifting grids. The generator uses the sector and absolute cell address. Moving the loaded region reconstructs the original trajectory at the current time. Damage to asteroids and depleted locations persist for the current run. The generator never reads the camera heading. Both grids stream four cells in each direction. Visibility fades smoothly between 102 and 220 m, with a fixed radius and mesh per asteroid. Rocks between the camera and drone fade as the camera swings past.
- Dry mass is 158 kg. The drone starts with 22 kg of propellant and adds 1.5 kg per piece. The model allows 1,380 N of translational thrust and assumes 7,200 m/s effective exhaust velocity. These are game parameters. The CAD model is a concept without flight qualification.
- Rust owns the world state, sight intersection tests, impacts, loose ore and cargo. [miner.js](miner.js) passes the physical controls and camera projection to Rust. The chase view accounts for side slip. The nose view looks straight down the forward axis. Both use the same flight state. The laser and tractor are fictional systems.
- [drone.js](drone.js) renders the workbench meshes and adds markings, cables, lights and exhaust. [space.js](space.js) generates the sky. [field.js](field.js) renders the asteroids, laser, collectible fragments and debris. Decorative stone chips have no cargo value. The opening shot starts on a small gold seam within range of the cutter.

## Rebuild and check

Use Python 3, Node.js and a current Rust toolchain. Run from the portfolio root with a clean sibling checkout of FormaRust at the pinned revision.

```sh
git clone https://github.com/Mapped-Assembly/FormaRust.git ../FormaRust
git -C ../FormaRust checkout --detach e86690be556897795a942e702d2e8e31220e3dee
rustup target add wasm32-unknown-unknown
python3 lunar/engine/build.py
python3 lunar/export.py MA-07-Autopilot.html
```

The build regenerates `lunar/engine/src/inventory.json`, `lunar/ma07.js` and `lunar/engine/target/MA-07-CAD.zip`. It runs fifteen Rust tests, including a return to previously mined cells, a thrust reversal, a full pitch loop, the CAD frame orientation and all three sectors at two screen shapes. [parity.cjs](engine/parity.cjs) checks the embedded binary digest and compares 513 native inspection poses and 720 piloted frames against WebAssembly. Open [check-motion.html](check-motion.html) to test the browser module independently of WebGL. It checks autopilot, the visibility horizon, handoff, the inspection loop, manual shots, ore recovery, coasting through a half turn, braking, timestep consistency, pitch and roll, the nose camera and stationary fire at both screen shapes.

To check the STEP geometry with a second kernel, use a Python installation with FreeCAD and Part available. On Linux with FreeCAD installed in `/usr/lib/freecad/lib`, run

```sh
PYTHONPATH=/usr/lib/freecad/lib /usr/bin/python3 lunar/engine/verify_step.py lunar/engine/target/drone
```

The check requires the expected digests and one valid solid per STEP file with volume within one part per million of the workbench result.

The exported HTML includes the portfolio home, game, CAD download and MA gripper. They run offline in a browser with WebGL 2 and WebAssembly. Other portfolio projects and tutorials retain their hosted links.

## Rendering without WebGL

The homepage automatically switches to Canvas 2D when WebGL 2 is unavailable, fails to initialize or loses its context. Both paths share the Rust model, controls, camera, scene transforms and CAD meshes. The software renderer uses a CPU depth buffer for the drone, projected mineral sprites and simplified lighting. It trades shading detail and frame rate for compatibility. The original canvas remains the input target.

Browsers that cannot instantiate the flight module load `flight-js.js` on demand. This file is a translation of the embedded Rust binary. The offline exporter includes it inline. To regenerate it after changing the binary, install Binaryen 123 and esbuild 0.28.2 and put their binaries on PATH before running the normal build. To rebuild just the JS translation and check both paths against the native fixtures, run these commands from the repository root with Node installed.

```sh
cd lunar/engine
node translate.cjs
node parity.cjs
```
