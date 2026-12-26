"""Export the portfolio simulation as a single offline HTML file on stdout."""

from base64 import b64encode
from pathlib import Path
import re
import sys

RUNTIME = Path(__file__).resolve().parents[1] / "projects" / "runtime"


def inline_script(match: re.Match[str]) -> str:
    """Embed a local runtime script with data URLs for map and WASM fetches."""
    source = (RUNTIME / match[1]).read_text(encoding="utf-8")
    if match[1] == "santa/workshop.js":
        for name in ("earth.png", "formarust.wasm", "mujoco.wasm"):
            path = "santa/" + name
            mime = "image/png" if name.endswith(".png") else "application/wasm"
            payload = b64encode((RUNTIME / path).read_bytes()).decode("ascii")
            source = source.replace(f"'{path}'", f"'data:{mime};base64,{payload}'")
    return f"<script>{source}</script>"


def export() -> str:
    """Assemble the simulator without requiring a server or GPU."""
    html = (RUNTIME / "north-pole.html").read_text(encoding="utf-8")
    return re.sub(r'<script src="(santa/[^"]+)"></script>', inline_script, html)


if __name__ == "__main__":
    sys.stdout.buffer.write(export().encode("utf-8"))
