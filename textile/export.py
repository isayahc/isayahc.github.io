"""Export the heated vest study as one self-contained HTML file."""

import argparse
import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "projects/thermal-vest.html"
SITE = "https://isayahc.github.io/"
SCRIPTS = (
    "../vendor/cell-three.js",
    "../textile/panel.js",
    "../textile/vest.js",
    "../textile/layers.js",
    "../textile/studio.js",
    "../project.js",
)
DEFERRED = re.compile(r'<script\s+defer\s+src="([^"]+)"\s*>\s*</script>')


def read(path: Path) -> str:
    """Read a required UTF-8 input and reject empty generated assets."""
    text = path.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError(f"Empty input {path}")
    return text


def data_uri(path: Path, mime: str) -> str:
    """Encode a local binary asset as an inline URL."""
    content = path.read_bytes()
    if not content:
        raise ValueError(f"Empty input {path}")
    return f"data:{mime};base64," + base64.b64encode(content).decode("ascii")


def replace_one(text: str, marker: str, replacement: str) -> str:
    """Fail the build if an expected insertion point changed or was duplicated."""
    if text.count(marker) != 1:
        raise ValueError(f"Expected exactly one {marker!r}")
    return text.replace(marker, replacement, 1)


def export() -> str:
    """Bundle the local dependencies and preserve navigation to hosted studies."""
    html = read(PAGE)
    if tuple(DEFERRED.findall(html)) != SCRIPTS:
        raise ValueError("Expected one deferred script per dependency in load order")
    html = DEFERRED.sub("", html)
    html = html.replace('href="../index.html#projects"', f'href="{SITE}#projects"')
    html = html.replace('href="smart-textile.html"', f'href="{SITE}projects/smart-textile.html"')

    css = read(ROOT / "textile/vest.css")
    font = "../lunar/type/SpaceGrotesk-Bold.woff"
    css = replace_one(css, font, data_uri(ROOT / "textile" / font, "font/woff"))
    html = replace_one(html, '<link rel="stylesheet" href="../textile/vest.css">',
                       f"<style>\n{css}\n</style>")
    nav = read(ROOT / "project.css").replace("lunar/type/SpaceGrotesk-Bold.woff",
                                             data_uri(ROOT / "textile" / font, "font/woff"))
    html = replace_one(html, '<link rel="stylesheet" href="../project.css">',
                       f"<style>\n{nav}\n</style>")
    poster = "../images/thermal-vest.webp"
    image = data_uri(PAGE.parent / poster, "image/webp")
    html = replace_one(html, f'src="{poster}"', f'src="{image}"')

    # Inline scripts run immediately. Put them after the markup to retain the
    # original deferred execution order without needing a server or fetch().
    scripts: list[str] = []
    for src in SCRIPTS:
        code = re.sub(r"</script", r"<\\/script", read(PAGE.parent / src), flags=re.I)
        scripts.append(f"<script>\n{code}\n</script>")
    licenses = read(ROOT / "vendor/three-LICENSE.txt") + "\n" + read(ROOT / "lunar/type/OFL.txt")
    scripts.append(f'<script type="text/plain" id="third-party-notices">\n{licenses}\n</script>')
    return replace_one(html, "</body>", "\n".join(scripts) + "\n</body>")


def main() -> None:
    """Write a validated standalone build without overwriting portfolio pages."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output.resolve()
    if output.suffix.lower() != ".html":
        parser.error("Choose an .html output file")
    if output.exists() and output.is_relative_to(ROOT):
        parser.error("Choose a new filename or an output outside the portfolio")
    try:
        page = export()
        output.write_text(page, encoding="utf-8")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(f"{output.name} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
