"""Optionally check the flat-pattern solids with FreeCAD's Open CASCADE reader."""

import json
import math
import sys
from pathlib import Path

import FreeCAD  # Must precede the Part import.
import Part


def check(folder: Path) -> None:
    """Read both kits, require valid geometry and recover the source dimensions."""
    for spec in json.loads((folder / "pads.json").read_text(encoding="utf-8")):
        path = folder / (spec["pad"] + ".step")
        shape = Part.read(str(path))
        assert shape.isValid() and len(shape.Solids) == 2, path
        foil, base = sorted(shape.Solids, key=lambda item: item.Volume)
        area = base.Volume / spec["substrate_mm"]
        length = foil.Volume / math.prod(spec["trace_section_mm"])
        assert math.isclose(area, spec["area_mm2"], rel_tol=1e-7)
        assert math.isclose(length, spec["length_mm"], rel_tol=1e-7)
        print(f"{path.name} verified two solids, {area:.1f} mm², {length:.3f} mm")


if __name__ == "__main__":
    check(Path(sys.argv[1]).resolve())
