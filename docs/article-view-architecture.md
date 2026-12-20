# DRAgNEt Article View Architecture (`v4.3.1`)

## Overview

DRAgNEt's forensic monographs (`src/content/cases/<slug>.md`) preserve exhaustive academic apparatus—SHA-256 claim propositions (`CLM-*`), diplomatic archival transcripts (`CERT-*`), negative corpus matrices, and reprint stemmas—for historical dictionary editors and Google Scholar indexing.

The **Article View (`src/content/articles/<slug>.md`)** adds a parallel, plain-English editorial layer above any audited Case File without deleting or mutating a single word of the underlying forensic monograph:

1. **Three-Mode Reading Toggle on `/cases/<slug>/`**:
   - **Article** *(default when `src/content/articles/<slug>.md` exists)*: A 3–5 minute magazine-grade narrative word story with an At-a-Glance chronological trajectory strip, lead 2400×1650 R2 proof plate, quiet underlined primary-source links (`/citations/cert-xxxx-nnn/`), hover/tap inline archival ink preview popovers, selected witness plates, and a *Myths & Archival Ghosts Tested* drawer.
   - **Forensic Monograph**: The full working paper (`?view=monograph`), preserving all academic headings, principal claim cards, pre-1931 R2 proof-plate gallery, and citation tables. Visiting `/cases/<slug>/?view=monograph` or any deep-linked section anchor (`#evidence-summary`, `#principal-claims`, `#primary-scans`, `#rejected-leads`, etc.) automatically switches into Forensic Monograph mode.
   - **Lexicographer Slips (`?view=slips`)**: One-click copyable revision slips for OED, Merriam-Webster, and *Green's Dictionary of Slang*.
2. **Dedicated `/articles/` Directory & RSS Upgrade**:
   - `/articles/` indexes all published plain-English word stories with lead archival proof plates and reading times.
   - Homepage case cards display an `Article + Monograph` badge and a `"Readable articles first"` sort mode.
   - `/rss.xml` serves the readable Article prose when present, with direct footer links to `?view=monograph` and `?view=slips`.

## Authoring a New Word Story (Pass 4 Editorial Desk)

1. **Generate the Closed-World Editorial Brief**:
   ```bash
   npm run scaffold:article -- <case-slug> --out /tmp/<case-slug>-brief.json
   ```
   `scripts/scaffold_article.mjs` extracts only verified citations (`agent_verified`, `human_verified`, `externally_recognized`), plated pre-1931 R2 scan candidates, active `CLM-*` propositions, and rejected leads from `public/ledgers/<case-slug>.json` and `public/claims/<case-slug>.json`.

2. **Create `src/content/articles/<case-slug>.md`**:
   - Every verbatim substring quoted in prose must appear inside the linked citation's `verbatim_quote` (zero invented scene details).
   - Never print raw `CERT-*` or `CLM-*` strings inside visible article prose; link primary witnesses quietly via lowercase `/citations/cert-xxxx-nnn/` Markdown links and declare active propositions in frontmatter `claimRefs`.
   - Express chronological advances in years, months, and days (never decimal years).
   - Select `heroCertId` and `featuredCertIds` strictly from verified pre-1931 citations with non-null `scan.hosted_path`.

3. **Validate & Test**:
   ```bash
   npm run validate
   python3 scripts/validate_submission.py
   node --test tests/articles.test.mjs
   npm run build
   ```
