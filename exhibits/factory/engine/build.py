"""Rebuild the production line module embedded in factory.js."""

from base64 import b64encode
import os
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
TARGET = Path(os.environ.get("CARGO_TARGET_DIR", HERE / "target")).resolve()
REVISION = "e86690be556897795a942e702d2e8e31220e3dee"


def main() -> None:
    """Check the planner revision, test the line and replace just its binary."""
    forma = HERE.parents[3] / "FormaRust"
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=forma, text=True)
    if revision.strip() != REVISION:
        raise ValueError(f"Expected FormaRust at {REVISION}")
    subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "Cargo.toml", "crates/forma-core"],
                   cwd=forma, check=True)
    for options in (["test"], ["build", "--target", "wasm32-unknown-unknown", "--release"]):
        subprocess.run(["cargo", *options, "--locked", "--lib"], cwd=HERE,
                       env={**os.environ, "CARGO_TARGET_DIR": str(TARGET)}, check=True)
    binary = TARGET / "wasm32-unknown-unknown/release/t01_line.wasm"
    encoded = b64encode(binary.read_bytes()).decode("ascii")
    script = HERE.parent / "factory.js"
    output, count = re.subn(r"const wasm = '[^']*';", f"const wasm = '{encoded}';",
                            script.read_text(encoding="utf-8"))
    if count != 1:
        raise ValueError("Expected exactly one embedded module")
    script.write_text(output, encoding="utf-8")


if __name__ == "__main__":
    main()
