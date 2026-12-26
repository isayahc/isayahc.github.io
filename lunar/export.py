"""Pack a local copy of the homepage and both 3D viewers into one portable HTML file."""

import argparse
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://isayahc.github.io/"
MIME = {".woff": "font/woff", ".webp": "image/webp", ".png": "image/png"}


def source(path: str) -> str:
    """Read a checked-in text asset with platform-independent newlines."""
    return (ROOT / path).read_text(encoding="utf-8")


def data_uri(path: str) -> str:
    """Encode a binary asset for use in an HTML attribute or a CSS url()."""
    asset = ROOT / path
    encoded = base64.b64encode(asset.read_bytes()).decode("ascii")
    return f"data:{MIME[asset.suffix]};base64,{encoded}"


def inline(page: str) -> str:
    """Inline styles and resources, moving deferred scripts below the markup."""
    scripts: list[str] = []

    def style(match: re.Match[str]) -> str:
        """Bundle the stylesheet and the display font referenced by viewer.css."""
        css = source(match[1])
        if match[1] == "lunar/viewer.css":
            font = "type/SpaceGrotesk-Bold.woff"
            css = css.replace(font, data_uri("lunar/" + font))
        return "<style>\n" + css + "</style>"

    def script(match: re.Match[str]) -> str:
        """Keep script order and share the already-loaded library with the gripper."""
        path = match[1]
        if page == "gripper.html" and path == "vendor/cell-three.js":
            code = "window.Cell3D = window.parent.Cell3D;"
        else:
            code = source(path)
        scripts.append("<script>\n" + code.replace("</script", r"<\/script") + "\n</script>")
        return ""

    html = source(page)
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', style, html)
    html = re.sub(r'<script defer src="([^"]+)"></script>', script, html)
    html = re.sub(
        r'(?:src|srcset)="([^"]+\.(?:webp|png))"',
        lambda match: match[0].replace(match[1], data_uri(match[1])),
        html,
    )
    return html.replace("</body>", "\n".join(scripts) + "\n</body>")


def export() -> str:
    """Produce the offline homepage. Existing studies and the tutorial keep their hosted URLs."""
    home = inline("index.html")
    home = re.sub(r'href="((?:projects|tutorials)/)', 'href="' + SITE + r'\1', home)
    arm = inline("gripper.html").replace(
        '<a class="return" href="index.html#projects">← Showcase</a>',
        """<button class="return" onclick="frameElement.closest('dialog').close()">← Showcase</button>""",
    )
    # Reuse the preview on the original tile instead of storing a second copy of it.
    arm = arm.replace(data_uri("images/robot.webp"), "@poster@")
    arm_text = json.dumps(arm, ensure_ascii=False).replace("<", r"\u003c")
    dialog = """
    <dialog id="offline-gripper" aria-label="MA gripper" style="padding:0;border:0;background:#080f15"></dialog>
    <script>
      const armLink = document.querySelector('a[href="gripper.html"]');
      const armDialog = document.querySelector('#offline-gripper');
      armLink.href = '#offline-gripper';
      armLink.onclick = event => {
        event.preventDefault();
        const frame = document.createElement('iframe');
        frame.title = 'MA gripper';
        frame.style.cssText = 'display:block;border:0;width:94vw;height:92vh';
        frame.srcdoc = @arm@.replace('@poster@', armLink.querySelector('img').src);
        armDialog.replaceChildren(frame);
        armDialog.showModal();
      };
      armDialog.onclose = () => armDialog.replaceChildren();
    </script>
    """.replace("@arm@", arm_text)
    notices = source("vendor/three-LICENSE.txt") + "\n" + source("lunar/type/OFL.txt")
    notices = '<script type="text/plain" id="third-party-notices">\n' + notices + "</script>"
    return home.replace("</body>", dialog + notices + "\n</body>")


def main() -> None:
    """Write a standalone preview without modifying the homepage source."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output.resolve()
    if output.suffix.lower() != ".html" or output in (ROOT / "index.html", ROOT / "gripper.html"):
        parser.error("Choose a new .html filename")
    output.write_text(export(), encoding="utf-8")
    print(f"{output.name} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
