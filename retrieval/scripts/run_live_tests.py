"""Live integration test runner for the DRAgNEt Archival Retrieval Service.

Tests the 6 outstanding DRAgNEt archival leads plus openly accessible control
items across Library of Congress / Chronicling America, Internet Archive, and
Wikimedia Commons. Never bypasses paywalls, subscriptions, or access controls.
"""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List

SERVICE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SERVICE_ROOT))

from app.config import ProviderRateLimitConfig, Settings
from app.models import (
    ExtractScanRegionRequest,
    FetchArchivePageRequest,
    GetPageOcrRequest,
    RequestSourceAccessRequest,
    SearchArchiveRequest,
    SearchOcrVariantsRequest,
)
from app.service import ArchivalRetrievalService

LEADS: List[Dict[str, Any]] = [
    {
        "id": 1,
        "publication": "Chicago Record",
        "date": "1895-12-09",
        "date_text": "December 9, 1895",
        "page": None,
    },
    {
        "id": 2,
        "publication": "Logansport Chronicle",
        "date": "1888-08-25",
        "date_text": "August 25, 1888",
        "page": None,
    },
    {
        "id": 3,
        "publication": "New-York Daily Times",
        "date": "1852-07-28",
        "date_text": "July 28, 1852",
        "page": 2,
    },
    {
        "id": 4,
        "publication": "Pittsburg Dispatch",
        "date": "1889-08-12",
        "date_text": "August 12, 1889",
        "page": 6,
        "known_loc_resource": "https://www.loc.gov/resource/sn84024546/1889-08-12/ed-1/?sp=6",
    },
    {
        "id": 5,
        "publication": "Chicago Record",
        "date": "1899-07-26",
        "date_text": "July 26, 1899",
        "page": 4,
    },
    {
        "id": 6,
        "publication": "Philadelphia Evening Telegraph",
        "date": "1864-07-30",
        "date_text": "July 30, 1864",
        "page": 4,
    },
]


async def run_all() -> Dict[str, Any]:
    report: Dict[str, Any] = {
        "leads": [],
        "controls": {},
        "service_status": {},
    }
    with tempfile.TemporaryDirectory(prefix="dragnet_live_test_") as td:
        settings = Settings(
            api_key="live-test-ephemeral-token-00000000",
            cache_dir=Path(td) / "cache",
            request_timeout_seconds=25.0,
            processing_timeout_seconds=45.0,
            provider_rate_limits={
                "loc": ProviderRateLimitConfig(requests_per_second=0.4, burst=2, max_concurrency=1),
                "internet_archive": ProviderRateLimitConfig(requests_per_second=0.6, burst=2, max_concurrency=2),
                "wikimedia_commons": ProviderRateLimitConfig(requests_per_second=1.0, burst=2, max_concurrency=2),
            },
        )
        svc = ArchivalRetrievalService(settings)
        try:
            # --- 1. Test the 6 DRAgNEt research leads ---
            for lead in LEADS:
                t0 = time.monotonic()
                entry: Dict[str, Any] = {
                    "lead_id": lead["id"],
                    "publication": lead["publication"],
                    "date": lead["date"],
                    "page": lead["page"],
                    "search_summaries": [],
                    "top_hits": [],
                    "page_fetch": None,
                    "crop_test": None,
                    "source_access_request": None,
                }
                search_res = await svc.search_archive(
                    SearchArchiveRequest(
                        query=lead["publication"],
                        publication=lead["publication"],
                        date_start=lead["date"],
                        date_end=lead["date"],
                        limit=5,
                    )
                )
                entry["search_summaries"] = [s.model_dump() for s in search_res.provider_summaries]
                entry["top_hits"] = [
                    {
                        "provider": r.provider,
                        "item_id": r.item_id,
                        "title": r.title,
                        "catalog_date": r.catalog_date,
                        "url": r.original_source_url,
                        "rights_status": r.rights.rights_status,
                    }
                    for r in search_res.results[:5]
                ]

                # Attempt direct page fetch if we have a known LoC resource or exact date hit
                fetched = None
                if lead.get("known_loc_resource"):
                    try:
                        fetched = await svc.fetch_archive_page(
                            FetchArchivePageRequest(
                                provider="loc",
                                item_id=lead["known_loc_resource"],
                                page_number=lead["page"] or 1,
                                max_dimension=1400,
                            )
                        )
                    except Exception as exc:
                        entry["page_fetch"] = {"ok": False, "error": str(exc)}

                if fetched is not None:
                    entry["page_fetch"] = {
                        "ok": True,
                        "artifact_id": fetched.artifact_id,
                        "width": fetched.width,
                        "height": fetched.height,
                        "image_mime_type": fetched.image_mime_type,
                        "image_base64_len": len(fetched.image_base64 or ""),
                        "content_sha256": fetched.provenance.content_sha256,
                        "catalog_date": fetched.provenance.catalog_date,
                        "masthead_date_verified": fetched.provenance.masthead_date_verified,
                        "ocr_available": fetched.ocr_available,
                    }
                    crop = await svc.extract_scan_region(
                        ExtractScanRegionRequest(
                            artifact_id=fetched.artifact_id,
                            x=0.05,
                            y=0.0,
                            width=0.9,
                            height=0.14,
                            normalized=True,
                        )
                    )
                    entry["crop_test"] = {
                        "ok": True,
                        "crop_artifact_id": crop.crop_artifact_id,
                        "width": crop.width,
                        "height": crop.height,
                        "image_base64_len": len(crop.image_base64 or ""),
                    }
                elif not entry["top_hits"]:
                    # Record legitimately inaccessible / unindexed lead for human-assisted retrieval
                    sar = svc.request_source_access(
                        RequestSourceAccessRequest(
                            publication=lead["publication"],
                            date_text=lead["date_text"],
                            page_reference=f"page {lead['page']}" if lead["page"] else None,
                            provider_attempted="loc,internet_archive,wikimedia_commons",
                            access_barrier="not_digitized_in_open_archives",
                            reason=(
                                f"Exact issue ({lead['publication']}, {lead['date_text']}) not retrieved from open "
                                "Chronicling America, Internet Archive, or Wikimedia Commons APIs; likely requires "
                                "subscription newspaper database or institutional microfilm."
                            ),
                            requested_by="live_integration_test",
                        )
                    )
                    entry["source_access_request"] = sar.model_dump()

                entry["elapsed_seconds"] = round(time.monotonic() - t0, 2)
                report["leads"].append(entry)

            # --- 2. Openly Accessible Control: Internet Archive pre-1931 book ---
            try:
                ia_search = await svc.search_archive(
                    SearchArchiveRequest(
                        provider="internet_archive",
                        query="Webster American Dictionary",
                        date_start="1880",
                        date_end="1900",
                        media_type="texts",
                        limit=5,
                    )
                )
                open_ia = next(
                    (r for r in ia_search.results if r.rights.rights_status != "restricted"),
                    None,
                )
                ia_ctrl: Dict[str, Any] = {
                    "search_hits": len(ia_search.results),
                    "selected_item": open_ia.item_id if open_ia else None,
                }
                if open_ia:
                    ia_page = await svc.fetch_archive_page(
                        FetchArchivePageRequest(
                            provider="internet_archive",
                            item_id=open_ia.item_id,
                            page_number=5,
                            max_dimension=1400,
                        )
                    )
                    ia_ocr = await svc.get_page_ocr(
                        GetPageOcrRequest(
                            artifact_id=ia_page.artifact_id,
                            provider="internet_archive",
                            item_id=open_ia.item_id,
                            page_number=5,
                            max_chars=20000,
                        )
                    )
                    ia_var = await svc.search_ocr_variants(
                        SearchOcrVariantsRequest(
                            headword="dictionary",
                            ocr_id=ia_ocr.ocr_id,
                            max_matches=5,
                        )
                    )
                    ia_crop = await svc.extract_scan_region(
                        ExtractScanRegionRequest(
                            artifact_id=ia_page.artifact_id,
                            x=0.1,
                            y=0.05,
                            width=0.8,
                            height=0.2,
                            normalized=True,
                        )
                    )
                    ia_ctrl.update(
                        {
                            "ok": True,
                            "artifact_id": ia_page.artifact_id,
                            "width": ia_page.width,
                            "height": ia_page.height,
                            "extracted_from_pdf": ia_page.extracted_from_pdf,
                            "image_base64_len": len(ia_page.image_base64 or ""),
                            "content_sha256": ia_page.provenance.content_sha256,
                            "ocr_source": ia_ocr.ocr_source,
                            "ocr_char_count": ia_ocr.char_count,
                            "variant_matches_found": len(ia_var.matches),
                            "crop_ok": bool(ia_crop.image_base64),
                        }
                    )
                report["controls"]["internet_archive"] = ia_ctrl
            except Exception as exc:
                report["controls"]["internet_archive"] = {"ok": False, "error": str(exc)}

            # --- 3. Openly Accessible Control: Wikimedia Commons historical facsimile ---
            try:
                wm_search = await svc.search_archive(
                    SearchArchiveRequest(
                        provider="wikimedia_commons",
                        query="New York Times 1865",
                        limit=5,
                    )
                )
                wm_item = next(
                    (r for r in wm_search.results if r.item_id.lower().endswith((".jpg", ".jpeg", ".png"))),
                    wm_search.results[0] if wm_search.results else None,
                )
                wm_ctrl: Dict[str, Any] = {
                    "search_hits": len(wm_search.results),
                    "selected_item": wm_item.item_id if wm_item else None,
                }
                if wm_item:
                    wm_page = await svc.fetch_archive_page(
                        FetchArchivePageRequest(
                            provider="wikimedia_commons",
                            item_id=wm_item.item_id,
                            page_number=1,
                            max_dimension=1400,
                        )
                    )
                    wm_crop = await svc.extract_scan_region(
                        ExtractScanRegionRequest(
                            artifact_id=wm_page.artifact_id,
                            x=0.05,
                            y=0.02,
                            width=0.9,
                            height=0.18,
                            normalized=True,
                        )
                    )
                    wm_ctrl.update(
                        {
                            "ok": True,
                            "artifact_id": wm_page.artifact_id,
                            "width": wm_page.width,
                            "height": wm_page.height,
                            "image_base64_len": len(wm_page.image_base64 or ""),
                            "rights_status": wm_page.provenance.rights.rights_status,
                            "rights_statement": wm_page.provenance.rights.rights_statement,
                            "content_sha256": wm_page.provenance.content_sha256,
                            "crop_ok": bool(wm_crop.image_base64),
                        }
                    )
                report["controls"]["wikimedia_commons"] = wm_ctrl
            except Exception as exc:
                report["controls"]["wikimedia_commons"] = {"ok": False, "error": str(exc)}

            report["service_status"] = svc.get_retrieval_status().model_dump()
        finally:
            await svc.aclose()
    return report


if __name__ == "__main__":
    result = asyncio.run(run_all())
    print(json.dumps(result, indent=2))
