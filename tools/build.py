#!/usr/bin/env python3
"""Build gallery-data.js and the home-page static gallery from gallery.json.

gallery.json is the only source of truth for the portfolio list.
Do not hand-edit gallery-data.js or the generated fallback markup in index.html.
"""
from __future__ import annotations

import html
import json
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GALLERY_JSON = ROOT / "gallery.json"
GALLERY_JS = ROOT / "gallery-data.js"
INDEX_HTML = ROOT / "index.html"
WEB_DIR = ROOT / "assets" / "web"
THUMB_DIR = ROOT / "assets" / "thumb"
ORIG_DIR = ROOT / "assets"
SITE = "https://chrischiuphotography.com"

WEB_MAX = 1600
THUMB_WIDTH = 800
JPEG_QUALITY = 80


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


def maybe_rebuild_derivatives(filename: str) -> None:
    """If a full-resolution original is present, refresh web/thumb JPEGs."""
    original = ORIG_DIR / filename
    if not original.is_file():
        return
    try:
        from PIL import Image
    except ImportError:
        print(f"note: {original.name} found but Pillow is not installed; leaving existing web/thumb files")
        return

    WEB_DIR.mkdir(parents=True, exist_ok=True)
    THUMB_DIR.mkdir(parents=True, exist_ok=True)
    with Image.open(original) as im:
        im = im.convert("RGB")
        web = im.copy()
        web.thumbnail((WEB_MAX, WEB_MAX), Image.Resampling.LANCZOS)
        web.save(WEB_DIR / filename, "JPEG", quality=JPEG_QUALITY, optimize=True)
        thumb = im.copy()
        if thumb.width != THUMB_WIDTH:
            height = max(1, round(thumb.height * THUMB_WIDTH / thumb.width))
            thumb = thumb.resize((THUMB_WIDTH, height), Image.Resampling.LANCZOS)
        thumb.save(THUMB_DIR / filename, "JPEG", quality=JPEG_QUALITY, optimize=True)


def load_gallery() -> list[dict]:
    items = json.loads(GALLERY_JSON.read_text())
    if not isinstance(items, list) or not items:
        raise SystemExit("gallery.json must be a non-empty array")
    built = []
    for raw in items:
        filename = raw["file"]
        maybe_rebuild_derivatives(filename)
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
                "url": raw.get("url", ""),
                "w": w,
                "h": h,
                "tw": tw,
                "th": th,
            }
        )
    return built


def write_gallery_js(items: list[dict]) -> None:
    chunks = ["/* 由 tools/build.py 依 gallery.json 產生，請勿手改 */", "window.GALLERY = ["]
    for i, item in enumerate(items):
        block = json.dumps(item, ensure_ascii=False, indent=1)
        indented = "\n".join((" " + line if line else line) for line in block.splitlines())
        comma = "," if i < len(items) - 1 else ""
        chunks.append(indented + comma)
    chunks.append("];")
    GALLERY_JS.write_text("\n".join(chunks) + "\n")


def gallery_fallback_html(items: list[dict]) -> str:
    figures = []
    for i, item in enumerate(items):
        title = html.escape(item["title"], quote=True)
        loc = html.escape(item["loc"], quote=True)
        alt = html.escape(f"{item['title']}，{item['loc']}", quote=True)
        loading = "eager" if i < 3 else "lazy"
        href = html.escape(item["url"] or f"assets/web/{item['file']}", quote=True)
        figures.append(
            "    <figure class=\"work\">\n"
            f"      <a class=\"work__btn\" href=\"{href}\">\n"
            f"        <img src=\"assets/thumb/{html.escape(item['file'], quote=True)}\" "
            f"width=\"{item['tw']}\" height=\"{item['th']}\" alt=\"{alt}\" "
            f"loading=\"{loading}\" decoding=\"async\">\n"
            "      </a>\n"
            "      <figcaption class=\"work__cap\">"
            f"<span class=\"work__title\">{title}</span>"
            f"<span class=\"work__loc\">{loc}</span>"
            "</figcaption>\n"
            "    </figure>"
        )
    return "\n".join(figures)


def image_gallery_jsonld(items: list[dict]) -> str:
    payload = {
        "@context": "https://schema.org",
        "@type": "ImageGallery",
        "name": "Chris Chiu｜風景攝影作品集",
        "url": f"{SITE}/",
        "description": "Chris Chiu，台灣風景攝影師作品集。",
        "author": {"@type": "Person", "name": "Chris Chiu", "url": f"{SITE}/"},
        "image": [
            {
                "@type": "ImageObject",
                "contentUrl": f"{SITE}/assets/web/{item['file']}",
                "thumbnailUrl": f"{SITE}/assets/thumb/{item['file']}",
                "name": item["title"],
                "caption": f"{item['title']}，{item['loc']}",
                "width": item["w"],
                "height": item["h"],
            }
            for item in items
        ],
    }
    body = json.dumps(payload, ensure_ascii=False, indent=2)
    return f'<script type="application/ld+json" id="gallery-jsonld">\n{body}\n</script>'


def replace_marked(text: str, name: str, inner: str) -> str:
    pattern = re.compile(
        rf"(<!-- {re.escape(name)}:start -->)(.*?)(<!-- {re.escape(name)}:end -->)",
        re.S,
    )
    if not pattern.search(text):
        raise SystemExit(f"index.html is missing {name} markers")
    return pattern.sub(rf"\1\n{inner}\n    \3", text, count=1)


def update_index(items: list[dict]) -> None:
    text = INDEX_HTML.read_text()
    text = re.sub(
        r'(<span id="count">)\d+(</span>)',
        rf"\g<1>{len(items)}\2",
        text,
        count=1,
    )
    text = replace_marked(text, "gallery-fallback", gallery_fallback_html(items))
    jsonld = image_gallery_jsonld(items)
    pattern = re.compile(
        r'<script type="application/ld\+json" id="gallery-jsonld">.*?</script>',
        re.S,
    )
    if not pattern.search(text):
        raise SystemExit("index.html is missing gallery-jsonld script")
    text = pattern.sub(jsonld, text, count=1)
    INDEX_HTML.write_text(text)


def main() -> int:
    items = load_gallery()
    write_gallery_js(items)
    update_index(items)
    print(f"wrote {GALLERY_JS.name} and updated index.html ({len(items)} photographs)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
