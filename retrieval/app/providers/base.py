"""Abstract base classes and shared helpers for archive provider adapters."""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import List, Optional, Tuple

from ..http_client import SafeArchiveHttpClient
from ..models import ProvenanceRecord, RightsInfo, SearchArchiveRequest, SearchResultItem

YEAR_RE = re.compile(r"\b(1[5-9]\d{2}|20[0-2]\d)\b")


@dataclass(frozen=True)
class ProviderPolicy:
    provider_id: str
    display_name: str
    terms_summary: str
    default_rights_note: str


@dataclass
class FetchedPagePayload:
    provenance: ProvenanceRecord
    raw_bytes: bytes
    mime_type: str
    is_pdf: bool = False
    ocr_text: Optional[str] = None
    total_pages: Optional[int] = None
    warning: Optional[str] = None


def extract_year(date_str: Optional[str]) -> Optional[int]:
    if not date_str:
        return None
    m = YEAR_RE.search(str(date_str))
    return int(m.group(1)) if m else None


def build_rights_info(
    *,
    catalog_year: Optional[int],
    raw_statement: str = "",
    license_url: Optional[str] = None,
    restricted: bool = False,
) -> RightsInfo:
    if restricted:
        return RightsInfo(
            rights_status="restricted",
            rights_statement=raw_statement or "Access-restricted or lending-only item.",
            license_url=license_url,
            pre_1931_public_domain_eligible=False,
            redistribution_note="Restricted item; do not bypass access controls or redistribute.",
        )
    pre_1931 = (catalog_year <= 1930) if catalog_year is not None else None
    if license_url or "cc" in raw_statement.lower() or "public domain" in raw_statement.lower():
        status = "public_domain_pre_1931" if pre_1931 else "cc_or_open"
    elif pre_1931 is True:
        status = "public_domain_pre_1931"
    elif pre_1931 is False:
        status = "post_1930_link_only"
    else:
        status = "rights_unclear"
    return RightsInfo(
        rights_status=status,
        rights_statement=raw_statement or "See original archive record for rights metadata.",
        license_url=license_url,
        pre_1931_public_domain_eligible=pre_1931,
        redistribution_note=(
            "Pre-1931 catalog date (must still verify physical masthead date before hosting on DRAgNEt)."
            if pre_1931
            else "Inspect for research only; do not host post-1930 scans without explicit rights clearance."
        ),
    )


class ArchiveProvider(ABC):
    """Extensible interface for deterministic archive retrieval adapters."""

    policy: ProviderPolicy

    @abstractmethod
    async def search(
        self,
        http: SafeArchiveHttpClient,
        req: SearchArchiveRequest,
    ) -> Tuple[List[SearchResultItem], Optional[int]]:
        """Execute a provider-native search. Returns (items, optional_total_hits)."""

    @abstractmethod
    async def fetch_page(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> FetchedPagePayload:
        """Retrieve a single page image or bounded PDF for page extraction."""

    @abstractmethod
    async def fetch_ocr_text(
        self,
        http: SafeArchiveHttpClient,
        *,
        item_id: str,
        page_number: int = 1,
        source_url: Optional[str] = None,
    ) -> Tuple[Optional[str], ProvenanceRecord]:
        """Retrieve existing archive-provided OCR text for an item/page if available."""
