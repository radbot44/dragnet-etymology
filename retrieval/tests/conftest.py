"""Pytest fixtures and synthetic test media helpers for the DRAgNEt Archival Retrieval Service."""

from __future__ import annotations

import io
from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw
import pytest

from app.config import ProviderRateLimitConfig, Settings


def make_test_png_bytes(width: int = 800, height: int = 600, label: str = "1889") -> bytes:
    img = Image.new("RGB", (width, height), color=(245, 240, 225))
    draw = ImageDraw.Draw(img)
    draw.rectangle([40, 40, width - 40, height - 40], outline=(30, 30, 30), width=4)
    draw.text((80, 100), f"HISTORICAL NEWSPAPER {label}", fill=(10, 10, 10))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_test_pdf_bytes(num_pages: int = 3) -> bytes:
    doc = pymupdf.open()
    for i in range(1, num_pages + 1):
        page = doc.new_page(width=400, height=550)
        page.insert_text(
            (50, 80),
            f"The Historic Gazette - Page {i}\n"
            f"A remarkable slie-nanigan and gimmick appeared in column {i}.\n"
            f"Catalog year 1889.",
            fontsize=12,
        )
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture
def test_settings(tmp_path: Path) -> Settings:
    cache_dir = tmp_path / "cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    return Settings(
        host="127.0.0.1",
        port=8788,
        api_key="test-retrieval-secret-token-123456",
        cache_dir=cache_dir,
        max_cache_bytes=2 * 1024 * 1024,
        max_download_bytes=5 * 1024 * 1024,
        max_inline_image_bytes=1_500_000,
        request_timeout_seconds=10.0,
        processing_timeout_seconds=15.0,
        provider_rate_limits={
            "loc": ProviderRateLimitConfig(requests_per_second=100.0, burst=10, max_concurrency=4),
            "internet_archive": ProviderRateLimitConfig(requests_per_second=100.0, burst=10, max_concurrency=4),
            "wikimedia_commons": ProviderRateLimitConfig(requests_per_second=100.0, burst=10, max_concurrency=4),
        },
    )
