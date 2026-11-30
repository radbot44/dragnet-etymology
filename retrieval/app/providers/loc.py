"""Library of Congress / Chronicling America adapter using documented loc.gov JSON APIs."""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from ..http_client import RetrievalFetchError, SafeArchiveHttpClient
from ..models import ProvenanceRecord, SearchArchiveRequest, SearchResultItem
from ..storage import utc_now_iso
from .base import ArchiveProvider, FetchedPagePayload, ProviderPolicy, build_rights_info, extract_year

logger = logging.getLogger("dragnet.retrieval.providers.loc")


class LocChroniclingAmericaProvider(ArchiveProvider):
    policy = ProviderPolicy(
        provider_id="loc",
        display_name="Library of Congress / Chronicling America",
        terms_summary=(
            "Public loc.gov JSON & IIIF APIs (no key required). Respect LoC rate limits "
            "(documented burst/crawl guidance <= ~20 req/min). Historic Chronicling America "
            "newspapers are generally U.S. public domain, but physical dates and rights statements must be verified."
        ),
        default_rights_note="Library of Congress Chronicling America; verify physical masthead date and item rights.",
    )

    SEARCH_ENDPOINT = "https://www.loc.gov/collections/chronicling-america/"

    def _normalize_date(self, raw: Optional[str], *, end: bool = False) -> Optional[str]:
        if not raw:
            return None
        clean = raw.strip()
        if re.fullmatch(r"\d{4}", clean):
            return f"{clean}-12-31" if end else f"{clean}-01-01"
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", clean):
            return clean
        return None

    async def search(
        self,
        http: SafeArchiveHttpClient,
        req: SearchArchiveRequest,
    ) -> Tuple[List[SearchResultItem], Optional[int]]:
        params: Dict[str, Any] = {
            "fo": "json",
            "dl": "page",
            "c": req.limit,
            "sp": req.page,
        }
        q_parts = [req.query.strip()]
        if req.publication and req.publication.strip():
            # Include publication title in query terms for Chronicling America page search
            if req.publication.strip().lower() not in req.query.lower():
                q_parts.append(f'"{req.publication.strip()}"')
        params["q"] = " ".join(q_parts)

        start_d = self._normalize_date(req.date_start, end=False)
        end_d = self._normalize_date(req.date_end, end=True)
        if start_d:
            params["start_date"] = start_d
        if end_d:
            params["end_date"] = end_d

        data, _ = await http.get_json("loc", self.SEARCH_ENDPOINT, params=params)
        total_hits = None
        pagination = data.get("pagination") if isinstance(data, dict) else None
        if isinstance(pagination, dict) and isinstance(pagination.get("of"), int):
            total_hits = pagination["of"]

        items: List[SearchResultItem] = []
        for entry in (data.get("results") or []) if isinstance(data, dict) else []:
            if not isinstance(entry, dict):
                continue
            item_url = str(entry.get("id") or entry.get("url") or "").strip()
            if not item_url:
                continue
            catalog_date = str(entry.get("date") or "").strip() or None
            catalog_year = extract_year(catalog_date)
            partof_title = entry.get("partof_title")
            pub_title = ""
            if isinstance(partof_title, list) and partof_title:
                pub_title = str(partof_title[0])
            elif isinstance(partof_title, str):
                pub_title = partof_title

            title = str(entry.get("title") or pub_title or item_url)
            desc = entry.get("description")
            snippet = ""
            if isinstance(desc, list) and desc:
                snippet = str(desc[0])[:400]
            elif isinstance(desc, str):
                snippet = desc[:400]

            # Extract page sequence if present in URL (?sp=N)
            page_num = 1
            m_sp = re.search(r"[?&]sp=(\d+)", item_url)
            if m_sp:
                page_num = int(m_sp.group(1))

            rights = build_rights_info(
                catalog_year=catalog_year,
                raw_statement=str(entry.get("rights") or self.policy.default_rights_note),
            )
            items.append(
                SearchResultItem(
                    provider="loc",
                    item_id=item_url,
                    title=title,
                    publication=pub_title or title,
                    catalog_date=catalog_date,
                    catalog_year=catalog_year,
                    page_number=page_num,
                    original_source_url=item_url,
                    snippet=snippet,
                    media_type="newspaper",
                    rights=rights,
                    fetch_hint={
                        "provider": "loc",
                        "item_id": item_url,
                        "page_number": page_num,
                    },
                )
            )
        return items, total_hits

    def _resolve_resource_url(self, item_id: str, source_url: Optional[str]) -> str:
        candidate = (source_url or item_id).strip()
        if candidate.startswith("https://"):
            return candidate
        if candidate.startswith("http://www.loc.gov/") or candidate.startswith("http://chroniclingamerica.loc.gov/"):
            return "https://" + candidate[len("http://"):]
        # Accept resource/item slug like "sn83045462/1889-08-12/ed-1"
        cleaned = candidate.lstrip("/")
        if cleaned.startswith("resource/") or cleaned.startswith("item/"):
            return f"https://www.loc.gov/{cleaned}"
        return f"https://www.loc.gov/resource/{cleaned}"

    def _extract_page_assets_from_loc_json(
        self,
        data: Dict[str, Any],
        page_number: int,
    ) -> Tuple[Optional[str], Optional[str], Optional[str], Optional[int], Dict[str, Any]]:
        """Parse loc.gov resource/item JSON to locate image URL, PDF URL, OCR URL, and metadata."""
        item_meta = data.get("item") if isinstance(data.get("item"), dict) else {}
        page_meta = data.get("page") if isinstance(data.get("page"), list) else []
        resources = data.get("resources") if isinstance(data.get("resources"), list) else []

        image_url: Optional[str] = None
        pdf_url: Optional[str] = None
        ocr_url: Optional[str] = None
        total_pages: Optional[int] = None

        # 1. Check `page` list on /resource/ JSON (often corresponds directly to `sp`)
        if page_meta:
            for asset in page_meta:
                if not isinstance(asset, dict):
                    continue
                mime = str(asset.get("mimetype") or "").lower()
                url = str(asset.get("url") or "").strip()
                if not url:
                    continue
                if url.startswith("http://"):
                    url = "https://" + url[len("http://"):]
                if "image/" in mime and not image_url:
                    image_url = url
                elif "pdf" in mime and not pdf_url:
                    pdf_url = url
                elif ("xml" in mime or "text/plain" in mime) and "ocr" in url.lower() and not ocr_url:
                    ocr_url = url
                if asset.get("fulltext_service") and not ocr_url:
                    ocr_url = str(asset["fulltext_service"])

        # 2. Check `resources` -> `files` (list of pages, each page is a list of file dicts)
        if resources and isinstance(resources[0], dict):
            files = resources[0].get("files")
            if isinstance(files, list) and files:
                total_pages = len(files)
                idx = max(0, min(page_number - 1, len(files) - 1))
                page_files = files[idx] if isinstance(files[idx], list) else []
                for asset in page_files:
                    if not isinstance(asset, dict):
                        continue
                    mime = str(asset.get("mimetype") or "").lower()
                    url = str(asset.get("url") or "").strip()
                    if url.startswith("http://"):
                        url = "https://" + url[len("http://"):]
                    if mime in ("image/jpeg", "image/png", "image/webp") and not image_url:
                        image_url = url
                    elif mime == "image/jp2" and not image_url:
                        # Prefer tile.loc.gov IIIF JPEG over raw JP2 when available
                        image_url = url
                    elif "pdf" in mime and not pdf_url:
                        pdf_url = url
                    if asset.get("fulltext_service") and not ocr_url:
                        ocr_url = str(asset["fulltext_service"])
                    if asset.get("word_coordinates") and not ocr_url:
                        ocr_url = str(asset["word_coordinates"])

        # 3. Fallback to item-level image_url
        if not image_url:
            img_urls = item_meta.get("image_url") or data.get("image_url")
            if isinstance(img_urls, list) and img_urls:
                cand = str(img_urls[-1]).strip()
                if cand.startswith("//"):
                    cand = "https:" + cand
                elif cand.startswith("http://"):
                    cand = "https://" + cand[len("http://"):]
                image_url = cand

        return image_url, pdf_url, ocr_url, total_pages, item_meta

    async def fetch_page(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> FetchedPagePayload:
        resource_url = self._resolve_resource_url(item_id, source_url)
        # Ensure we query the JSON representation of the resource/item
        parsed = urlparse(resource_url)
        base_url = f"https://{parsed.netloc}{parsed.path}"
        params: Dict[str, Any] = {"fo": "json", "sp": page_number}
        data, json_resp = await http.get_json("loc", base_url, params=params)
        if not isinstance(data, dict):
            raise RetrievalFetchError("Unexpected non-object JSON from Library of Congress.", access_status="invalid_response")

        image_url, pdf_url, ocr_url, total_pages, item_meta = self._extract_page_assets_from_loc_json(data, page_number)
        catalog_date = str(item_meta.get("date") or "").strip() or None
        catalog_year = extract_year(catalog_date)
        title = str(item_meta.get("title") or data.get("title") or item_id)
        partof = item_meta.get("partof_title")
        publication = str(partof[0]) if isinstance(partof, list) and partof else title

        rights = build_rights_info(
            catalog_year=catalog_year,
            raw_statement=str(item_meta.get("rights") or self.policy.default_rights_note),
        )

        # Prefer direct image; fall back to bounded PDF extraction if only PDF is offered
        chosen_url = image_url or pdf_url
        if not chosen_url:
            raise RetrievalFetchError(
                f"No retrievable page image or PDF found in LoC metadata for '{resource_url}'.",
                access_status="not_found",
            )

        asset_resp = await http.get_bytes("loc", chosen_url)
        is_pdf = "pdf" in asset_resp.content_type or chosen_url.lower().endswith(".pdf")

        # Opportunistically fetch OCR text if an OCR URL is available
        ocr_text: Optional[str] = None
        if ocr_url:
            try:
                ocr_resp = await http.get_bytes("loc", ocr_url, max_bytes=5 * 1024 * 1024)
                ocr_text = self._extract_text_from_loc_ocr(ocr_resp.content, ocr_resp.content_type)
            except Exception as exc:
                logger.info("Optional LoC OCR fetch skipped/failed for %s: %s", ocr_url, exc)

        provenance = ProvenanceRecord(
            provider="loc",
            item_id=item_id,
            page_number=page_number,
            original_source_url=resource_url,
            asset_url=asset_resp.final_url,
            title=title,
            publication=publication,
            catalog_date=catalog_date,
            catalog_year=catalog_year,
            verified_publication_date=None,
            masthead_date_verified=False,
            retrieved_at=utc_now_iso(),
            content_sha256=asset_resp.sha256,
            mime_type=asset_resp.content_type,
            byte_size=len(asset_resp.content),
            rights=rights,
        )
        return FetchedPagePayload(
            provenance=provenance,
            raw_bytes=asset_resp.content,
            mime_type=asset_resp.content_type,
            is_pdf=is_pdf,
            ocr_text=ocr_text,
            total_pages=total_pages,
        )

    def _extract_text_from_loc_ocr(self, raw: bytes, content_type: str) -> str:
        text = raw.decode("utf-8", errors="replace")
        if "xml" in content_type or text.lstrip().startswith("<"):
            # Strip ALTO/XML tags cleanly while preserving words
            content_attrs = re.findall(r'CONTENT="([^"]+)"', text)
            if content_attrs:
                return " ".join(content_attrs)
            return re.sub(r"<[^>]+>", " ", text)
        return text

    async def fetch_ocr_text(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> Tuple[Optional[str], ProvenanceRecord]:
        resource_url = self._resolve_resource_url(item_id, source_url)
        parsed = urlparse(resource_url)
        base_url = f"https://{parsed.netloc}{parsed.path}"
        data, _ = await http.get_json("loc", base_url, params={"fo": "json", "sp": page_number})
        _, _, ocr_url, _, item_meta = self._extract_page_assets_from_loc_json(data if isinstance(data, dict) else {}, page_number)
        catalog_date = str(item_meta.get("date") or "").strip() or None
        catalog_year = extract_year(catalog_date)
        title = str(item_meta.get("title") or item_id)
        provenance = ProvenanceRecord(
            provider="loc",
            item_id=item_id,
            page_number=page_number,
            original_source_url=resource_url,
            asset_url=ocr_url,
            title=title,
            publication=title,
            catalog_date=catalog_date,
            catalog_year=catalog_year,
            verified_publication_date=None,
            masthead_date_verified=False,
            retrieved_at=utc_now_iso(),
            rights=build_rights_info(catalog_year=catalog_year, raw_statement=self.policy.default_rights_note),
        )
        if not ocr_url:
            return None, provenance
        ocr_resp = await http.get_bytes("loc", ocr_url, max_bytes=5 * 1024 * 1024)
        text = self._extract_text_from_loc_ocr(ocr_resp.content, ocr_resp.content_type)
        provenance.content_sha256 = ocr_resp.sha256
        provenance.byte_size = len(ocr_resp.content)
        provenance.mime_type = ocr_resp.content_type
        return text, provenance
