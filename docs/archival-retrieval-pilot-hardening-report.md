# DRAgNEt Archival Retrieval Service — Pilot Hardening & OCR Benchmark Report

**Date (UTC):** 2026-11-30  
**Scope:** Remediation of 4 operational problems observed during the first 18-investigation DRAgNEt multi-agent pilot (6 using Vigrid) and regression verification against 4 known primary witnesses.

---

## 1. Root Causes & Implemented Fixes

### 1.1 Tesseract Zero-Character OCR, Caching & Diagnostics
- **Root cause:** `storage.save_ocr_document()` persisted empty/`unavailable` OCR rows into `ocr_documents`, and `get_ocr_for_artifact()` returned those cached empty rows on subsequent retries. Additionally, `run_local_tesseract_ocr()` returned `Optional[str]` without surfacing exit codes, `stderr`, PSM, or failure reasons, and lacked `encoding="utf-8", errors="replace"` on Windows `subprocess.run`.
- **Fixes:**
  - `storage.save_ocr_document()` refuses to persist or index empty or `unavailable` OCR (`returns None`), `get_ocr_for_artifact()` filters out any legacy `char_count = 0` / `ocr_source = 'unavailable'` rows, and startup migration purges legacy empty rows.
  - Added structured `OcrDiagnostics` (`tesseract_invoked`, `tesseract_exit_code`, `tesseract_stderr`, `psm_used`, `ocr_mode_used`, `columns_segmented`, `preprocessing_applied`, `source_image_width`, `source_image_height`, `used_native_resolution`, `archive_ocr_error`, `failure_reason`) to `GetPageOcrResponse`.
  - Added backward-compatible `force_retry`, `ocr_mode` (`auto` | `single_column` | `multi_column`), `tesseract_psm`, and `preprocess` options to `get_page_ocr` (and matching Worker MCP/OpenAPI schemas).
  - Automatic single-column fallback from `--psm 3` to `--psm 6` when `--psm 3` returns 0 characters.

### 1.2 Dense Newspaper Resolution, Column Segmentation, Preprocessing & Upscale Distinction
- **Root cause:** `fetch_archive_page` requested IA IIIF at `/full/1800,/0/default.jpg` and downscaled all cached images to `max_dimension=1800`. On 7-column 19th-century broadsheets (*Pittsburg Dispatch*), 6pt newsprint body text shrank to ~4px tall, yielding ~413 words and false negatives; `extract_scan_region` also cropped from the downscaled preview.
- **Fixes:**
  - IA IIIF now requests `/full/max/0/default.jpg` (falling back to `/full/1800,/0/default.jpg` if needed).
  - `image_ops.py` preserves a bounded native-resolution master (`max_native_dimension=6000`, stored as `kind="native_image"` linked via `native_artifact_id`) while still returning the bounded `max_dimension` preview inline to cloud agents.
  - `extract_scan_region` crops directly from the native master when normalized coordinates are used and explicitly reports `resolution_source`: `"native_crop"` vs `"preview_crop"` vs `"artificially_upscaled"` (alongside `source_width`, `source_height`, `upscale_factor`).
  - `ocr_engine.py` runs local Tesseract on the native-resolution master with deterministic preprocessing (`grayscale` → `autocontrast(cutoff=1)` → `unsharp_mask`, 300 DPI PNG).
  - Aspect-aware broadsheet auto-detection (`width >= 2500` and `width / height >= 0.70`) segments wide newspapers into 6–8 slightly overlapping vertical column strips (`overlap_ratio=0.04`) using `--psm 6`, while keeping narrower single-column book pages (`aspect ~0.58–0.65`) in `single_column` `--psm 3`.

### 1.3 Internet Archive Regional CDN Allowlist & Security Preservation
- **Root cause:** Legitimate IA downloads redirect to `dn*.ca.archive.org` and `dn*.eu.archive.org` (without `.us`), which were rejected by the narrower `dn*.ca.us.archive.org` pattern.
- **Fixes:** Extended `PROVIDER_ALLOWED_HOST_PATTERNS["internet_archive"]` to `^dn\d+\.(?:ca|eu|us)(?:\.us)?\.archive\.org$` and `^ia\d+\.(?:us|ca|eu)\.archive\.org$`. Preserved full DNS/IP private-network SSRF checks on every redirect hop, strict rejection of unlisted hosts (e.g. `evil.archive.org`), and Controlled Digital Lending (`access-restricted-item: true`) refusal.

### 1.4 Library of Congress HTTP 429 Backoff, `Retry-After` & Negative Caching
- **Root cause:** `loc` defaulted to `burst=2, max_concurrency=2, rps=0.4`, and `http_client.py` immediately failed on HTTP 429 without honoring `Retry-After`, backing off, or coordinating cooldowns across concurrent requests.
- **Fixes:**
  - Tightened default `loc` policy to `requests_per_second=0.3`, `burst=1`, `max_concurrency=1` (~18 req/min, inside LoC's documented ~20 req/min limit).
  - Added shared provider cooldown (`RequestCoordinator.notify_rate_limited`) so a 429/503 pauses all queued requests for that provider.
  - Added `Retry-After` header parsing (integer seconds and HTTP-date) with exponential backoff (up to 2 retries, capped at 20s) and bounded in-memory negative caching (300s TTL, max 512 entries) for stable `404` and `403 access_restricted` responses.

---

## 2. Primary Witness Regression Benchmarks (Before vs. After on Vigrid)

All 4 witnesses were benchmarked on Vigrid (`Tesseract v5.5.3.20260724`, local OCR with `prefer_existing_ocr=False`) comparing the pre-fix 1800px raw pipeline against the post-fix native-resolution + preprocessing + aspect-aware column-segmentation pipeline:

| Primary Witness | Confirmed Visual Ink | BEFORE (1800px raw, PSM 3) | AFTER (Native Master + Preprocessing + Auto Layout) | OCR vs. Confirmed Ink |
| :--- | :--- | :--- | :--- | :--- |
| **Pittsburg Dispatch**, Aug 12, 1889, p. 6 (`per_pittsburg-dispatch_pittsburg-dispatch_1889-08-12_1`, leaf 6) | `"old razmataz"` | `1458×1800`, `1,846` chars (`413` words) — **FALSE NEGATIVE (0 hits)** | Native `2894×3572`, `multi_column` (7 strips, PSM 6), **`83,657` chars (`15,877` words, 45× more text)** — **MATCHED** (`"old rasmataz"` in Col 3 via `search_ocr_variants`, `crop=native_crop`) | Recognizes `"old rasmataz"` (1-char `z`→`s` OCR substitution on 6pt newsprint; caught automatically by DRAgNEt variant search; visually confirmed ink is `"old razmataz"`). |
| **Artemus Ward; His Travels**, 1865, p. 35 (`artemuswardhistr00wardrich`, leaf 46) | `"poppycock"` | `1123×1800`, `1,068` chars (`199` words) — matched | Native `2144×3438`, `single_column` (PSM 3), `1,069` chars (`200` words) — **EXACT MATCH** (`"pack of poppycock gabblers"`, `crop=native_crop`) | Exact character-for-character match with confirmed ink. |
| **Maitland's American Slang Dictionary**, 1891, p. 163 (`americanslangdic00maitiala`, leaf 170) | `"Lallycooler"` | `1151×1800`, `979` chars (`160` words) — matched | Native `2140×3346`, `single_column` (PSM 3), `978` chars (`160` words) — **EXACT MATCH** (`"Lagger, an informer. Lallycooler, one who"`, `crop=native_crop`) | Exact character-for-character match with confirmed ink. |
| **George Ade's Artie**, Oct 10, 1896, p. 8 (`artieastorystre00mccugoog`, leaf 21) | `"Lollypaloozers!"` | `1103×1800`, `681` chars (`138` words) — `"Lollypaloozers \|"` (`!` misread as `\|`) | Native `2302×3758`, `single_column` (PSM 3), `682` chars (`137` words) — **EXACT MATCH + `!` RECOVERED** (`"Lollypaloozers !”"`, `crop=native_crop`) | Exact word + exclamation mark recovered (with 1-space kerning before `!`). |

---

## 3. Automated Regression Verification

- `retrieval/.venv/Scripts/python.exe -m pytest -v`: **15/15 passed** (including empty-OCR non-caching/retry, native-resolution crop vs artificial upscale distinction, IA `dn*.ca/eu.archive.org` redirect allowlist + `evil.archive.org` block, and LoC 429 `Retry-After` backoff + 404 negative caching).
- `node --experimental-strip-types --test worker/agent-assignments.test.mjs worker/archival-retrieval.test.mjs`: **6/6 passed**.
- `npm run validate` & `npm run validate:claims`: **passed** (zero canonical citations or active investigations modified).
