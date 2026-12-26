"""Read each generated design through FreeCAD's Open CASCADE kernel."""

import hashlib
import json
import math
import sys
from pathlib import Path

import FreeCAD  # Initialize the application before Part.
import Part


def check(folder: Path) -> None:
    """Require one valid solid per file and compare its volume with FormaRust."""
    inventory = json.loads((folder / "parts.json").read_text(encoding="utf-8"))
    for item in inventory:
        path = folder / (item["name"] + ".step")
        assert hashlib.sha256(path.read_bytes()).hexdigest() == item["sha256"], path
        shape = Part.read(str(path))
        assert len(shape.Solids) == 1 and shape.isValid(), path
        assert math.isclose(shape.Volume, item["mm3"], rel_tol=1e-6), (path, shape.Volume, item["mm3"])
    total = sum(item["count"] for item in inventory)
    print(f"Verified {len(inventory)} valid STEP solids covering {total} instances")


if __name__ == "__main__":
    check(Path(sys.argv[1]).resolve())
