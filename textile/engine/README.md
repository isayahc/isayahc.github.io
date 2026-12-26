# Three-zone heated vest

This is a virtual experiment with illustrative coefficients. The quantities describe heater panels. They do not establish wearer temperatures, product safety, material durability or a validated electronics design.

## Flat patterns

FormaRust workbench at revision `e86690be556897795a942e702d2e8e31220e3dee` generates two STEP kits and editable workbench transactions. Each kit contains a 1.4 mm flat substrate and a single 2.4 × 0.12 mm continuous trace. Use the chest pattern twice and the back pattern once. Dimensions are in mm. The archive models heater inserts only. It omits the outer garment, wiring, terminations, controller, pack, folds and seams.

Each 160 mm tall panel has eight horizontal passes on an 18 mm pitch. The seven bends have a 9 mm centerline radius. Both terminals sit at the right of the pattern. The two half sketches are joined by an exact Boolean union at mid-height. The compiler divides the analytic substrate volume by thickness for area, and the trace volume by cross section for conductor length. These results drive the Rust simulation.

| Blank | Width | Active area | Trace length | Assumed linear resistance |
| --- | ---: | ---: | ---: | ---: |
| Chest | 120 mm | 192 cm² | 853.920 mm | 9.20 Ω/m |
| Back | 200 mm | 320 cm² | 1493.920 mm | 3.52 Ω/m |

## Model

Each panel is a single thermal node with heat capacity 920 J/(m²·K). Heat exchange coefficients are 4.8 W/(m²·K) to ambient air and 5.8 W/(m²·K) to a fixed 30 °C inner layer. Each zone reports an average temperature. Local hot spots, transport between panels and dynamic fabric mechanics are outside the model.

For panel temperature T, ambient A and target S in °C, the per-area balance is

    loss(x) = 4.8 (x - A) + 5.8 (x - 30)
    flux = clamp(loss(S) + 42 (S - T), 0, V² / (R × area))
    920 dT/dt = flux - loss(T)

An ideal regulated 7.4 V supply from a 37 Wh pack drives three parallel branches. R is length times assumed linear resistance. The duty fraction is requested flux divided by maximum flux. An open trace, a disabled heater or a depleted pack forces zero electrical power. The panels then cool or warm passively toward equilibrium. Exact piecewise exponential updates integrate delivered energy and locate depletion within the step.

The warm start sets the chest panels to 32 °C and the back panel to 33 °C with a fresh pack. At −5 °C ambient and a 36 °C target, the steady modeled demand is 16.30 W. At −15 °C with a target of 42 °C, the back panel reaches its power limit before attaining the set point.

## Rebuild

From `textile/engine` in the [portfolio](https://github.com/isayahc/isayahc.github.io/tree/feature/kinetic-home/textile/engine), place the pinned [FormaRust checkout](https://github.com/Mapped-Assembly/FormaRust/tree/e86690be556897795a942e702d2e8e31220e3dee) alongside the portfolio repository. Use Rust with the wasm32-unknown-unknown target, Python 3 and Node.js.

```sh
python3 build.py
```

This rebuilds the STEP archive, regenerates `src/pads.rs`, runs the native thermal tests and checks an independent WebAssembly instance against 666 native samples. The generated `../panel.js` includes the binary and archive. For an additional geometry check with FreeCAD installed, run `PYTHONPATH=/usr/lib/freecad/lib /usr/bin/python3 verify_step.py target/vest`. Replace the target directory if CARGO_TARGET_DIR is set.
