"""Compose slip evidence from source pixels, before permanent IDs and review."""
from __future__ import annotations

import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

SIZE = (2400, 1650)
INK = "#172434"
PAPER = "#f6f4ef"
ACCENT = "#ad2419"
# All rectangles use Pillow's half-open pixel coordinates.
MASTHEAD = (32, 110, 2368, 395)
CONTEXT = (32, 460, 1075, 1618)
DETAIL = (1110, 460, 2368, 1618)


def contains(outer, inner):
    x, y, right, bottom = inner
    return outer[0] <= x < right <= outer[2] and outer[1] <= y < bottom <= outer[3]


def checked(rect, size, name):
    if (not isinstance(rect, list) or len(rect) != 4 or
            any(type(v) is not int for v in rect) or not contains((0, 0, *size), rect)):
        raise ValueError(f"{name}: expected [left, top, right, bottom] inside {size}")
    return tuple(rect)


def padded(rect, margin, size):
    x, y, r, b = rect
    return max(0, x-margin), max(0, y-margin), min(size[0], r+margin), min(size[1], b+margin)


def crops(spec, size):
    column = checked(spec["column"], size, "column")
    quote = checked(spec["quote"], size, "quote")
    target = checked(spec["target"], size, "target")
    if not contains(column, quote) or not contains(quote, target):
        raise ValueError("The column must contain the entire quote, and the quote the target")
    width = column[2] - column[0]
    # Width always follows the type column. Only vertical context follows the quotation.
    margin = max(4, round(width * .025))
    detail = (column[0], quote[1], column[2], quote[3])
    return (padded(column, margin, size), padded(detail, margin, size), target)


def panel(canvas, page, crop, slot, target=None):
    left, top, right, bottom = slot
    w, h = right-left, bottom-top
    # Contain and center. No subsequent fill-crop or independent axis stretching.
    region = page.crop(crop)
    fitted = ImageOps.contain(region, (w-24, h-24), method=Image.Resampling.LANCZOS)
    x = left + (w-fitted.width)//2
    y = top + (h-fitted.height)//2
    canvas.paste(fitted, (x, y))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((left, top, right-1, bottom-1), outline="#a79d8e", width=2)
    if target:
        box = tuple(round((target[i]-crop[i%2]) * fitted.size[i%2] / region.size[i%2])
                    + (x, y)[i%2] for i in range(4))
        if slot == DETAIL and box[3] - box[1] < 24:
            raise ValueError("Target too small at proof size. Check the source or choose a shorter exact quote.")
        # Draw entirely outside the supplied glyph bounds, even at the page edge.
        stroke = 5 if slot == DETAIL else 3
        draw.rectangle(padded(box, stroke+3, canvas.size), outline=ACCENT, width=stroke)


def label(draw, at, text, size, color=INK):
    for px in range(size, 17, -1):
        font = ImageFont.load_default(size=px)
        if draw.textlength(text, font=font) <= SIZE[0]-70:
            draw.text(at, text, font=font, fill=color)
            return
    raise ValueError("Plate heading is too long for the available width")


def render(page, header, spec, title, destination):
    context, detail, target = crops(spec, page.size)
    masthead = checked(spec["masthead"], header.size, "masthead")
    canvas = Image.new("RGB", SIZE, PAPER)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, SIZE[0], 64), fill=INK)
    label(draw, (32, 10), "DRAgNEt   /   "+title, 36, "#ffffff")
    label(draw, (32, 74), "01   Publication and issue date", 26)
    label(draw, (32, 414), "02   Column context", 28)
    label(draw, (1110, 414), "03   Quoted lines", 28)
    panel(canvas, header, masthead, MASTHEAD)
    panel(canvas, page, context, CONTEXT, target)
    panel(canvas, page, detail, DETAIL, target)
    canvas.save(destination, "WEBP", quality=94, method=5)
    if destination.stat().st_size > 5_000_000:
        raise ValueError("Plate exceeds the upload limit")


def source(root, name):
    file = (root / name).resolve()
    if not file.is_relative_to(root) or not file.is_file():
        raise ValueError("Source must be a local file within the specification directory")
    with Image.open(file) as opened:
        return ImageOps.exif_transpose(opened).convert("RGB")


def render_batch(entries, spec_file: Path, directory: Path):
    specs = json.loads(spec_file.read_text(encoding="utf-8"))
    root = spec_file.resolve().parent
    needed = [c for entry in entries for c in entry["citations"]
              if c["record_type"] == "attestation" and c["publication_year"] <= 1930]
    if not isinstance(specs, dict) or set(specs) != {c["id"] for c in needed}:
        raise ValueError("Plate specifications must match the draft attestation IDs exactly")
    for c in needed:
        cid = c["id"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+", cid):
            raise ValueError("Invalid draft ID")
        spec = specs[cid]
        try:
            page = source(root, spec["page"])
            header = source(root, spec["header_page"]) if "header_page" in spec else page
            title = "   /   ".join((c["headword"], c["source_publication"], c["date_display"], c["page_and_column"]))
            render(page, header, spec, title, directory / (cid+".webp"))
        except (KeyError, TypeError, ValueError, OSError) as err:
            raise ValueError(f"{cid}: cannot render plate: {err}") from err
