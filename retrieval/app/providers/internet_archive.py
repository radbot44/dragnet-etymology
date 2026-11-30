"""Internet Archive adapter using documented search, metadata, IIIF, and download APIs."""

from __future__ import annotations

import gzip
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urlparse

from ..http_client import RetrievalFetchError, SafeArchiveHttpClient
from ..models import ProvenanceRecord, SearchArchiveRequest, SearchResultItem
from ..storage import utc_now_iso
from .base import ArchiveProvider, FetchedPagePayload, ProviderPolicy, build_rights_info, extract_year

logger = logging.getLogger("dragnet.retrieval.providers.internet_archive")


class InternetArchiveProvider(ArchiveProvider):
    policy = ProviderPolicy(
        provider_id="internet_archive",
        display_name="Internet Archive",
        terms_summary=(
            "Public advancedsearch.php, metadata/{id}, IIIF image API, and open download endpoints. "
            "Respect IA polite rate limits. Never bypass Controlled Digital Lending (access-restricted-item)."
        ),
        default_rights_note="Internet Archive open item; check item licenseurl/rights and physical publication date.",
    )

    SEARCH_ENDPOINT = "https://archive.org/advancedsearch.php"

    def _extract_identifier(self, item_id: str, source_url: Optional[str]) -> str:
        raw = (source_url or item_id).strip()
        if raw.startswith("http://") or raw.startswith("https://"):
            parsed = urlparse(raw)
            parts = [p for p in parsed.path.split("/") if p]
            if len(parts) >= 2 and parts[0] in ("details", "download", "metadata", "stream"):
                return parts[1]
        if not re.fullmatch(r"[A-Za-z0-9._-]+", raw):
            raise RetrievalFetchError(f"Invalid Internet Archive identifier '{raw}'.", access_status="invalid_request")
        return raw

    def _normalize_date_bound(self, raw: Optional[str], *, end: bool = False) -> Optional[str]:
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
        clauses = [f"({req.query.strip()})"]
        if req.publication and req.publication.strip():
            clauses.append(f'title:("{req.publication.strip()}")')
        media = (req.media_type or "texts").strip()
        if media == "newspaper":
            media = "texts"
        clauses.append(f"mediatype:({media})")

        d_start = self._normalize_date_bound(req.date_start, end=False)
        d_end = self._normalize_date_bound(req.date_end, end=True)
        if d_start or d_end:
            clauses.append(f"date:[{d_start or '1500-01-01'} TO {d_end or '2026-12-31'}]")

        params: Dict[str, Any] = {
            "q": " AND ".join(clauses),
            "fl[]": [
                "identifier",
                "title",
                "date",
                "year",
                "creator",
                "publisher",
                "description",
                "mediatype",
                "rights",
                "licenseurl",
                "collection",
            ],
            "rows": req.limit,
            "page": req.page,
            "output": "json",
        }
        data, _ = await http.get_json("internet_archive", self.SEARCH_ENDPOINT, params=params)
        resp_block = data.get("response", {}) if isinstance(data, dict) else {}
        total_hits = resp_block.get("numFound") if isinstance(resp_block.get("numFound"), int) else None
        docs = resp_block.get("docs") or []

        items: List[SearchResultItem] = []
        for doc in docs:
            if not isinstance(doc, dict) or not doc.get("identifier"):
                continue
            ident = str(doc["identifier"])
            title = str(doc.get("title") or ident)
            catalog_date = str(doc.get("date") or doc.get("year") or "").strip() or None
            catalog_year = extract_year(catalog_date)
            desc = doc.get("description")
            if isinstance(desc, list):
                snippet = " ".join(str(x) for x in desc)[:400]
            else:
                snippet = str(desc or "")[:400]

            collections = doc.get("collection") or []
            if isinstance(collections, str):
                collections = [collections]
            restricted = "inlibrary" in collections or "printdisabled" in collections
            rights = build_rights_info(
                catalog_year=catalog_year,
                raw_statement=str(doc.get("rights") or self.policy.default_rights_note),
                license_url=str(doc.get("licenseurl")) if doc.get("licenseurl") else None,
                restricted=restricted,
            )
            items.append(
                SearchResultItem(
                    provider="internet_archive",
                    item_id=ident,
                    title=title,
                    publication=str(doc.get("publisher") or title),
                    catalog_date=catalog_date,
                    catalog_year=catalog_year,
                    page_number=1,
                    original_source_url=f"https://archive.org/details/{quote(ident)}",
                    snippet=snippet,
                    media_type=str(doc.get("mediatype") or "texts"),
                    rights=rights,
                    fetch_hint={
                        "provider": "internet_archive",
                        "item_id": ident,
                        "page_number": 1,
                        "restricted_lending_hint": restricted,
                    },
                )
            )
        return items, total_hits

    async def _fetch_metadata(self, http: SafeArchiveHttpClient, identifier: str) -> Dict[str, Any]:
        meta_url = f"https://archive.org/metadata/{quote(identifier)}"
        data, _ = await http.get_json("internet_archive", meta_url)
        if not isinstance(data, dict) or not data.get("metadata"):
            raise RetrievalFetchError(
                f"Internet Archive item '{identifier}' not found or has no metadata.",
                status_code=404,
                access_status="not_found",
            )
        return data

    def _is_restricted_lending(self, metadata: Dict[str, Any]) -> bool:
        val = metadata.get("access-restricted-item")
        if str(val).lower() == "true":
            return True
        return False

    def _select_download_file(self, files: List[Dict[str, Any]], suffixes: Tuple[str, ...]) -> Optional[Dict[str, Any]]:
        for suf in suffixes:
            for f in files:
                name = str(f.get("name") or "")
                if name.lower().endswith(suf) and not str(f.get("private") or "").lower() == "true":
                    return f
        return None

    async def fetch_page(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> FetchedPagePayload:
        identifier = self._extract_identifier(item_id, source_url)
        data = await self._fetch_metadata(http, identifier)
        md = data.get("metadata", {})
        files = data.get("files") if isinstance(data.get("files"), list) else []

        if self._is_restricted_lending(md):
            raise RetrievalFetchError(
                f"Internet Archive item '{identifier}' is access-restricted (Controlled Digital Lending / borrow-only). "
                "Record via request_source_access for human-assisted retrieval instead of bypassing access controls.",
                status_code=403,
                access_status="access_restricted",
            )

        catalog_date = str(md.get("date") or md.get("year") or "").strip() or None
        catalog_year = extract_year(catalog_date)
        title = str(md.get("title") or identifier)
        publication = str(md.get("publisher") or title)
        rights = build_rights_info(
            catalog_year=catalog_year,
            raw_statement=str(md.get("rights") or self.policy.default_rights_note),
            license_url=str(md.get("licenseurl")) if md.get("licenseurl") else None,
            restricted=False,
        )
        details_url = f"https://archive.org/details/{quote(identifier)}/page/n{max(0, page_number - 1)}"

        # 1. Prefer IA IIIF page image endpoint at native/high resolution (avoids crushing dense newsprint!)
        leaf_index = max(0, page_number - 1)
        iiif_candidates = [
            f"https://iiif.archive.org/iiif/{quote(identifier)}${leaf_index}/full/max/0/default.jpg",
            f"https://iiif.archive.org/iiif/{quote(identifier)}${leaf_index}/full/1800,/0/default.jpg",
        ]
        asset_resp = None
        is_pdf = False
        warning: Optional[str] = None

        for iiif_url in iiif_candidates:
            try:
                cand_resp = await http.get_bytes("internet_archive", iiif_url)
                if cand_resp.content_type.startswith("image/"):
                    asset_resp = cand_resp
                    break
            except RetrievalFetchError as exc:
                logger.info("IA IIIF fetch unavailable at %s (%s); trying fallback.", iiif_url, exc)
                asset_resp = None

        # 2. Fallback to open image file or bounded PDF file in item metadata
        if asset_resp is None:
            img_file = self._select_download_file(files, (".jpg", ".jpeg", ".png", ".webp"))
            pdf_file = self._select_download_file(files, (".pdf",))
            chosen_file = img_file or pdf_file
            if not chosen_file:
                raise RetrievalFetchError(
                    f"No openly downloadable page image or PDF found for Internet Archive item '{identifier}'.",
                    status_code=404,
                    access_status="not_found",
                )
            fname = str(chosen_file["name"])
            dl_url = f"https://archive.org/download/{quote(identifier)}/{quote(fname)}"
            asset_resp = await http.get_bytes("internet_archive", dl_url)
            is_pdf = fname.lower().endswith(".pdf") or "pdf" in asset_resp.content_type

        total_pages = None
        if str(md.get("imagecount") or "").isdigit():
            total_pages = int(md["imagecount"])

        provenance = ProvenanceRecord(
            provider="internet_archive",
            item_id=identifier,
            page_number=page_number,
            original_source_url=details_url,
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
            total_pages=total_pages,
            warning=warning,
        )

    async def fetch_ocr_text(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> Tuple[Optional[str], ProvenanceRecord]:
        identifier = self._extract_identifier(item_id, source_url)
        data = await self._fetch_metadata(http, identifier)
        md = data.get("metadata", {})
        files = data.get("files") if isinstance(data.get("files"), list) else []

        if self._is_restricted_lending(md):
            raise RetrievalFetchError(
                f"Internet Archive item '{identifier}' is access-restricted (Controlled Digital Lending).",
                status_code=403,
                access_status="access_restricted",
            )

        catalog_date = str(md.get("date") or md.get("year") or "").strip() or None
        catalog_year = extract_year(catalog_date)
        title = str(md.get("title") or identifier)
        details_url = f"https://archive.org/details/{quote(identifier)}"
        provenance = ProvenanceRecord(
            provider="internet_archive",
            item_id=identifier,
            page_number=page_number,
            original_source_url=details_url,
            title=title,
            publication=str(md.get("publisher") or title),
            catalog_date=catalog_date,
            catalog_year=catalog_year,
            verified_publication_date=None,
            masthead_date_verified=False,
            retrieved_at=utc_now_iso(),
            rights=build_rights_info(
                catalog_year=catalog_year,
                raw_statement=str(md.get("rights") or self.policy.default_rights_note),
                license_url=str(md.get("licenseurl")) if md.get("licenseurl") else None,
            ),
        )

        ocr_file = self._select_download_file(files, ("_djvu.txt", "_hocr_searchtext.txt.gz", ".txt"))
        if not ocr_file:
            return None, provenance

        fname = str(ocr_file["name"])
        dl_url = f"https://archive.org/download/{quote(identifier)}/{quote(fname)}"
        resp = await http.get_bytes("internet_archive", dl_url, max_bytes=15 * 1024 * 1024)
        raw = resp.content
        if fname.lower().endswith(".gz"):
            raw = gzip.decompress(raw)
        text = raw.decode("utf-8", errors="replace")

        provenance.asset_url = resp.final_url
        provenance.content_sha256 = resp.sha256
        provenance.byte_size = len(resp.content)
        provenance.mime_type = "text/plain"
        return text, provenance
