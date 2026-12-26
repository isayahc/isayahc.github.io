"""Build the vest's flat patterns, native tests and embedded browser engine."""

import base64
import io
import os
from pathlib import Path
import subprocess
import zipfile

HERE = Path(__file__).resolve().parent
CORE = HERE.parents[2] / "FormaRust"
REV = "e86690be556897795a942e702d2e8e31220e3dee"
TARGET = Path(os.getenv("CARGO_TARGET_DIR", str(HERE / "target"))).resolve()
DRAWINGS = TARGET / "vest"
WASM = TARGET / "wasm32-unknown-unknown/release/vest_lab.wasm"


def cargo(subcommand: str, *args: str) -> None:
    """Run a locked Cargo command in the vest crate."""
    subprocess.run(["cargo", subcommand, "--locked", *args], cwd=HERE, check=True,
                   env={**os.environ, "CARGO_TARGET_DIR": str(TARGET)})


def cad_zip() -> bytes:
    """Package both STEP assemblies, their editable transactions and dimensions."""
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        names = ["pads.json", "chest.tree.json", "back.tree.json", "chest.step", "back.step"]
        for name in names + ["README.md"]:
            data = ((HERE if name == "README.md" else DRAWINGS) / name).read_bytes()
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
    return output.getvalue()


def generate() -> None:
    """Embed the simulation and drawings without network or file dependencies."""
    source = (HERE / "wrapper.js").read_text(encoding="utf-8")
    for key, data in (("WASM", WASM.read_bytes()), ("CAD", cad_zip())):
        source = source.replace(f"@{key}@", base64.b64encode(data).decode("ascii"))
    (HERE.parent / "panel.js").write_text(source.replace("@REV@", REV), encoding="utf-8")


def main() -> None:
    """Check FormaRust provenance, regenerate, and compare both implementations."""
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=CORE, text=True).strip()
    if revision != REV:
        raise SystemExit(f"Expected FormaRust {REV}, found {revision}")
    subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "Cargo.toml", "crates/forma-core"],
                   cwd=CORE, check=True)
    cargo("run", "--bin", "pads", "--", str(DRAWINGS))
    cargo("test", "--lib")
    cargo("run", "--bin", "vest_reference", "--", str(DRAWINGS))
    cargo("build", "--target", "wasm32-unknown-unknown", "--release", "--lib")
    generate()
    subprocess.run(["node", "parity.cjs", str(DRAWINGS / "samples.json")], cwd=HERE, check=True)


if __name__ == "__main__":
    main()
