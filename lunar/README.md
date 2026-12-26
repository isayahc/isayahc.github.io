# MA-06 Lunar Hexapod

Open the repository's `index.html` in a browser with WebAssembly and WebGL 2. The rover opens immediately. The checked-in payload runs over a local file URL with no server. The original gear transfer remains at `gripper.html`.

## What runs where

- [FormaRust's workbench](https://github.com/Mapped-Assembly/FormaRust/tree/e86690be556897795a942e702d2e8e31220e3dee/crates/forma-core) builds 23 distinct solid models from the operations in [cad.rs](engine/src/bin/cad.rs). Their tessellations, STEP files and editable trees all come from the same designs. The assembly uses 90 placements in 37 rigid groups.
- [The Rust adapter](engine/src/lib.rs) gives a FormaRust `Scene` its transform hierarchy, calculates foot targets over a [periodic terrain](engine/src/terrain.rs) and calls `forma_core::ik::solve` for each leg at every pose. The native build and the WebAssembly module share the adapter. The module exposes the transforms and gait data through typed memory. The browser can seek directly to a pose.
- [rover.js](rover.js) displays the workbench meshes in Three.js and adds decorative hardware, cables, optics and markings. [terrain.js](terrain.js) displays the shared ground grid, dust, stars and distant landscape. [stage.js](stage.js) handles framing and lighting. [viewer.js](viewer.js) controls playback and the overlays.

This is a kinematic concept. Stance and swing are planned, and the joint solver tracks the requested ankle positions. The demo does not simulate contact forces, traction, balance or material strength. The CAD files cover the modeled solids. Render details are excluded. Clearances and manufacturability are unverified.

## Explore

- Drag to orbit. In full screen, use two fingers or the wheel to zoom.
- Select **Camera → Gait analysis** to scrub a stride and inspect the largest ankle positioning error among the six legs. Orange marks stance and blue marks swing.
- Select **Explode** to separate the assemblies. **CAD files** downloads the individual STEP solids, workbench trees, placement manifest and initial scene. **Assemble** restores the prior view if the camera was left alone.
- With the viewport focused, use the arrow keys to orbit, plus and minus to zoom, Space to play or pause, E to separate parts and R to reset the camera.
- Reduced motion starts paused. The render loop stops offscreen and in hidden tabs. The two WebP posters show the opening pose if the 3D view is unavailable.

## Make a portable copy

From the repository root with Python 3.10 or later, run

```sh
python3 lunar/export.py MA-06-FormaRust.html
```

The HTML embeds the runtime, CAD archive, both 3D viewers, project thumbnails, type, styles, scripts and license notices. The other project pages, demos, tutorial and external profiles remain links. [Vendor notes](../vendor/README.md) document the Three.js build. Space Grotesk Bold is subset under the [SIL Open Font License](type/OFL.txt).

## Rebuild and verify the engine

Use a separate FormaRust checkout next to the portfolio repository. The build checks that the core source matches the pinned commit. With Rust, Node.js and Python installed, run these commands in the portfolio root on a fresh checkout.

```sh
git clone https://github.com/Mapped-Assembly/FormaRust.git ../FormaRust
git -C ../FormaRust checkout --detach e86690be556897795a942e702d2e8e31220e3dee
rustup target add wasm32-unknown-unknown
python3 lunar/engine/build.py
```

That regenerates `lunar/engine/src/inventory.json` and `lunar/ma06.js`, runs the Rust unit tests and compares the embedded module with 2,049 native samples, including partially separated poses. The downloadable archive is also available under `lunar/engine/target/MA-06-CAD.zip`.

Open [check-motion.html](check-motion.html) locally to check the actual render transforms against the solver over 32 strides. It measures foot slip during stance, ground contact at the foot center, ankle alignment, stance count and continuity across the terrain wrap. It uses the solver's 0.5 mm convergence threshold.

To independently verify the STEP files with FreeCAD's Open CASCADE kernel, use a Python environment with the FreeCAD and Part modules. For example, on a system with the modules installed under `/usr/lib/freecad/lib`, run

```sh
PYTHONPATH=/usr/lib/freecad/lib /usr/bin/python3 lunar/engine/verify_step.py lunar/engine/target/cad
```

The check validates the manifest digests and requires a single valid solid in each file with a volume matching FormaRust within one part per million.
