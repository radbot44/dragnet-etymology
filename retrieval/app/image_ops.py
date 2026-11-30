"""Bounded PDF single-page extraction (PyMuPDF) and scan crop/encoding (Pillow)."""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Dict, Optional, Tuple

import pymupdf
from PIL import Image, ImageOps

# Guard against decompression bombs (~80 megapixels max)
Image.MAX_IMAGE_PIXELS = 80_000_000


class ImageProcessingError(ValueError):
    """Raised when image/PDF decoding or crop coordinates are invalid."""


@dataclass
class RenderedPageImage:
    image_bytes: bytes
    mime_type: str
    width: int
    height: int
    total_pages: Optional[int] = None
    extracted_pdf_text: Optional[str] = None


def _encode_pil_image(img: Image.Image, image_format: str, quality: int = 84) -> Tuple[bytes, str]:
    buf = io.BytesIO()
    fmt = image_format.lower()
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    if fmt == "png":
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "image/png"
    img.save(buf, format="WEBP", quality=quality, method=4)
    return buf.getvalue(), "image/webp"


def _resize_bounded(img: Image.Image, max_dimension: int) -> Image.Image:
    w, h = img.size
    longest = max(w, h)
    if longest <= max_dimension:
        return img
    scale = max_dimension / float(longest)
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    return img.resize((new_w, new_h), Image.Resampling.LANCZOS)


def render_bounded_pdf_page(
    pdf_bytes: bytes,
    *,
    page_number: int = 1,
    dpi: int = 180,
    max_dimension: int = 1800,
    image_format: str = "webp",
) -> RenderedPageImage:
    """Extract and render exactly one page from a PDF without decoding the entire document."""
    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise ImageProcessingError(f"Failed to open PDF stream: {exc}") from exc

    try:
        total_pages = doc.page_count
        if total_pages == 0:
            raise ImageProcessingError("PDF contains zero pages.")
        if page_number < 1 or page_number > total_pages:
            raise ImageProcessingError(
                f"Requested page {page_number} is out of range for PDF with {total_pages} page(s)."
            )
        page = doc.load_page(page_number - 1)
        extracted_text = page.get_text("text") or ""

        # Clamp zoom so huge broadsheet PDFs never explode memory
        rect = page.rect
        base_zoom = max(1.0, min(dpi / 72.0, 4.0))
        est_max_dim = max(rect.width, rect.height) * base_zoom
        if est_max_dim > max_dimension * 1.5:
            base_zoom = (max_dimension * 1.5) / max(rect.width, rect.height, 1.0)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(base_zoom, base_zoom), alpha=False)
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        img = _resize_bounded(img, max_dimension)
        encoded, mime = _encode_pil_image(img, image_format)
        return RenderedPageImage(
            image_bytes=encoded,
            mime_type=mime,
            width=img.width,
            height=img.height,
            total_pages=total_pages,
            extracted_pdf_text=extracted_text.strip() or None,
        )
    finally:
        doc.close()


def normalize_raster_image(
    raw_bytes: bytes,
    *,
    max_dimension: int = 1800,
    image_format: str = "webp",
) -> RenderedPageImage:
    """Decode a raster image safely (bounded pixels), resize if needed, and encode WebP/PNG."""
    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            opened.load()
            img = ImageOps.exif_transpose(opened)
            img = _resize_bounded(img, max_dimension)
            encoded, mime = _encode_pil_image(img, image_format)
            return RenderedPageImage(
                image_bytes=encoded,
                mime_type=mime,
                width=img.width,
                height=img.height,
                total_pages=1,
            )
    except Exception as exc:
        raise ImageProcessingError(f"Failed to decode raster image: {exc}") from exc


def crop_image_region(
    image_bytes: bytes,
    *,
    x: float,
    y: float,
    width: float,
    height: float,
    normalized: bool = True,
    upscale: float = 1.0,
    enhance_contrast: bool = False,
    image_format: str = "webp",
) -> Tuple[bytes, str, int, int, Dict[str, int]]:
    """Extract a readable crop region from a cached page image."""
    try:
        with Image.open(io.BytesIO(image_bytes)) as opened:
            opened.load()
            img_w, img_h = opened.size
            if normalized:
                if x > 1.0 or y > 1.0:
                    raise ImageProcessingError("Normalized x and y must be <= 1.0.")
                left = int(round(x * img_w))
                top = int(round(y * img_h))
                right = int(round((x + width) * img_w))
                bottom = int(round((y + height) * img_h))
            else:
                left = int(round(x))
                top = int(round(y))
                right = int(round(x + width))
                bottom = int(round(y + height))

            left = max(0, min(left, img_w - 1))
            top = max(0, min(top, img_h - 1))
            right = max(left + 1, min(right, img_w))
            bottom = max(top + 1, min(bottom, img_h))

            cropped = opened.crop((left, top, right, bottom))
            if upscale > 1.0:
                new_w = min(3200, int(round(cropped.width * upscale)))
                new_h = min(3200, int(round(cropped.height * upscale)))
                cropped = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)
            if enhance_contrast:
                cropped = ImageOps.autocontrast(cropped.convert("L"))
            encoded, mime = _encode_pil_image(cropped, image_format, quality=90)
            box = {"left": left, "top": top, "right": right, "bottom": bottom}
            return encoded, mime, cropped.width, cropped.height, box
    except ImageProcessingError:
        raise
    except Exception as exc:
        raise ImageProcessingError(f"Failed to crop scan region: {exc}") from exc
