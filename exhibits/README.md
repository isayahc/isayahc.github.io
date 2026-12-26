# Homepage experiments

The homepage runs from index.html without a server. The individual sections share the site's type, navigation and spacing. Their controls and simulation state are independent. The flight game still owns its own canvas and stops rendering when it leaves the viewport.

## Data and reproducibility

- **Build.** The selectable parts use the same workbench tessellations as the drone in [lunar/ma07.js](../lunar/ma07.js). The CPU depth buffer in [bench/bench.js](bench/bench.js) stores the closest part at each pixel. It reads the inspection transforms from Rust and shows local mesh bounds in mm. The ZIP contains the matching STEP files and editable feature trees. See [MA-07](../lunar/README.md) for the rebuild steps and flight assumptions.
- **Verification.** Two [SCARA transfers](scara/README.md) recorded in OpenForma differ at release. The browser interpolates the recorded positions. A successful release transfers 25 g to the pad. A 5 mm gap leaves the part attached to the gripper.
- **Manufacturing.** [The planner](factory/engine/build.rs) reads the chest insert from the T–01 design and creates the operation order through FormaRust. [The line](factory/engine/src/lib.rs) advances in Rust/WASM, tracking in-process and finished panels individually. Stop the tester to fill both waiting positions, then restart to clear them. The number started equals work in progress plus the number finished. With the FormaRust checkout pinned in [the build script](factory/engine/build.py) beside this repository, run `python3 exhibits/factory/engine/build.py` from the portfolio root to test and rebuild. Cycle times and station geometry are illustrative.
- **Agents.** `python3 exhibits/arena/extract.py` regenerates a compact six-match sample from projects/runtime/corebreak-review.html. The original and corrected games retain their own recorded orders, results and timestamps. The map interpolates positions from half-second samples. These examples illustrate sensitivity to observation errors. The small number of trials does not support a general policy ranking.

## Single-file preview

From the portfolio root, run `python3 lunar/export.py ../Mapped-Assembly-Portfolio.html`. The preview includes all eight sections, the résumé PDF, MA gripper and T–01. Links to the other full projects, tutorial and repositories require a connection. The hosted version loads the six replay samples near the agents section. The portable build embeds them.

The full drone game and the detailed T–01 and gripper views use WebGL 2. The component inspector, recorded experiments, production line and project search work without WebGL.
