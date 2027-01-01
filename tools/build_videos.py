#!/usr/bin/env python3
"""Build videos-data.js and the home-page static film list from videos.json.

videos.json is the only source of truth for the films list.
Do not hand-edit videos-data.js or the generated fallback markup in index.html.
"""
from __future__ import annotations

import html
import json
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VIDEOS_JSON = ROOT / "videos.json"
VIDEOS_JS = ROOT / "videos-data.js"
INDEX_HTML = ROOT / "index.html"
WEB_DIR = ROOT / "assets" / "web"
THUMB_DIR = ROOT / "assets" / "thumb"


def jpeg_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[:2] != b"\xff\xd8":
        raise ValueError(f"{path} is not a JPEG")
    i = 2
    while i < len(data) - 8:
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            height, width = struct.unpack(">HH", data[i + 5 : i + 9])
            return width, height
        if marker in (0xD8, 0xD9) or marker == 0x01 or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        length = struct.unpack(">H", data[i + 2 : i + 4])[0]
        i += 2 + length
    raise ValueError(f"could not read JPEG size from {path}")


def load_videos() -> list[dict]:
    items = json.loads(VIDEOS_JSON.read_text())
    if not isinstance(items, list) or not items:
        raise SystemExit("videos.json must be a non-empty array")
    built = []
    for raw in items:
        filename = raw["file"]
        web = WEB_DIR / filename
        thumb = THUMB_DIR / filename
        if not web.is_file() or not thumb.is_file():
            raise SystemExit(f"missing web/thumb image for {filename}")
        w, h = jpeg_size(web)
        tw, th = jpeg_size(thumb)
        built.append(
            {
                "file": filename,
                "title": raw["title"],
                "loc": raw["loc"],
                "code": raw["code"],
                "w": w,
                "h": h,
                "tw": tw,
                "th": th,
            }
        )
    return built


def write_videos_js(items: list[dict]) -> None:
    chunks = ["/* 由 tools/build_videos.py 依 videos.json 產生，請勿手改 */", "window.VIDEOS = ["]
    for i, item in enumerate(items):
        block = json.dumps(item, ensure_ascii=False, indent=1)
        indented = "\n".join((" " + line if line else line) for line in block.splitlines())
        comma = "," if i < len(items) - 1 else ""
        chunks.append(indented + comma)
    chunks.append("];")
    VIDEOS_JS.write_text("\n".join(chunks) + "\n")


def videos_fallback_html(items: list[dict]) -> str:
    figures = []
    for item in items:
        title = html.escape(item["title"], quote=True)
        loc = html.escape(item["loc"], quote=True)
        code = html.escape(item["code"], quote=True)
        filename = html.escape(item["file"], quote=True)
        figures.append(
            "    <figure class=\"reel\">\n"
            f"      <a class=\"reel__btn\" href=\"https://www.instagram.com/reel/{code}/\">\n"
            f"        <img src=\"assets/thumb/{filename}\" width=\"{item['tw']}\" height=\"{item['th']}\" "
            f"alt=\"{title}，{loc}\" loading=\"lazy\" decoding=\"async\">\n"
            "        <span class=\"reel__play\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M8 5.5v13l11-6.5z\"/></svg></span>\n"
            "      </a>\n"
            "      <figcaption class=\"work__cap\">"
            f"<span class=\"work__title\">{title}</span>"
            f"<span class=\"work__loc\">{loc}</span>"
            "</figcaption>\n"
            "    </figure>"
        )
    return "\n".join(figures)


def update_index(items: list[dict]) -> None:
    text = INDEX_HTML.read_text()
    text = re.sub(
        r'(<span id="vcount">)\d+(</span>)',
        rf"\g<1>{len(items)}\2",
        text,
        count=1,
    )
    pattern = re.compile(
        r"(<!-- videos-fallback:start -->)(.*?)(<!-- videos-fallback:end -->)",
        re.S,
    )
    if not pattern.search(text):
        raise SystemExit("index.html is missing videos-fallback markers")
    inner = videos_fallback_html(items)
    text = pattern.sub(rf"\1\n{inner}\n    \3", text, count=1)
    INDEX_HTML.write_text(text)


def main() -> int:
    items = load_videos()
    write_videos_js(items)
    update_index(items)
    print(f"wrote {VIDEOS_JS.name} and updated index.html ({len(items)} films)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
