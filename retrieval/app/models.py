"""Pydantic schemas for the DRAgNEt Archival Retrieval Service.

All evidence objects strictly separate catalog metadata dates from physically
verified publication/masthead dates and never auto-promote OCR matches to
verified citations.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

ProviderId = Literal["loc", "internet_archive", "wikimedia_commons"]


class RightsInfo(BaseModel):
    rights_status: str = Field(..., description="Normalized rights label (e.g., public_domain_pre_1931, cc_or_open, rights_unclear, restricted).")
    rights_statement: str = Field("", description="Raw or summarized rights statement from the archive provider.")
    license_url: Optional[str] = None
    pre_1931_public_domain_eligible: Optional[bool] = Field(
        None,
        description="Whether the catalog publication year is <= 1930 (still requires physical date verification before publication).",
    )
    redistribution_note: str = Field(
        "Retrieved for research inspection only. Do not publish scans post-1930 without explicit rights clearance."
    )


class ProvenanceRecord(BaseModel):
    provider: str
    item_id: str
    page_number: Optional[int] = None
    original_source_url: str
    asset_url: Optional[str] = None
    title: str = ""
    publication: str = ""
    catalog_date: Optional[str] = Field(
        None,
        description="Date reported by the archive catalog/metadata. NOT physically verified.",
    )
    catalog_year: Optional[int] = None
    verified_publication_date: Optional[str] = Field(
        None,
        description="Always null from automated retrieval; must be verified on physical masthead/title page.",
    )
    masthead_date_verified: bool = Field(
        False,
        description="Always false from automated retrieval (Trap A safeguard).",
    )
    verification_status: Literal["unverified_retrieval"] = "unverified_retrieval"
    retrieved_at: str
    content_sha256: Optional[str] = None
    mime_type: Optional[str] = None
    byte_size: Optional[int] = None
    rights: RightsInfo = Field(default_factory=lambda: RightsInfo(rights_status="rights_unclear"))


# ---------------------------------------------------------------------------
# 1. search_archive
# ---------------------------------------------------------------------------

class SearchArchiveRequest(BaseModel):
    provider: Optional[ProviderId] = Field(
        None,
        description="Archive provider to search ('loc', 'internet_archive', 'wikimedia_commons'). If omitted, searches all enabled providers.",
    )
    query: str = Field(..., min_length=1, max_length=400, description="Search query terms or publication title.")
    publication: Optional[str] = Field(None, max_length=200, description="Optional newspaper or serial title filter.")
    date_start: Optional[str] = Field(None, description="Inclusive start date (YYYY or YYYY-MM-DD).")
    date_end: Optional[str] = Field(None, description="Inclusive end date (YYYY or YYYY-MM-DD).")
    media_type: Optional[str] = Field(None, description="Optional media type hint (e.g., 'newspaper', 'texts', 'image').")
    limit: int = Field(10, ge=1, le=25)
    page: int = Field(1, ge=1, le=50)


class SearchResultItem(BaseModel):
    provider: str
    item_id: str
    title: str
    publication: str = ""
    catalog_date: Optional[str] = None
    catalog_year: Optional[int] = None
    page_number: Optional[int] = None
    original_source_url: str
    snippet: str = ""
    media_type: str = ""
    rights: RightsInfo = Field(default_factory=lambda: RightsInfo(rights_status="rights_unclear"))
    fetch_hint: Dict[str, Any] = Field(default_factory=dict)


class ProviderSearchSummary(BaseModel):
    provider: str
    ok: bool
    total_hits: Optional[int] = None
    returned_count: int = 0
    error: Optional[str] = None
    access_status: str = "accessible"


class SearchArchiveResponse(BaseModel):
    query: str
    date_start: Optional[str] = None
    date_end: Optional[str] = None
    provider_summaries: List[ProviderSearchSummary] = Field(default_factory=list)
    results: List[SearchResultItem] = Field(default_factory=list)
    note: str = (
        "Catalog dates are unverified metadata. Fetch page images and verify mastheads before citing (DRAgNEt Trap A/B)."
    )


# ---------------------------------------------------------------------------
# 2. fetch_archive_page
# ---------------------------------------------------------------------------

class FetchArchivePageRequest(BaseModel):
    provider: ProviderId
    item_id: str = Field(..., min_length=1, max_length=400, description="Provider-specific item/page identifier or allowlisted archive URL.")
    page_number: int = Field(1, ge=1, le=5000, description="1-based page index for multi-page issues or PDFs.")
    source_url: Optional[str] = Field(None, description="Optional explicit allowlisted source URL for direct page retrieval.")
    image_format: Literal["webp", "png"] = "webp"
    max_dimension: int = Field(1800, ge=400, le=3600, description="Max pixel dimension for the returned preview image.")
    include_image_base64: bool = Field(
        True,
        description="Include bounded base64-encoded page image so agents can visually inspect primary ink.",
    )
    pdf_dpi: int = Field(180, ge=100, le=300, description="Render DPI when extracting a single bounded page from a PDF.")


class FetchArchivePageResponse(BaseModel):
    artifact_id: str
    cached: bool
    provenance: ProvenanceRecord
    width: Optional[int] = None
    height: Optional[int] = None
    native_width: Optional[int] = None
    native_height: Optional[int] = None
    native_resolution_preserved: bool = False
    total_pages: Optional[int] = None
    extracted_from_pdf: bool = False
    artifact_path_url: str = Field(..., description="Authenticated relative path to fetch raw image bytes.")
    image_mime_type: Optional[str] = None
    image_base64: Optional[str] = None
    image_inline_omitted_reason: Optional[str] = None
    ocr_available: bool = False
    ocr_text_preview: Optional[str] = None
    access_status: str = "accessible"
    warning: Optional[str] = None


# ---------------------------------------------------------------------------
# 3. get_page_ocr
# ---------------------------------------------------------------------------

class OcrDiagnostics(BaseModel):
    tesseract_invoked: bool = False
    tesseract_exit_code: Optional[int] = None
    tesseract_stderr: Optional[str] = None
    psm_used: Optional[int] = None
    ocr_mode_used: str = "single_column"
    columns_segmented: int = 1
    preprocessing_applied: List[str] = Field(default_factory=list)
    source_image_width: Optional[int] = None
    source_image_height: Optional[int] = None
    used_native_resolution: bool = False
    archive_ocr_error: Optional[str] = None
    failure_reason: Optional[str] = None


class GetPageOcrRequest(BaseModel):
    artifact_id: Optional[str] = Field(None, description="Previously fetched artifact_id from fetch_archive_page.")
    provider: Optional[ProviderId] = None
    item_id: Optional[str] = Field(None, max_length=400)
    page_number: int = Field(1, ge=1, le=5000)
    source_url: Optional[str] = None
    prefer_existing_ocr: bool = Field(True, description="Use archive-supplied OCR before attempting local Tesseract OCR.")
    run_local_ocr_fallback: bool = Field(True, description="Run local Tesseract OCR if archive OCR is absent and Tesseract is installed.")
    force_retry: bool = Field(False, description="Bypass any cached OCR document and re-run extraction.")
    ocr_mode: Literal["auto", "single_column", "multi_column"] = Field(
        "auto",
        description="Layout mode for local Tesseract OCR ('auto' segments wide dense newspapers into columns).",
    )
    tesseract_psm: Optional[int] = Field(
        None,
        ge=1,
        le=13,
        description="Optional explicit Tesseract --psm override (default: 3 for books, 4/6 for newspaper columns).",
    )
    preprocess: bool = Field(True, description="Apply deterministic grayscale/contrast/sharpen preprocessing before local OCR.")
    max_chars: int = Field(50000, ge=500, le=200000)


class GetPageOcrResponse(BaseModel):
    artifact_id: Optional[str] = None
    ocr_id: Optional[str] = None
    ocr_source: Literal["archive_ocr", "pdf_text_layer", "local_tesseract", "unavailable"]
    provenance: ProvenanceRecord
    text: str
    truncated: bool = False
    char_count: int = 0
    word_count: int = 0
    indexed_in_fts: bool = False
    cached: bool = False
    diagnostics: Optional[OcrDiagnostics] = None
    evidence_warning: str = (
        "OCR text is an unverified search aid only (Trap B). Never promote an OCR match without inspecting the page scan."
    )


# ---------------------------------------------------------------------------
# 4. search_ocr_variants
# ---------------------------------------------------------------------------

class SearchOcrVariantsRequest(BaseModel):
    headword: str = Field(..., min_length=2, max_length=120, description="Target headword or phrase to expand with DRAgNEt OCR/phonetic variants.")
    extra_variants: List[str] = Field(default_factory=list, max_length=40, description="Optional caller-supplied spelling variants.")
    ocr_id: Optional[str] = Field(None, description="Restrict search to a specific retrieved OCR record.")
    artifact_id: Optional[str] = Field(None, description="Restrict search to a specific retrieved page artifact.")
    provider: Optional[ProviderId] = None
    fuzzy_threshold: int = Field(82, ge=60, le=100, description="Minimum RapidFuzz ratio (0-100) for fuzzy token hits.")
    max_matches: int = Field(25, ge=1, le=100)
    context_chars: int = Field(120, ge=40, le=400)


class OcrVariantMatch(BaseModel):
    ocr_id: str
    artifact_id: Optional[str] = None
    provider: str
    item_id: str
    page_number: Optional[int] = None
    original_source_url: str
    catalog_date: Optional[str] = None
    matched_text: str
    match_method: Literal["exact", "variant_list", "dirty_ocr_regex", "fts5", "rapidfuzz"]
    similarity_band: Literal["exact", "high", "moderate"]
    char_offset: int
    context_snippet: str
    verification_status: Literal["unverified_ocr_hit"] = "unverified_ocr_hit"


class SearchOcrVariantsResponse(BaseModel):
    headword: str
    consonant_skeleton: str
    dirty_ocr_regex: str
    variant_count: int
    sample_variants: List[str]
    documents_searched: int
    matches: List[OcrVariantMatch] = Field(default_factory=list)
    evidence_warning: str = (
        "All OCR matches remain unverified leads (unverified_ocr_hit). Inspect the page scan via extract_scan_region before citing."
    )


# ---------------------------------------------------------------------------
# 5. extract_scan_region
# ---------------------------------------------------------------------------

class ExtractScanRegionRequest(BaseModel):
    artifact_id: str = Field(..., min_length=4, max_length=128, description="Artifact ID from fetch_archive_page.")
    # Normalized 0.0..1.0 coordinates OR pixel coordinates (normalized preferred for resolution independence)
    x: float = Field(..., ge=0.0, description="Left coordinate (0.0-1.0 if normalized=true, else pixels).")
    y: float = Field(..., ge=0.0, description="Top coordinate (0.0-1.0 if normalized=true, else pixels).")
    width: float = Field(..., gt=0.0, description="Region width (0.0-1.0 if normalized=true, else pixels).")
    height: float = Field(..., gt=0.0, description="Region height (0.0-1.0 if normalized=true, else pixels).")
    normalized: bool = Field(True, description="Interpret x, y, width, height as normalized fractions (0.0-1.0) of image dimensions.")
    upscale: float = Field(1.0, ge=1.0, le=3.0, description="Optional upscale factor for tiny newsprint text.")
    enhance_contrast: bool = Field(False, description="Apply mild deterministic grayscale/autocontrast for readability.")
    image_format: Literal["webp", "png"] = "webp"
    include_image_base64: bool = True


class ExtractScanRegionResponse(BaseModel):
    crop_artifact_id: str
    parent_artifact_id: str
    provenance: ProvenanceRecord
    crop_box_pixels: Dict[str, int]
    width: int
    height: int
    source_width: Optional[int] = None
    source_height: Optional[int] = None
    resolution_source: Literal["native_crop", "preview_crop", "artificially_upscaled"] = "preview_crop"
    upscale_factor: float = 1.0
    artifact_path_url: str
    image_mime_type: str
    image_base64: Optional[str] = None
    image_inline_omitted_reason: Optional[str] = None


# ---------------------------------------------------------------------------
# 6. get_retrieval_status
# ---------------------------------------------------------------------------

class ProviderStatus(BaseModel):
    provider: str
    enabled: bool
    allowed_hosts: List[str]
    requests_per_second: float
    max_concurrency: int
    terms_summary: str


class RetrievalJobSummary(BaseModel):
    job_id: str
    operation: str
    provider: Optional[str] = None
    status: str
    created_at: str
    finished_at: Optional[str] = None
    detail: Optional[str] = None


class GetRetrievalStatusResponse(BaseModel):
    ok: bool
    service: str = "dragnet-archival-retrieval"
    version: str
    uptime_seconds: float
    cache_dir: str
    cache_bytes_used: int
    max_cache_bytes: int
    cached_artifacts_count: int
    indexed_ocr_documents: int
    pending_source_access_requests: int
    local_tesseract_available: bool
    providers: List[ProviderStatus]
    recent_jobs: List[RetrievalJobSummary] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 7. request_source_access
# ---------------------------------------------------------------------------

class RequestSourceAccessRequest(BaseModel):
    publication: str = Field(..., min_length=1, max_length=300)
    date_text: str = Field(..., min_length=1, max_length=100, description="Target date (e.g., '1895-12-09' or 'December 9, 1895').")
    page_reference: Optional[str] = Field(None, max_length=100, description="Target page/column if known (e.g., 'page 4').")
    headword: Optional[str] = Field(None, max_length=120, description="Optional DRAgNEt headword or case slug.")
    provider_attempted: Optional[str] = Field(None, max_length=100)
    source_url: Optional[str] = Field(None, max_length=1000)
    access_barrier: Literal[
        "subscription_or_paywall",
        "institutional_access_required",
        "not_digitized_in_open_archives",
        "rights_or_embargo_restricted",
        "captcha_or_bot_gate",
        "other",
    ]
    reason: str = Field(..., min_length=5, max_length=2000)
    requested_by: Optional[str] = Field(None, max_length=150)


class RequestSourceAccessResponse(BaseModel):
    request_id: str
    status: Literal["recorded_for_human_retrieval"] = "recorded_for_human_retrieval"
    created_at: str
    publication: str
    date_text: str
    page_reference: Optional[str] = None
    access_barrier: str
    note: str = (
        "Recorded for human-assisted archival retrieval. Automated service does not bypass paywalls, subscriptions, CAPTCHAs, or institutional access controls."
    )
