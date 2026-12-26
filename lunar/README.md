# MA-07 · Space Miner

The portfolio opens on a 48-second loop. The MA-07 fires on six passing asteroids and draws the fragments into its cargo bay. Drag to inspect it, or select **Play Space Miner** to take control. The game starts its clock on the first control input. Sound is optional. The showcase and the game both have a fullscreen button.

## Flying and mining

| Action | Desktop | Touch |
| --- | --- | --- |
| Aim and fire | Click an asteroid or hold and drag | Tap a rock or hold and drag |
| Fire with aim assist | Hold Space | Hold Fire |
| Recover ore within 46 m | Hold Shift | Hold Tractor |
| Thrust and strafe | W A S D | Drag the stick |
| Turn left and right | Q E or left and right arrows | Curved arrows |
| Move up and down | R F | Vertical arrows |
| Brake | X | Brake |
| Pause or resume | P or Escape | Pause or Resume |
| Return to the showcase | Exit | Exit |

Fire until the rock breaks. Gold, cyan and violet veins yield four, five and six ore fragments respectively. **Only ore that reaches the drone counts.** Steer within 8 m of a piece for automatic recovery, or use the tractor to bring it in from farther away. Loose pieces drift for 32 seconds. The radar marks them in cyan and shows a 46 m collection radius.

Fire in bursts to manage heat. At full heat the laser shuts down until it cools. Releasing thrust lets the drone coast. Turning and braking consume propellant. Four hull hits or an empty tank end the run.

The three timed sectors ask for 12, 18 and 26 ore. **Play endless** is available from Pause or after the last sector. New arrivals get faster as cargo increases. The browser stores sector times and the best completed endless haul locally when storage is available.

## Inspecting the drone

Drag to orbit. Pinch to zoom or use the wheel in fullscreen. With the canvas focused, use the arrow keys to orbit, plus and minus to zoom, Space to pause, E to separate the assemblies and R to reset the camera. **Camera → Flight data** opens a timeline with speed, pulses and range. **Explode → CAD files** downloads STEP solids, editable feature trees, the part manifest and the initial scene.

## Implementation

- [FormaRust's workbench](https://github.com/Mapped-Assembly/FormaRust/tree/e86690be556897795a942e702d2e8e31220e3dee/crates/forma-core) generates 29 solid designs from [cad.rs](engine/src/bin/cad.rs). The STEP files, feature trees and display meshes share source geometry. The assembly has 62 placements across 16 moving groups. [The Rust adapter](engine/src/lib.rs) builds a FormaRust `Scene`, obtains the engine lever arm from a scene transform and supplies the poses for inspection and flight.
- [The flight model](engine/src/mining.rs) uses a custom Rust integrator compiled to WebAssembly. It models translation on three axes and powered yaw at 120 fixed steps per simulated second. Pitch and roll are stabilized. The local inertial model omits orbital gravity, atmospheric drag and long-range orbital dynamics. The game uses simplified collisions and fictional laser and tractor systems. It does not run MuJoCo.
- Dry mass is 158 kg. The drone starts with 22 kg of propellant. Each piece of cargo adds 1.5 kg. Each jet channel supplies up to 240 N. The model uses an effective exhaust velocity of 2,100 m/s. These are gameplay assumptions. The CAD model is conceptual and has no flight qualification.
- Rust owns target selection, hits, drifting bodies, the cargo ledger and mission outcomes. A manual shot tests the chase camera's sight line against the moving asteroids. Assisted fire favors visible targets near the center of the frame. [miner.js](miner.js) sends controls and projection parameters to Rust and reads a packed numeric snapshot for the instruments.
- [drone.js](drone.js) renders the workbench meshes and adds markings, cables, lights and exhaust. [space.js](space.js) generates the sky. [field.js](field.js) renders the asteroids, laser, collectible fragments and debris. Decorative stone chips have no cargo value. The opening shot follows a scripted timeline. Pilot mode uses the running simulation.

## Rebuild and check

Use Python 3, Node.js and a current Rust toolchain. Run from the portfolio root with a clean sibling checkout of FormaRust at the pinned revision.

```sh
git clone https://github.com/Mapped-Assembly/FormaRust.git ../FormaRust
git -C ../FormaRust checkout --detach e86690be556897795a942e702d2e8e31220e3dee
rustup target add wasm32-unknown-unknown
python3 lunar/engine/build.py
python3 lunar/export.py MA-07-Asteroid-Miner.html
```

The build regenerates `lunar/engine/src/inventory.json`, `lunar/ma07.js` and `lunar/engine/target/MA-07-CAD.zip`. It runs seven Rust tests. [parity.cjs](engine/parity.cjs) checks the embedded binary digest and compares 513 native inspection poses and 720 piloted frames against WebAssembly. Open [check-motion.html](check-motion.html) to test the browser module independently of WebGL. It checks the loop, aim, breakup, recovery, loaded mass, flight, timestep consistency, both screen shapes, three sectors and endless play.

To check the STEP geometry with a second kernel, use a Python installation with FreeCAD and Part available. On Linux with FreeCAD installed in `/usr/lib/freecad/lib`, run

```sh
PYTHONPATH=/usr/lib/freecad/lib /usr/bin/python3 lunar/engine/verify_step.py lunar/engine/target/drone
```

The check requires the expected digests and one valid solid per STEP file with volume within one part per million of the workbench result.

The exported HTML includes the portfolio home, game, CAD download and MA gripper. They run offline in a browser with WebGL 2 and WebAssembly. Other portfolio projects and tutorials retain their hosted links.
