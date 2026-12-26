"""Extract six compact tactical replays from the portfolio's COREBREAK archive.

Run this script after replacing projects/runtime/corebreak-review.html. No internet,
third-party Python packages, model inference, or simulation engine are needed.
"""

from __future__ import annotations

import base64
import gzip
import json
import math
import re
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REVIEW = HERE.parents[1] / "projects/runtime/corebreak-review.html"
SOURCES = ((0, 12), (6, 13), (11, 10))
STRIDE = 15  # 30 Hz recordings condensed to two position samples per second.


def read(source: str, name: str) -> dict[str, Any]:
    """Decode one embedded JSON object or gzip-compressed replay track."""
    match = re.search(r'<script [^>]*?id="' + name + r'"[^>]*?>(.+?)</script>', source, re.S)
    if match is None:
        raise ValueError(f"Missing script {name}")
    data = match.group(1)
    return json.loads(gzip.decompress(base64.b64decode(data)) if name.startswith("t") else data)


def tracks(rows: list[list[Any]]) -> list[list[Any]]:
    """Encode individual unit lifetimes, sampling horizontal position and aim."""
    paths: list[list[Any]] = []
    ids: dict[int, int] = {}
    for frame in range(0, len(rows), STRIDE):
        for uid, kind, side, x, z, _yaw, aim, *_ in rows[frame][0]:
            if uid not in ids or paths[ids[uid]][1] != frame:
                ids[uid] = len(paths)
                paths.append([frame, frame, kind, side, bytearray()])
            segment = paths[ids[uid]]
            segment[1] = frame + STRIDE
            segment[4].extend((128 + round(x / 20), 128 + round(z / 10),
                               round(aim * 256 / (200 * math.pi)) % 256))
    for segment in paths:
        segment[4] = base64.b64encode(segment[4]).decode("ascii")
    return paths


def shots(rows: list[list[Any]]) -> str:
    """Encode the location, heading and team of each sampled projectile."""
    out = bytearray()
    for row in rows[::STRIDE]:
        out.append(len(row[1]))
        for x, z, vx, vz, team, _ in row[1]:
            angle = round(math.atan2(vz, vx) * 128 / (2 * math.pi)) % 128
            out.extend((128 + round(x / 25), 128 + round(z / 15), team * 128 + angle))
    return base64.b64encode(out).decode("ascii")


def extract(source: str, match: dict[str, Any], orders: list[Any], index: int) -> dict[str, Any]:
    """Preserve exact timing of core damage, relay control, and strikes."""
    recording = read(source, f"t{index}")
    rows = recording["rows"]
    hp = [round(x, 1) for x in match["hp"]]
    assert [round(x, 1) for x in rows[-1][8::3]] == hp
    assert len(rows) == match["frames"]
    assert len(orders) == math.ceil(len(rows) / 360)
    assert all(sum(event[1:] == ["strike", t] for event in recording["tags"]) ==
               match["strikes"][t] for t in (0, 1))
    states = []
    for frame, row in enumerate(rows):
        state = [round(row[8], 1), round(row[11], 1), row[4]]
        if not states or states[-1][1:] != state:
            states.append([frame, *state])
    return {
        "id": match["i"] + 1,
        "teams": [match["blue"], match["red"]],
        "winner": match["winner"],
        "end": len(rows) - 1,
        "seed": match["seed"],
        "hp": hp,
        "strikes": match["strikes"],
        "states": states,
        "hits": [[f, team] for f, kind, team in recording["tags"] if kind == "strike"],
        "orders": [[re.sub(r" \d+$", "", entry["order"]["text"]) for entry in pair]
                   for pair in orders],
        "paths": tracks(rows),
        "shots": shots(rows),
    }


def main() -> None:
    """Validate the selected case studies against the source decision logs."""
    source = REVIEW.read_text(encoding="utf-8")
    scores = read(source, "data")["matches"]
    logs = read(source, "info")["logs"]
    assert len(scores) == 14 and len(logs) == 14
    assert sum(any(agent["bad"] for pair in game for agent in pair) for game in logs[:12]) == 6
    for (first, second), turn, side, threats in zip(
            SOURCES[:2], (1, 3), (0, 1), ("2", "6000000000001")):
        original, rerun = logs[first][turn][side], logs[second][turn][side]
        assert original["observation"] == rerun["observation"]
        assert original["state"].split()[4] == threats
        assert not rerun["bad"] and original["bad"]
        assert scores[first]["winner"] != scores[second]["winner"]
    assert all(not agent["bad"] for index in SOURCES[2]
               for pair in logs[index] for agent in pair)
    games = [[extract(source, scores[i], logs[i], i) for i in case] for case in SOURCES]
    assert all(a["seed"] == b["seed"] for a, b in games)
    text = json.dumps(games, ensure_ascii=True, separators=(",", ":"))
    (HERE / "records.js").write_text(
        "// Generated from COREBREAK replay review by extract.py.\n"
        + "window.CorebreakRecords=" + text + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
