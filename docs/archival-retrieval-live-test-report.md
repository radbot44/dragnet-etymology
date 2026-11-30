# DRAgNEt Archival Retrieval Service — Live Integration Test Report

**Test Date (UTC):** 2026-11-30  
**Environment:** Windows (local Vigrid-equivalent host), Python 3.10.1 (`retrieval\.venv`), `retrieval/scripts/run_live_tests.py`  
**Providers Tested:** Library of Congress / Chronicling America (`loc`), Internet Archive (`internet_archive`), Wikimedia Commons (`wikimedia_commons`)  
**Policy Compliance:** Zero paywall/subscription/CAPTCHA circumvention; all rate limits, host allowlists, and SSRF checks active.

---

## 1. Outstanding DRAgNEt Research Leads (6 Practical Tests)

| # | Target Lead | Open Archive Search Outcome | Page & Crop Retrieval | Observed Access / Limitation |
| :---: | :--- | :--- | :--- | :--- |
| 1 | **Chicago Record**, December 9, 1895 | `internet_archive`: 0 hits; `wikimedia_commons`: 5 unrelated Chicago files (not this issue); `loc`: `/collections/chronicling-america/` search timed out at 25s | Not retrieved from open archives | Exact issue not present in open IA/Wikimedia holdings; *Chicago Record* 1895 runs typically require subscription newspaper databases or institutional microfilm. Candidate for `request_source_access`. |
| 2 | **Logansport Chronicle**, August 25, 1888 | `internet_archive`: 0 hits; `wikimedia_commons`: 5 unrelated Logansport directories/books; `loc`: search timed out at 25s | Not retrieved from open archives | Exact issue not present in open IA/Wikimedia holdings; *Logansport Chronicle* (Indiana) typically requires subscription archives or Indiana State Library microfilm. Candidate for `request_source_access`. |
| 3 | **New-York Daily Times**, July 28, 1852, page 2 | `internet_archive`: 0 hits; `wikimedia_commons`: 5 related NYT files (1851 prospectus, Sep 18 1851 first issue, etc. — not Jul 28 1852); `loc`: search timed out at 25s | Not retrieved from open archives | *New-York Daily Times* (1852) is held behind NYT TimesMachine / ProQuest Historical Newspapers (subscription / institutional access required). Candidate for `request_source_access`. |
| 4 | **Pittsburg Dispatch**, August 12, 1889, page 6 | `internet_archive`: **1 exact hit** (`per_pittsburg-dispatch_pittsburg-dispatch_1889-08-12_1`, `public_domain_pre_1931`); `loc`: search timed out at 25s, **direct resource fetch succeeded in ~3s** | **PASS (LoC):** `fetch_archive_page` on `https://www.loc.gov/resource/sn84024546/1889-08-12/ed-1/?sp=6` returned `1134x1400` WebP (`masthead_date_verified: false`, `catalog_date: "1889-08-12"`, SHA-256 `395adb9b...`). `extract_scan_region` returned `1020x196` masthead crop. | Openly accessible on both Library of Congress and Internet Archive. Demonstrates end-to-end page retrieval and masthead crop extraction without bypassing any access control. |
| 5 | **Chicago Record**, July 26, 1899, page 4 | `internet_archive`: 0 hits; `wikimedia_commons`: 5 unrelated Chicago files; `loc`: search timed out at 25s | Not retrieved from open archives | Same as Lead #1: exact issue not present in open IA/Wikimedia holdings; requires subscription archive or institutional microfilm. Candidate for `request_source_access`. |
| 6 | **Philadelphia Evening Telegraph**, July 30, 1864, page 4 | `internet_archive`: 0 hits; `wikimedia_commons`: 5 related *Evening Telegraph* files (1864-10-21, 1866, 1867 — not Jul 30 1864); `loc`: search timed out at 25s | Not retrieved from open archives | Exact 1864-07-30 issue not found in open IA/Wikimedia holdings; LoC full-text collection search experienced >25s latency during the test window. Retry LoC with LCCN resource lookup when LoC search latency recovers, or log via `request_source_access`. |

---

## 2. Openly Accessible Control Tests (All 3 Providers)

| Provider | Open Control Item | Operations Verified | Key Metrics & Provenance |
| :--- | :--- | :--- | :--- |
| **Library of Congress / Chronicling America** | *The Pittsburg Dispatch*, Aug 12, 1889, page 6 (`sn84024546/1889-08-12/ed-1/?sp=6`) | `fetch_archive_page`, `extract_scan_region` | `1134x1400` WebP (`887,516` base64 chars), SHA-256 `395adb9b...`, masthead crop `1020x196` WebP (`103,192` base64 chars), `masthead_date_verified: false`. |
| **Internet Archive** | *Webster's American Dictionary* (`adictionaryengl01websgoog`, pre-1931 open text) | `search_archive`, `fetch_archive_page` (IIIF), `get_page_ocr`, `search_ocr_variants`, `extract_scan_region` | `1069x1400` WebP (`41,288` base64 chars), SHA-256 `8e4fc934...`; `archive_ocr` retrieved **2,050,616 chars** and indexed in SQLite FTS5; `search_ocr_variants("dictionary")` returned 5 `unverified_ocr_hit` matches; crop succeeded. |
| **Wikimedia Commons** | `File:Louis Julius Lindauer (1842-1915) and a gas lamp at 446 Broome street in The New York Times on July 1, 1865.jpg` | `search_archive`, `fetch_archive_page`, `extract_scan_region` | `818x203` WebP (`29,768` base64 chars), `rights_status: "public_domain_pre_1931"`, `rights_statement: "Public domain"`, SHA-256 `d6fdbb30...`; crop succeeded. |

---

## 3. Observations & Engineering Notes

1. **Library of Congress Search Latency vs. Direct Resource Fetch:** During the live test window, `https://www.loc.gov/collections/chronicling-america/?fo=json&...` timed out after 25s (and `/search/?fa=partof:chronicling+america` redirected to `/collections/chronicling-america/` and also timed out), whereas direct item/resource JSON and IIIF image fetches (`https://www.loc.gov/resource/sn84024546/1889-08-12/ed-1/?fo=json&sp=6`) completed in ~2–3 seconds. Crucially, the service handled the LoC search timeouts gracefully (`access_status: "timeout"`) without blocking Internet Archive or Wikimedia Commons searches.
2. **Cache & Resource Bounds:** Across the entire live run, 6 cached artifacts (pages + crops) occupied `824,798` bytes on disk (~0.8 MiB) well under the 2 GiB default cap, and all returned inline images stayed well below the 1.5 MiB MCP inline cap.
3. **Pipeline Isolation:** The live test ran against an ephemeral temporary cache directory and made zero writes to D1, R2, canonical citation ledgers, or active DRAgNEt runs.
