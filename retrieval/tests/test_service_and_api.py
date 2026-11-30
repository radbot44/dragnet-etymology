"""Tests for SQLite FTS5, bounded disk cache LRU eviction, OCR variant search, PDF extraction, and API."""

from __future__ import annotations

import json
import httpx
import pytest
from fastapi.testclient import TestClient

from app.image_ops import crop_image_region, normalize_raster_image, render_bounded_pdf_page
from app.main import create_app
from app.models import ProvenanceRecord
from app.ocr_engine import build_variant_set, compile_dirty_ocr_regex, search_ocr_text_for_variants
from app.providers.wikimedia import WikimediaCommonsProvider
from app.service import ArchivalRetrievalService
from app.storage import RetrievalStorage, utc_now_iso
from tests.conftest import make_test_pdf_bytes, make_test_png_bytes


def test_bounded_pdf_page_extraction_and_crop():
    pdf = make_test_pdf_bytes(num_pages=4)
    rendered = render_bounded_pdf_page(pdf, page_number=2, dpi=150, max_dimension=1000, image_format="webp")
    assert rendered.total_pages == 4
    assert rendered.mime_type == "image/webp"
    assert rendered.width <= 1000 and rendered.height <= 1000
    assert rendered.extracted_pdf_text and "Page 2" in rendered.extracted_pdf_text

    crop_bytes, mime, cw, ch, box, src_w, src_h, res_source = crop_image_region(
        rendered.image_bytes,
        x=0.1,
        y=0.1,
        width=0.5,
        height=0.3,
        normalized=True,
        upscale=1.5,
        enhance_contrast=True,
        image_format="png",
    )
    assert mime == "image/png"
    assert len(crop_bytes) > 100
    assert cw > 0 and ch > 0
    assert box["right"] > box["left"] and box["bottom"] > box["top"]
    assert res_source == "artificially_upscaled"
    assert src_w == rendered.width and src_h == rendered.height


def test_ocr_variant_matching_catches_dirty_ocr_and_never_promotes():
    variants = build_variant_set("shenanigan")
    dirty_rx = compile_dirty_ocr_regex("shenanigan")
    doc = {
        "ocr_id": "ocr123",
        "artifact_id": "a" * 24,
        "provider": "loc",
        "item_id": "sn83045462/1889-08-12/ed-1",
        "page_number": 6,
        "original_source_url": "https://www.loc.gov/resource/sn83045462/1889-08-12/ed-1/?sp=6",
        "catalog_date": "1889-08-12",
        "text_content": "The local politicians were full of slie-\n nanigan and rascality at the caucus.",
    }
    hits = search_ocr_text_for_variants(
        doc=doc,
        headword="shenanigan",
        variants=variants,
        dirty_regex=dirty_rx,
        fuzzy_threshold=82,
    )
    assert len(hits) >= 1
    assert hits[0].verification_status == "unverified_ocr_hit"
    assert hits[0].match_method in ("dirty_ocr_regex", "variant_list", "rapidfuzz")


def test_cache_lru_eviction_respects_max_bytes(tmp_path):
    storage = RetrievalStorage(
        db_path=tmp_path / "test.sqlite3",
        artifacts_dir=tmp_path / "artifacts",
        max_cache_bytes=1_048_576,  # 1 MiB minimum
    )
    try:
        prov = ProvenanceRecord(
            provider="loc",
            item_id="item1",
            page_number=1,
            original_source_url="https://www.loc.gov/item/item1",
            retrieved_at=utc_now_iso(),
        )
        # Insert three 450 KiB blobs -> total 1.35 MiB > 1 MiB -> oldest must be evicted
        a1 = storage.put_artifact(
            cache_key="k1", kind="page_image", provider="loc", item_id="i1", page_number=1,
            mime_type="image/webp", data=b"1" * 450_000, provenance=prov,
        )
        storage.put_artifact(
            cache_key="k2", kind="page_image", provider="loc", item_id="i2", page_number=1,
            mime_type="image/webp", data=b"2" * 450_000, provenance=prov,
        )
        storage.put_artifact(
            cache_key="k3", kind="page_image", provider="loc", item_id="i3", page_number=1,
            mime_type="image/webp", data=b"3" * 450_000, provenance=prov,
        )
        assert storage.get_cache_bytes_used() <= 1_048_576
        assert storage.get_artifact(a1["artifact_id"]) is None
    finally:
        storage.close()


def test_end_to_end_fastapi_with_mocked_providers(test_settings):
    png = make_test_png_bytes(600, 400, "1889-08-12")
    pdf = make_test_pdf_bytes(num_pages=2)

    def mock_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "www.loc.gov/collections/chronicling-america/" in url:
            return httpx.Response(200, json={
                "pagination": {"of": 1},
                "results": [{
                    "id": "https://www.loc.gov/resource/sn84024546/1889-08-12/ed-1/?sp=6",
                    "title": "The Pittsburg dispatch., August 12, 1889, Page 6",
                    "date": "1889-08-12",
                    "partof_title": ["The Pittsburg dispatch."],
                }],
            })
        if "www.loc.gov/resource/sn84024546/1889-08-12/ed-1/" in url:
            return httpx.Response(200, json={
                "item": {"title": "The Pittsburg dispatch.", "date": "1889-08-12"},
                "page": [
                    {"mimetype": "image/jpeg", "url": "https://tile.loc.gov/image-services/iiif/test/full/pct:50/0/default.jpg"},
                    {"mimetype": "text/plain", "url": "https://tile.loc.gov/storage-services/ocr/test.txt"},
                ],
            })
        if "tile.loc.gov/image-services/" in url:
            return httpx.Response(200, content=png, headers={"Content-Type": "image/png"})
        if "tile.loc.gov/storage-services/ocr/" in url:
            return httpx.Response(200, content=b"PITTSBURG DISPATCH 1889: a curious gimmick and slie-nanigan.", headers={"Content-Type": "text/plain"})
        if "archive.org/metadata/restricted_book" in url:
            return httpx.Response(200, json={"metadata": {"title": "Borrow Only Book", "access-restricted-item": "true"}, "files": []})
        if "archive.org/metadata/open_pdf_book" in url:
            return httpx.Response(200, json={
                "metadata": {"title": "Open 1888 Almanac", "date": "1888"},
                "files": [{"name": "almanac.pdf"}],
            })
        if "iiif.archive.org/iiif/open_pdf_book" in url:
            return httpx.Response(404)
        if "archive.org/download/open_pdf_book/almanac.pdf" in url:
            return httpx.Response(200, content=pdf, headers={"Content-Type": "application/pdf"})
        return httpx.Response(404)

    svc = ArchivalRetrievalService(
        test_settings,
        transport=httpx.MockTransport(mock_handler),
        resolve_dns=False,
    )
    app = create_app(test_settings, service=svc)
    auth = {"X-Retrieval-Token": test_settings.api_key}

    with TestClient(app) as client:
        # 1. Health endpoint works without auth
        h = client.get("/health")
        assert h.status_code == 200 and h.json()["ok"] is True

        # 2. Protected endpoints reject missing/bad auth
        assert client.get("/v1/status").status_code == 401
        assert client.get("/v1/status", headers={"X-Retrieval-Token": "wrong"}).status_code == 401

        # 3. Search LoC
        s = client.post("/v1/search", headers=auth, json={"provider": "loc", "query": "gimmick", "date_start": "1889-08-12", "date_end": "1889-08-12"})
        assert s.status_code == 200
        sdata = s.json()
        assert len(sdata["results"]) == 1
        assert sdata["results"][0]["catalog_year"] == 1889

        # 4. Fetch page -> caches artifact + indexes OCR + never sets masthead_date_verified=True
        f = client.post("/v1/pages/fetch", headers=auth, json={
            "provider": "loc",
            "item_id": "https://www.loc.gov/resource/sn84024546/1889-08-12/ed-1/?sp=6",
            "page_number": 6,
        })
        assert f.status_code == 200
        fdata = f.json()
        assert fdata["cached"] is False
        assert fdata["provenance"]["masthead_date_verified"] is False
        assert fdata["provenance"]["verified_publication_date"] is None
        assert fdata["provenance"]["verification_status"] == "unverified_retrieval"
        assert fdata["image_base64"] is not None
        aid = fdata["artifact_id"]

        # 5. Fetch same page again -> cache hit
        f2 = client.post("/v1/pages/fetch", headers=auth, json={
            "provider": "loc",
            "item_id": "https://www.loc.gov/resource/sn84024546/1889-08-12/ed-1/?sp=6",
            "page_number": 6,
        })
        assert f2.status_code == 200 and f2.json()["cached"] is True

        # 6. Raw artifact stream works
        raw_img = client.get(f"/v1/artifacts/{aid}", headers=auth)
        assert raw_img.status_code == 200
        assert raw_img.headers["content-type"] == "image/webp"

        # 7. Extract crop region
        crop = client.post("/v1/scans/extract-region", headers=auth, json={
            "artifact_id": aid, "x": 0.05, "y": 0.05, "width": 0.4, "height": 0.25, "normalized": True,
        })
        assert crop.status_code == 200 and crop.json()["image_base64"] is not None

        # 8. Search OCR variants finds dirty OCR hit
        v = client.post("/v1/ocr/search-variants", headers=auth, json={"headword": "shenanigan", "artifact_id": aid})
        assert v.status_code == 200
        assert len(v.json()["matches"]) >= 1
        assert v.json()["matches"][0]["verification_status"] == "unverified_ocr_hit"

        # 9. Bounded PDF single-page extraction via Internet Archive
        p = client.post("/v1/pages/fetch", headers=auth, json={"provider": "internet_archive", "item_id": "open_pdf_book", "page_number": 2})
        assert p.status_code == 200
        pdata = p.json()
        assert pdata["extracted_from_pdf"] is True
        assert pdata["total_pages"] == 2
        assert "Page 2" in (pdata["ocr_text_preview"] or "")

        # 10. Restricted lending book is refused cleanly (no bypass)
        r = client.post("/v1/pages/fetch", headers=auth, json={"provider": "internet_archive", "item_id": "restricted_book", "page_number": 1})
        assert r.status_code == 403
        assert r.json()["access_status"] == "access_restricted"

        # 11. Record human-assisted source access request
        sar = client.post("/v1/source-access-requests", headers=auth, json={
            "publication": "Chicago Record",
            "date_text": "1895-12-09",
            "access_barrier": "subscription_or_paywall",
            "reason": "Issue not in open Chronicling America or Internet Archive holdings.",
        })
        assert sar.status_code == 200
        assert sar.json()["status"] == "recorded_for_human_retrieval"

        # 12. Status reflects cached artifacts, OCR docs, and pending access requests
        st = client.get("/v1/status", headers=auth)
        assert st.status_code == 200
        stj = st.json()
        assert stj["cached_artifacts_count"] >= 3
        assert stj["indexed_ocr_documents"] >= 2
        assert stj["pending_source_access_requests"] == 1
        assert (test_settings.cache_dir / "retrieval.log").is_file()


def test_empty_ocr_not_cached_and_native_resolution_preserved(test_settings, monkeypatch):
    """Empty/failed Tesseract OCR must never be cached/indexed, must return diagnostics, and must retry cleanly."""
    from app import ocr_engine, service as service_mod
    from app.models import ExtractScanRegionRequest, FetchArchivePageRequest, GetPageOcrRequest

    hi_res_png = make_test_png_bytes(3000, 3600, "1889-HIGHRES")

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "archive.org/metadata/hi_res_paper" in url:
            return httpx.Response(200, json={"metadata": {"title": "Dense Paper", "date": "1889"}, "files": []})
        if "iiif.archive.org/iiif/hi_res_paper$0/full/max/0/default.jpg" in url:
            return httpx.Response(200, content=hi_res_png, headers={"Content-Type": "image/png"})
        return httpx.Response(404)

    svc = ArchivalRetrievalService(
        test_settings,
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )
    try:
        import asyncio

        async def _run():
            # 1. Fetch at preview max_dimension=1000 -> native 3000x3600 master must be preserved!
            f = await svc.fetch_archive_page(
                FetchArchivePageRequest(
                    provider="internet_archive",
                    item_id="hi_res_paper",
                    page_number=1,
                    max_dimension=1000,
                    include_image_base64=False,
                )
            )
            assert f.width <= 1000 and f.height <= 1000
            assert f.native_width == 3000 and f.native_height == 3600
            assert f.native_resolution_preserved is True

            # 2. Normalized crop must pull from native 3000x3600 master and report resolution_source='native_crop'
            crop = await svc.extract_scan_region(
                ExtractScanRegionRequest(
                    artifact_id=f.artifact_id, x=0.1, y=0.1, width=0.2, height=0.2, normalized=True, upscale=1.0
                )
            )
            assert crop.resolution_source == "native_crop"
            assert crop.source_width == 3000 and crop.source_height == 3600
            assert crop.width == 600 and crop.height == 720

            # 3. Simulate failed/empty Tesseract on attempt 1 -> must NOT be cached or indexed
            call_count = {"n": 0}

            def fake_tess(img_bytes, **kwargs):
                call_count["n"] += 1
                if call_count["n"] == 1:
                    return ocr_engine.TesseractOcrResult(
                        text="",
                        invoked=True,
                        exit_code=0,
                        failure_reason="Tesseract exited 0 but returned 0 characters.",
                    )
                return ocr_engine.TesseractOcrResult(
                    text="old razmataz found on retry",
                    invoked=True,
                    exit_code=0,
                    psm_used=4,
                    ocr_mode_used="multi_column",
                    columns_segmented=5,
                )

            monkeypatch.setattr(service_mod, "run_local_tesseract_ocr", fake_tess)

            o1 = await svc.get_page_ocr(
                GetPageOcrRequest(artifact_id=f.artifact_id, prefer_existing_ocr=False, run_local_ocr_fallback=True)
            )
            assert o1.ocr_source == "unavailable"
            assert o1.ocr_id is None
            assert o1.indexed_in_fts is False
            assert o1.diagnostics is not None and o1.diagnostics.failure_reason
            assert svc.storage.get_ocr_for_artifact(f.artifact_id) is None

            # 4. Retry succeeds without needing force_retry because empty OCR was never cached!
            o2 = await svc.get_page_ocr(
                GetPageOcrRequest(artifact_id=f.artifact_id, prefer_existing_ocr=False, run_local_ocr_fallback=True)
            )
            assert o2.ocr_source == "local_tesseract"
            assert o2.indexed_in_fts is True
            assert "razmataz" in o2.text
            assert o2.diagnostics is not None and o2.diagnostics.used_native_resolution is True

        asyncio.run(_run())
    finally:
        import asyncio
        asyncio.run(svc.aclose())


def test_wikimedia_upload_url_normalization():
    wm = WikimediaCommonsProvider()
    assert (
        wm._normalize_file_title(
            "https://upload.wikimedia.org/wikipedia/commons/9/9d/The_American_slang_dictionary_%28IA_americanslangdic00maitiala%29.pdf",
            None,
        )
        == "File:The American slang dictionary (IA americanslangdic00maitiala).pdf"
    )
    assert (
        wm._normalize_file_title(
            "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Example_1889.jpg/800px-Example_1889.jpg",
            None,
        )
        == "File:Example 1889.jpg"
    )
