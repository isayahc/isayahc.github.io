# MA-07 Mining Drone

Open the portfolio's `index.html` in a modern browser with WebGL 2 and WebAssembly. The initial flyby runs from the checked-in files without a server. A still image covers startup and browsers without 3D support. The original MA gripper is available at `gripper.html`.

## Fly Space Miner

Choose **Play Space Miner** for a timed mission. Collect three cyan crystals in any order, then brake beside the orange lander to send the cargo home. Try the next sector or replay one to beat your time. The clock and propellant use start with the first command. Best times use local browser storage where available. Sound starts muted.

| Action | Keyboard | Touch or mouse |
| --- | --- | --- |
| Fire lateral thrusters | WASD or arrows | Drag the stick on touch screens |
| Fly to a point | Tab to the range marker and press Enter | Tap a deposit, terrain point, range marker or radar target |
| Brake horizontally | Hold X | Hold Brake on touch screens |
| Raise or lower the altitude target | R or F | Up or down |
| Turn left or right | Q or E | Curved arrows |
| Toggle altitude hold | H | Alt hold or Manual lift |
| Extract | Hold Space | Hold the mining button |
| Pause or resume | P or Escape | Pause or Resume |
| Return to the previous portfolio view | Tab to Exit and press Enter | Exit or Back to portfolio |

The camera stays north-up. A short lateral burn changes velocity. Release the stick to coast, then use opposite thrust or X to stop. The orange marker estimates where full braking would bring the drone to rest. A waypoint uses the same thrusters, steers around blocking deposits and the lander, and brakes on approach. Direct lateral input or braking cancels it.

**Altitude hold starts on.** It spends propellant to maintain height above the scene datum. The clearance readout measures actual space under the skids. Turning hold off hands you the lift engines immediately. Hold R or the up arrow on the touch panel to burn and release to fall. To practice a soft landing, lower the setpoint with F in assisted mode. Keep touchdown speed below 1.05 m/s vertically and 1.3 m/s horizontally.

Within 5.9 m of a deposit the mining control also requests horizontal braking. Extraction requires horizontal speed below 0.68 m/s, vertical speed below 0.55 m/s and a center height at most 4.4 m. A full extraction takes 1.35 seconds of stable aim. Partial progress stays with the deposit. The lander accepts a full load under the same speed and height conditions within 6.1 m.

## Inspect the mechanism

Drag to orbit and use the wheel in full screen or pinch to zoom. With the viewport focused, the arrow keys orbit, plus and minus zoom, Space toggles playback, E separates the assemblies and R resets the camera. **Camera → Flight data** displays nominal speed, lift and clearance. Drag the timeline to scrub the flyby. **Explode → CAD files** downloads STEP solids, editable feature trees, the part manifest and the initial scene.

## How it works

- [FormaRust's workbench](https://github.com/Mapped-Assembly/FormaRust/tree/e86690be556897795a942e702d2e8e31220e3dee/crates/forma-core) creates 29 distinct solid designs from [cad.rs](engine/src/bin/cad.rs). Their display triangles, STEP files and workbench trees share source geometry. The scene uses 62 placements across 16 moving groups. [The Rust adapter](engine/src/lib.rs) builds and validates a FormaRust `Scene`, gets engine lever arms and skid height from scene transforms, and exposes typed arrays for native and browser use.
- The opening is a scripted 48-second flight with four stops on a periodic terrain. [The flight simulator](engine/src/mining.rs) drives the playable mission at 120 fixed steps per simulated second. It integrates translation in three axes and yaw. It models a local constant 1.62 m/s² gravity field, no atmospheric drag, finite thrust and fuel, a level deck, powered yaw control, simplified skid contacts and a powered range guard. Pitch and roll are assumed stabilized. The model is a custom Rust integrator compiled to WebAssembly. It does not run MuJoCo or simulate a complete six-axis spacecraft.
- The vehicle is fictional. Dry mass is 158 kg. It starts with 22 kg of propellant and takes on 8 kg per crystal. The four lift engines can supply 744 N total. Opposed jets supply up to 480 N of lateral thrust, with differential firing for yaw. The simulator subtracts propellant from the magnitude of the active jet forces using an assumed effective exhaust velocity of 2,100 m/s. The stopping estimate assumes constant mass and maximum available horizontal thrust. Impacts, the mining laser, cargo transfer and return launch are simplified for play.
- [drone.js](drone.js) renders the workbench meshes using Three.js and adds cables, markings, lights, hardware and exhaust. [terrain.js](terrain.js) shares the height grid with Rust. [field.js](field.js) draws the beam, crystals and lander. These visual extras are outside the CAD inventory. The exported parts are concept geometry. Fit, structural integrity and flight performance are unverified.

The environment and controls draw on [NASA Glenn's Moon overview](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/moon/) and [NASA's guidance, navigation and control overview](https://www.nasa.gov/smallsat-institute/sst-soa/guidance-navigation-and-control/). Vehicle dimensions, thruster specifications and game rules are design choices.

## Rebuild and check

Run these commands from the portfolio root with Python 3, Node.js and a current Rust toolchain. Use a clean sibling checkout of FormaRust at the pinned revision.

```sh
git clone https://github.com/Mapped-Assembly/FormaRust.git ../FormaRust
git -C ../FormaRust checkout --detach e86690be556897795a942e702d2e8e31220e3dee
rustup target add wasm32-unknown-unknown
python3 lunar/engine/build.py
python3 lunar/export.py MA-07-Space-Miner.html
```

The build regenerates `lunar/engine/src/inventory.json`, `lunar/ma07.js` and `lunar/engine/target/MA-07-CAD.zip`. It runs six Rust tests, including all 18 sector and collection-order combinations. [parity.cjs](engine/parity.cjs) verifies the embedded module digest and compares 513 native inspection poses and 720 piloted frames with WebAssembly. Open [check-motion.html](check-motion.html) to test the browser module independently of WebGL. It checks the flyby seam, powered hover, free fall, coasting, braking, update-rate independence and three trips home.

For a second geometry kernel check, use a Python installation with FreeCAD and Part available. On Linux with FreeCAD installed in `/usr/lib/freecad/lib`, run

```sh
PYTHONPATH=/usr/lib/freecad/lib /usr/bin/python3 lunar/engine/verify_step.py lunar/engine/target/drone
```

The check verifies file digests and requires one valid solid per STEP file with a volume within one part per million of the workbench result. The HTML export includes the landing scene, mini-game and gripper. Other projects and tutorials retain their hosted links.
