"""Pack the eight-section homepage, gripper and vest into a portable HTML file."""

import argparse
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://isayahc.github.io/"
MIME = {".woff": "font/woff", ".webp": "image/webp", ".png": "image/png",
        ".pdf": "application/pdf"}


def source(path: str) -> str:
    """Read a checked-in text asset with platform-independent newlines."""
    return (ROOT / path).read_text(encoding="utf-8")


def data_uri(path: str) -> str:
    """Encode an asset for use in an HTML attribute or a CSS URL."""
    asset = ROOT / path
    encoded = base64.b64encode(asset.read_bytes()).decode("ascii")
    return f"data:{MIME[asset.suffix]};base64,{encoded}"


def inline(page: str) -> str:
    """Bundle local assets, reusing the parent's Three.js library in child views."""
    scripts: list[str] = []

    def resolve(url: str) -> str:
        """Normalize a path against the HTML file containing its reference."""
        return (ROOT / page).parent.joinpath(url).resolve().relative_to(ROOT).as_posix()

    def style(match: re.Match[str]) -> str:
        """Bundle each stylesheet and its relative display font."""
        path = resolve(match[1].split("?")[0])
        css = source(path)
        if path in ("lunar/viewer.css", "textile/vest.css"):
            font = "type/SpaceGrotesk-Bold.woff"
            target = font if path.startswith("lunar/") else "../lunar/" + font
            css = css.replace(target, data_uri("lunar/" + font))
        if path == "project.css":
            css = css.replace("lunar/type/SpaceGrotesk-Bold.woff", data_uri("lunar/type/SpaceGrotesk-Bold.woff"))
        return "<style>\n" + css + "</style>"

    def script(match: re.Match[str]) -> str:
        """Keep the deferred order and include lazy-loaded match records offline."""
        path = resolve(match[1].split("?")[0])
        if page != "index.html" and path == "vendor/cell-three.js":
            code = "window.Cell3D = window.parent.Cell3D;"
        else:
            code = source(path)
        if path == "lunar/drone.js":
            code = "window.offlineFlight = () => {\n" + source("lunar/flight-js.js") + "\nreturn FlightCore; };\n" + code
        if path == "exhibits/arena/arena.js":
            code = source("exhibits/arena/records.js") + "\n" + code
        scripts.append("<script>\n" + code.replace("</script", r"<\/script") + "\n</script>")
        return ""

    html = source(page)
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', style, html)
    html = re.sub(r'<script defer src="([^"]+)"></script>', script, html)
    html = re.sub(
        r'(?:src|srcset)="([^"]+\.(?:webp|png))"',
        lambda match: match[0].replace(match[1], data_uri(resolve(match[1]))),
        html,
    )
    return html.replace("</body>", "\n".join(scripts) + "\n</body>")


def export() -> str:
    """Keep the interactive homepage offline. Other studies retain hosted URLs."""
    home = inline("index.html")
    resume = "Isayah-Culbertson-Resume.pdf"
    home = home.replace(f'href="{resume}" download', f'href="{data_uri(resume)}" download="{resume}"')
    previews: dict[str, list[str]] = {}
    for key, path, title, poster in (
        ("arm", "gripper.html", "MA gripper", "images/robot.webp"),
        ("vest", "projects/thermal-vest.html", "T–01 thermal vest", "images/thermal-vest.webp"),
    ):
        home = home.replace(f'href="{path}?from=manufacturing"', f'href="{path}"')
        child = inline(path)
        child = re.sub(r'href="(?:\.\./)?index.html#projects"',
                       """href="#" onclick="frameElement.closest('dialog').close();return false" """, child)
        child = child.replace('href="smart-textile.html"',
                              f'href="{SITE}projects/smart-textile.html" target="_top"')
        child = child.replace(data_uri(poster), "@poster@")
        home = home.replace(f'href="{path}"', f'href="#preview" data-preview="{key}"')
        previews[key] = [title, child]

    home = re.sub(r'href="((?:projects|tutorials)/)', 'href="' + SITE + r'\1', home)
    encoded = json.dumps(previews, ensure_ascii=False).replace("<", r"\u003c")
    dialog = """
    <dialog id="preview" style="padding:0;border:0;background:#080f15;width:96vw;max-width:96vw">
      <form method="dialog" style="text-align:right;padding:5px 14px">
        <button style="color:white;font-weight:600;padding:6px 0">Close preview ×</button>
      </form>
    </dialog>
    <script>
    (() => {
      const pages = @pages@;
      const dialog = document.getElementById('preview');
      for (const link of document.querySelectorAll('[data-preview]')) {
        link.onclick = event => {
          event.preventDefault();
          const key = link.dataset.preview;
          const [title, child] = pages[key];
          const frame = document.createElement('iframe');
          frame.title = title;
          frame.style.cssText = 'display:block;border:0;width:100%;height:calc(92svh - 52px)';
          frame.allowFullscreen = true;
          const poster = document.querySelector('a[data-preview="'+key+'"] img');
          frame.srcdoc = child.replace('@poster@',poster.src);
          dialog.setAttribute('aria-label',title);
          dialog.appendChild(frame);
          dialog.showModal();
        };
      }
      dialog.onclose=()=>dialog.querySelector('iframe')?.remove();
    })();
    </script>
    """.replace("@pages@", encoded)
    notices = source("vendor/three-LICENSE.txt") + "\n" + source("lunar/type/OFL.txt")
    notices = '<script type="text/plain" id="third-party-notices">\n' + notices + "</script>"
    return home.replace("</body>", dialog + notices + "\n</body>")


def main() -> None:
    """Write a standalone preview without modifying the homepage source."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output.resolve()
    if output.suffix.lower() != ".html" or (output.exists() and output.is_relative_to(ROOT)):
        parser.error("Choose a new .html filename outside the portfolio sources")
    output.write_text(export(), encoding="utf-8")
    print(f"{output.name} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
