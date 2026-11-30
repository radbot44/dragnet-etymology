# DRAgNEt Archival Retrieval Service — Architecture, Providers & MCP Schemas

## 1. Architecture Overview

The **DRAgNEt Archival Retrieval Service** is deterministic research infrastructure (not an AI inference service) that extends the DRAgNEt Cloudflare Worker (`/mcp` and `/api/v1/*`) with an optional local retrieval backend running on **Vigrid** (Windows).

```
Cloud AI Agent (Claude / ChatGPT / Gemini / Cursor)
        │  Authorization: Bearer <DRAGNET_API_KEY> (or OAuth 2.1)
        ▼
Cloudflare Worker (worker/index.ts + worker/archival-retrieval.ts)
  ├── Existing D1 / R2 / GitHub PR / Assignments (100% independent of Vigrid)
  └── Optional Archival Retrieval Bridge (graceful offline fallback)
        │  HTTPS via Cloudflare Tunnel
        │  X-Retrieval-Token: <RETRIEVAL_API_KEY>
        │  (+ optional CF-Access-Client-Id / CF-Access-Client-Secret)
        ▼
Vigrid Windows Console Service (retrieval/app/main.py — FastAPI + Uvicorn)
  ├── Security Layer (SSRF DNS/IP validation, redirect checks, provider host allowlists)
  ├── RequestCoordinator (global + per-provider concurrency & token-bucket rate limits)
  ├── Provider Adapters (loc, internet_archive, wikimedia_commons)
  ├── Image & PDF Engine (PyMuPDF bounded single-page extraction, Pillow WebP/PNG crops)
  ├── OCR & Fuzzy Engine (DRAgNEt OCR/phonetic variants, dirty-OCR regex, FTS5, RapidFuzz, optional Tesseract)
  └── Persistent Cache (SQLite WAL + FTS5 + bounded LRU disk artifacts + source_access_requests)
```

### Phase-2 Readiness (Bulk Historical Corpus Indexing)
Bulk downloading and indexing are intentionally deferred from this MVP, but the storage and provider architecture is designed to accommodate them cleanly:
- `ocr_documents` + `ocr_fts` (SQLite FTS5 `unicode61`) already index retrieved OCR text for sub-millisecond candidate filtering before RapidFuzz scoring.
- `ArchiveProvider` (`retrieval/app/providers/base.py`) is an extensible abstract base class; new archives (e.g., HathiTrust open-access datasets, Trove, Gallica, Europeana, or local microfilm OCR dumps) plug into `build_provider_registry()`.
- `artifacts` tracks SHA-256 content hashes, cache keys, and LRU access timestamps with configurable `max_cache_bytes`.

---

## 2. Archive Provider Policies (Terms, Rights & Rate Limits)

| Provider ID | Archive | Documented Interfaces Used | Allowed Hosts | Default Rate Limit | Rights & Terms Compliance |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `loc` | Library of Congress / Chronicling America | `loc.gov/collections/chronicling-america/?fo=json`, `/resource/.../?fo=json`, `tile.loc.gov` IIIF & OCR services | `www.loc.gov`, `loc.gov`, `tile.loc.gov`, `chroniclingamerica.loc.gov`, `cdn.loc.gov` | 0.4 req/s (burst 2, conc 2) | Public no-key API; respects LoC crawl/burst limits (~20 req/min). Historic Chronicling America newspapers are generally U.S. public domain, but physical masthead dates and item rights must still be verified. |
| `internet_archive` | Internet Archive | `archive.org/advancedsearch.php`, `archive.org/metadata/{id}`, `iiif.archive.org`, open `archive.org/download/{id}/...` | `archive.org`, `www.archive.org`, `iiif.archive.org`, `ia*.us.archive.org`, `dn*.ca.us.archive.org` | 0.5 req/s (burst 2, conc 2) | Polite rate limits; checks `access-restricted-item: true` and refuses Controlled Digital Lending (borrow-only) items cleanly without circumvention. Preserves `licenseurl` and `rights`. |
| `wikimedia_commons` | Wikimedia Commons | `commons.wikimedia.org/w/api.php` (`action=query`, `list=search`, `prop=imageinfo&iiprop=url\|size\|mime\|extmetadata`) | `commons.wikimedia.org`, `upload.wikimedia.org` | 1.0 req/s (burst 3, conc 2) | Sends descriptive `User-Agent` per Wikimedia policy; preserves `LicenseShortName`, `LicenseUrl`, and `DateTimeOriginal` from `extmetadata`. |

---

## 3. Evidence Handling & DRAgNEt Epistemic Guardrails

Every retrieval response preserves:
- `original_source_url`, `asset_url`, `title`, `publication`, `page_number`
- `retrieved_at` (UTC ISO-8601)
- `content_sha256`, `mime_type`, `byte_size`
- `rights` (`rights_status`, `rights_statement`, `license_url`, `pre_1931_public_domain_eligible`)

Strict epistemic invariants enforced in code:
1. **Catalog Date != Verified Publication Date (Trap A):** `catalog_date` and `catalog_year` are clearly labeled as unverified catalog metadata; `verified_publication_date` is always `null` and `masthead_date_verified` is always `false` from automated retrieval.
2. **No Auto-Promotion (Trap B):** OCR matches are always tagged `verification_status: "unverified_ocr_hit"`, and page retrievals are tagged `verification_status: "unverified_retrieval"`. The service never writes to canonical DRAgNEt citations or advances pipeline runs.
3. **Direct Visual Inspection:** `fetch_archive_page` and `extract_scan_region` return native MCP `image` content blocks (`image/webp` or `image/png`, bounded to <= 1.5 MiB inline) alongside `/api/v1/retrieval/artifacts/{artifact_id}` for REST clients, so cloud agents inspect actual primary ink rather than relying on OCR alone.
4. **Bounded PDF Page Extraction:** When an archive serves a multi-page PDF, PyMuPDF (`pymupdf`) renders only the requested single page at bounded DPI/dimensions rather than returning the entire PDF to the cloud agent.

---

## 4. MCP Tool Schemas & Matching REST / OpenAPI Endpoints

All 7 tools are exposed on `/mcp` and mirrored on `/api/v1/retrieval/*` (and documented in `/api/v1/openapi.json`):

| MCP Tool | REST Endpoint | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `search_archive` | `POST /api/v1/retrieval/search` | `dragnet:read` | Provider-native archive search (`provider`, `query`, `publication`, `date_start`, `date_end`, `media_type`, `limit`, `page`). |
| `fetch_archive_page` | `POST /api/v1/retrieval/pages/fetch` | `dragnet:read` | Fetch single newspaper/book page (IIIF, raster, or bounded single-page PDF render) returning provenance + inspectable image. |
| `get_page_ocr` | `POST /api/v1/retrieval/pages/ocr` | `dragnet:read` | Retrieve archive OCR, embedded PDF text layer, or optional local Tesseract OCR and index in SQLite FTS5. |
| `search_ocr_variants` | `POST /api/v1/retrieval/ocr/search-variants` | `dragnet:read` | Search retrieved OCR using DRAgNEt OCR/phonetic variants, dirty-OCR regex, FTS5, and RapidFuzz. |
| `extract_scan_region` | `POST /api/v1/retrieval/scans/extract-region` | `dragnet:read` | Crop a page region or word strip (normalized `0..1` or pixel coordinates, optional upscale & contrast) returning an inspectable image. |
| `get_retrieval_status` | `GET /api/v1/retrieval/status` | `dragnet:read` | Report Vigrid backend health, cache usage, enabled providers, and recent jobs (graceful `unconfigured` / `offline` when unavailable). |
| `request_source_access` | `POST /api/v1/retrieval/source-access-requests` | `dragnet:write` | Record sources requiring human-assisted retrieval (paywall, subscription, institutional access, unindexed microfilm, CAPTCHA). |
| *(artifact stream)* | `GET /api/v1/retrieval/artifacts/{artifact_id}` | `dragnet:read` | Stream raw cached WebP/PNG bytes for REST/OpenAPI clients. |
