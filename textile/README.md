# T–01 thermal vest

Open [the study](../projects/thermal-vest.html) directly in a modern browser. No server, external model downloads or npm install are required. The study reuses the site's Three.js build and Space Grotesk font. WebGL 2 enables the 3D views. Without WebGL the preview is static and the WebAssembly controls and downloads remain available.

## Try the experiment

1. Choose **Run the 30-second test** under **How it works**. The model advances two minutes to warm up, opens the left branch and pauses thirty simulated seconds later.
2. Inspect **Layers → Isolate heater**. The seventh pass of the trace has a visible gap. Reconnect it and observe the power draw and recovery.
3. Reset, choose **Back**, and set the target to 42 °C and the air to −15 °C. At 10×, after a minute of wall time the simulated back panel settles near 40.3 °C. It has reached its 10.41 W limit. The smaller chest heaters reach 42 °C.
4. CSV exports the latest hour of simulated measurements, including changes to settings and open circuits. Each recorded temperature is an average for one panel. Resetting the experiment or running the preset clears the history.

Drag to orbit or focus the 3D view and use the arrow keys, plus, minus and Home. Reduced-motion users start paused and zone changes skip camera animation.

## Build and check

From the repository root, package the interactive study as a single offline file with Python 3.

```sh
python3 textile/export.py ../T01-Thermal-Vest.html
```

The checked-in panel.js embeds the WebAssembly model and two downloadable flat insert kits. See [the model notes](engine/README.md) to rebuild the geometry with FormaRust and compare the browser and native solvers. The Three.js garment in vest.js and layered fabric in layers.js illustrate the patterns. They are separate from the STEP geometry and do not simulate drape or local hot spots.
