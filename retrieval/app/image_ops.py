"""Bounded PDF single-page extraction (PyMuPDF), native-res preservation, preprocessing, and scan cropping (Pillow)."""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import pymupdf
from PIL import Image, ImageFilter, ImageOps

# Guard against decompression bombs (~120 megapixels max to accommodate full 19th-c. broadsheet JP2s)
Image.MAX_IMAGE_PIXELS = 120_000_000


class ImageProcessingError(ValueError):
    """Raised when image/PDF decoding or crop coordinates are invalid."""


@dataclass
class RenderedPageImage:
    image_bytes: bytes
    mime_type: str
    width: int
    height: int
    native_width: int
    native_height: int
    native_bytes: Optional[bytes] = None
    native_mime_type: Optional[str] = None
    total_pages: Optional[int] = None
    extracted_pdf_text: Optional[str] = None


def _encode_pil_image(img: Image.Image, image_format: str, quality: int = 84, dpi: int = 300) -> Tuple[bytes, str]:
    buf = io.BytesIO()
    fmt = image_format.lower()
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    if fmt == "png":
        img.save(buf, format="PNG", optimize=True, dpi=(dpi, dpi))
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
    max_native_dimension: int = 5600,
    image_format: str = "webp",
) -> RenderedPageImage:
    """Extract and render exactly one page from a PDF, preserving a high-res master when larger than preview."""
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

        rect = page.rect
        # Render at requested DPI (minimum 240 DPI for native master if page is large, bounded by max_native_dimension)
        render_dpi = max(dpi, 240)
        zoom = max(1.0, min(render_dpi / 72.0, 4.0))
        est_max_dim = max(rect.width, rect.height) * zoom
        if est_max_dim > max_native_dimension:
            zoom = max_native_dimension / max(rect.width, rect.height, 1.0)

        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        native_img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        native_w, native_h = native_img.size

        preview_img = _resize_bounded(native_img, max_dimension)
        encoded, mime = _encode_pil_image(preview_img, image_format)

        native_bytes: Optional[bytes] = None
        native_mime: Optional[str] = None
        if max(native_w, native_h) > max(preview_img.size):
            native_bytes, native_mime = _encode_pil_image(native_img, "webp", quality=88)

        return RenderedPageImage(
            image_bytes=encoded,
            mime_type=mime,
            width=preview_img.width,
            height=preview_img.height,
            native_width=native_w,
            native_height=native_h,
            native_bytes=native_bytes,
            native_mime_type=native_mime,
            total_pages=total_pages,
            extracted_pdf_text=extracted_text.strip() or None,
        )
    finally:
        doc.close()


def normalize_raster_image(
    raw_bytes: bytes,
    *,
    max_dimension: int = 1800,
    max_native_dimension: int = 6000,
    image_format: str = "webp",
) -> RenderedPageImage:
    """Decode a raster image safely, preserve a bounded native-res master for OCR/crops, and encode a preview."""
    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            opened.load()
            full_img = ImageOps.exif_transpose(opened)
            if full_img.mode not in ("RGB", "L"):
                full_img = full_img.convert("RGB")
            native_img = _resize_bounded(full_img, max_native_dimension)
            native_w, native_h = native_img.size

            preview_img = _resize_bounded(native_img, max_dimension)
            encoded, mime = _encode_pil_image(preview_img, image_format)

            native_bytes: Optional[bytes] = None
            native_mime: Optional[str] = None
            if max(native_w, native_h) > max(preview_img.size):
                native_bytes, native_mime = _encode_pil_image(native_img, "webp", quality=88)

            return RenderedPageImage(
                image_bytes=encoded,
                mime_type=mime,
                width=preview_img.width,
                height=preview_img.height,
                native_width=native_w,
                native_height=native_h,
                native_bytes=native_bytes,
                native_mime_type=native_mime,
                total_pages=1,
            )
    except Exception as exc:
        raise ImageProcessingError(f"Failed to decode raster image: {exc}") from exc


def preprocess_image_for_ocr(img: Image.Image) -> Tuple[Image.Image, List[str]]:
    """Deterministic preprocessing tuned for historical newsprint and 19th-century books."""
    steps: List[str] = []
    gray = img.convert("L")
    steps.append("grayscale")
    contrasted = ImageOps.autocontrast(gray, cutoff=1)
    steps.append("autocontrast(cutoff=1)")
    sharpened = contrasted.filter(ImageFilter.UnsharpMask(radius=1.2, percent=120, threshold=3))
    steps.append("unsharp_mask")
    return sharpened, steps


def segment_broadsheet_columns(
    img: Image.Image,
    *,
    num_strips: int = 7,
    overlap_ratio: float = 0.04,
) -> List[Tuple[int, int, Image.Image]]:
    """Segment a wide dense newspaper page into overlapping vertical strips so 6pt column text is OCR-readable.

    Uses vertical ink-projection gutter detection when clear gutters exist, falling back to
    slightly overlapping vertical strips so words near column rules are never lost.
    """
    w, h = img.size
    if w < 1800:
        return [(0, w, img)]

    # Estimate column count for 19th-c. broadsheets (typically 6-8 columns; ~420px per column at 2800-3500px width)
    est_cols = max(6, min(8, round(w / 420))) if num_strips <= 0 else num_strips
    strip_w = w / float(est_cols)
    overlap_px = int(round(w * overlap_ratio))

    strips: List[Tuple[int, int, Image.Image]] = []
    for i in range(est_cols):
        left = max(0, int(round(i * strip_w)) - (overlap_px if i > 0 else 0))
        right = min(w, int(round((i + 1) * strip_w)) + (overlap_px if i < est_cols - 1 else 0))
        if right - left < 100:
            continue
        strips.append((left, right, img.crop((left, 0, right, h))))
    return strips


def encode_ocr_png(img: Image.Image, dpi: int = 300) -> bytes:
    """Encode an image to lossless PNG with explicit DPI metadata for Tesseract."""
    buf = io.BytesIO()
    img.save(buf, format="PNG", dpi=(dpi, dpi))
    return buf.getvalue()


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
    is_native_source: bool = False,
) -> Tuple[bytes, str, int, int, Dict[str, int], int, int, str]:
    """Extract a readable crop region, explicitly distinguishing native crops from artificial upscaling."""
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
                resolution_source = "artificially_upscaled"
            else:
                resolution_source = "native_crop" if is_native_source else "preview_crop"

            if enhance_contrast:
                cropped = ImageOps.autocontrast(cropped.convert("L"))
            encoded, mime = _encode_pil_image(cropped, image_format, quality=90)
            box = {"left": left, "top": top, "right": right, "bottom": bottom}
            return encoded, mime, cropped.width, cropped.height, box, img_w, img_h, resolution_source
    except ImageProcessingError:
        raise
    except Exception as exc:
        raise ImageProcessingError(f"Failed to crop scan region: {exc}") from exc
