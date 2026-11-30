"""Wikimedia Commons adapter using the documented MediaWiki Action API."""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, unquote, urlparse

from ..http_client import RetrievalFetchError, SafeArchiveHttpClient
from ..models import ProvenanceRecord, SearchArchiveRequest, SearchResultItem
from ..storage import utc_now_iso
from .base import ArchiveProvider, FetchedPagePayload, ProviderPolicy, build_rights_info, extract_year

logger = logging.getLogger("dragnet.retrieval.providers.wikimedia")


def _strip_html(raw: str) -> str:
    return re.sub(r"<[^>]+>", "", raw or "").strip()


class WikimediaCommonsProvider(ArchiveProvider):
    policy = ProviderPolicy(
        provider_id="wikimedia_commons",
        display_name="Wikimedia Commons",
        terms_summary=(
            "Public MediaWiki API (commons.wikimedia.org/w/api.php). Requires descriptive User-Agent, "
            "respects Wikimedia rate limits, and preserves extmetadata license/attribution requirements."
        ),
        default_rights_note="Wikimedia Commons file; follow license and attribution in extmetadata.",
    )

    API_ENDPOINT = "https://commons.wikimedia.org/w/api.php"

    def _normalize_file_title(self, item_id: str, source_url: Optional[str]) -> str:
        raw = (source_url or item_id).strip()
        if raw.startswith("http://") or raw.startswith("https://"):
            parsed = urlparse(raw)
            if "/wiki/" in parsed.path:
                raw = unquote(parsed.path.split("/wiki/", 1)[1])
            elif "/wikipedia/commons/" in parsed.path:
                # Handle direct upload.wikimedia.org/wikipedia/commons/<hash1>/<hash2>/<filename>
                # as well as /wikipedia/commons/thumb/<hash1>/<hash2>/<filename>/<size>px-<filename>
                parts = [p for p in parsed.path.split("/") if p]
                if "thumb" in parts:
                    t_idx = parts.index("thumb")
                    if len(parts) > t_idx + 3:
                        raw = unquote(parts[t_idx + 3])
                elif parts:
                    raw = unquote(parts[-1])
        if not raw.lower().startswith("file:"):
            raw = f"File:{raw}"
        return raw.replace("_", " ")

    async def search(
        self,
        http: SafeArchiveHttpClient,
        req: SearchArchiveRequest,
    ) -> Tuple[List[SearchResultItem], Optional[int]]:
        q_parts = [req.query.strip()]
        if req.publication and req.publication.strip():
            q_parts.append(req.publication.strip())
        if req.date_start and re.fullmatch(r"\d{4}", req.date_start.strip()):
            q_parts.append(req.date_start.strip())
        offset = (req.page - 1) * req.limit

        params: Dict[str, Any] = {
            "action": "query",
            "list": "search",
            "srsearch": " ".join(q_parts),
            "srnamespace": 6,  # File: namespace
            "srlimit": req.limit,
            "sroffset": offset,
            "format": "json",
        }
        data, _ = await http.get_json("wikimedia_commons", self.API_ENDPOINT, params=params)
        q_block = data.get("query", {}) if isinstance(data, dict) else {}
        total_hits = None
        if isinstance(q_block.get("searchinfo"), dict) and isinstance(q_block["searchinfo"].get("totalhits"), int):
            total_hits = q_block["searchinfo"]["totalhits"]

        items: List[SearchResultItem] = []
        for entry in q_block.get("search") or []:
            if not isinstance(entry, dict) or not entry.get("title"):
                continue
            title = str(entry["title"])
            snippet = _strip_html(str(entry.get("snippet") or ""))
            catalog_year = extract_year(title) or extract_year(snippet)
            file_url = f"https://commons.wikimedia.org/wiki/{quote(title.replace(' ', '_'))}"
            rights = build_rights_info(
                catalog_year=catalog_year,
                raw_statement=self.policy.default_rights_note,
            )
            items.append(
                SearchResultItem(
                    provider="wikimedia_commons",
                    item_id=title,
                    title=title,
                    publication="Wikimedia Commons",
                    catalog_date=str(catalog_year) if catalog_year else None,
                    catalog_year=catalog_year,
                    page_number=1,
                    original_source_url=file_url,
                    snippet=snippet[:400],
                    media_type="image",
                    rights=rights,
                    fetch_hint={
                        "provider": "wikimedia_commons",
                        "item_id": title,
                        "page_number": 1,
                    },
                )
            )
        return items, total_hits

    async def fetch_page(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> FetchedPagePayload:
        title = self._normalize_file_title(item_id, source_url)
        params: Dict[str, Any] = {
            "action": "query",
            "titles": title,
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": 2000,
            "format": "json",
        }
        data, _ = await http.get_json("wikimedia_commons", self.API_ENDPOINT, params=params)
        pages = (data.get("query", {}) or {}).get("pages", {}) if isinstance(data, dict) else {}
        page_obj = next(iter(pages.values()), None) if isinstance(pages, dict) else None
        if not isinstance(page_obj, dict) or "missing" in page_obj or not page_obj.get("imageinfo"):
            raise RetrievalFetchError(
                f"Wikimedia Commons file '{title}' was not found.",
                status_code=404,
                access_status="not_found",
            )

        info = page_obj["imageinfo"][0]
        extmeta = info.get("extmetadata") if isinstance(info.get("extmetadata"), dict) else {}
        license_short = _strip_html(str((extmeta.get("LicenseShortName") or {}).get("value") or ""))
        license_url = str((extmeta.get("LicenseUrl") or {}).get("value") or "").strip() or None
        date_val = _strip_html(str((extmeta.get("DateTimeOriginal") or {}).get("value") or ""))
        catalog_year = extract_year(date_val) or extract_year(title)

        mime = str(info.get("mime") or "").lower()
        is_pdf = mime == "application/pdf"
        # Use scaled thumburl for huge raster images, or direct url for PDFs/smaller images
        download_url = str(info.get("url") if is_pdf else (info.get("thumburl") or info.get("url") or "")).strip()
        if not download_url:
            raise RetrievalFetchError(f"No image URL returned by Wikimedia Commons for '{title}'.", access_status="not_found")

        resp = await http.get_bytes("wikimedia_commons", download_url)
        canonical_url = str(
            info.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{quote(title.replace(' ', '_'))}"
        )
        rights = build_rights_info(
            catalog_year=catalog_year,
            raw_statement=license_short or self.policy.default_rights_note,
            license_url=license_url,
        )
        provenance = ProvenanceRecord(
            provider="wikimedia_commons",
            item_id=title,
            page_number=page_number,
            original_source_url=canonical_url,
            asset_url=resp.final_url,
            title=title,
            publication="Wikimedia Commons",
            catalog_date=date_val or (str(catalog_year) if catalog_year else None),
            catalog_year=catalog_year,
            verified_publication_date=None,
            masthead_date_verified=False,
            retrieved_at=utc_now_iso(),
            content_sha256=resp.sha256,
            mime_type=resp.content_type,
            byte_size=len(resp.content),
            rights=rights,
        )
        return FetchedPagePayload(
            provenance=provenance,
            raw_bytes=resp.content,
            mime_type=resp.content_type,
            is_pdf=is_pdf,
        )

    async def fetch_ocr_text(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> Tuple[Optional[str], ProvenanceRecord]:
        title = self._normalize_file_title(item_id, source_url)
        canonical_url = f"https://commons.wikimedia.org/wiki/{quote(title.replace(' ', '_'))}"
        provenance = ProvenanceRecord(
            provider="wikimedia_commons",
            item_id=title,
            page_number=page_number,
            original_source_url=canonical_url,
            title=title,
            publication="Wikimedia Commons",
            verified_publication_date=None,
            masthead_date_verified=False,
            retrieved_at=utc_now_iso(),
            rights=build_rights_info(catalog_year=extract_year(title), raw_statement=self.policy.default_rights_note),
        )
        # Wikimedia Commons does not serve pre-extracted newspaper OCR; caller may use PDF text layer or local Tesseract.
        return None, provenance
