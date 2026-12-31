# DRAgNEt Article View Architecture (`v4.3.1`)

## Overview

DRAgNEt's forensic monographs (`src/content/cases/<slug>.md`) preserve exhaustive academic apparatus—SHA-256 claim propositions (`CLM-*`), diplomatic archival transcripts (`CERT-*`), negative corpus matrices, and reprint stemmas—for historical dictionary editors and Google Scholar indexing.

The **Article View (`src/content/articles/<slug>.md`)** adds a parallel, plain-English editorial layer above any audited Case File without deleting or mutating a single word of the underlying forensic monograph:

1. **Three-Mode Reading Toggle on `/cases/<slug>/`**:
   - **Word Story** opens by default when an article exists. The directory, homepage and individual reader use the same card from `src/lib/storyCatalog.ts`. Until a clipping is curated, the manuscript title, deck and lead scan fill those slots. The case title remains the scholarly citation title.
   - `WordStory.astro` renders the Markdown once and retains inline reference previews. The zoomable clipping sits beside the headline on wide screens and after the opening paragraph on smaller screens. Reading progress ends with the prose. Sharing uses the canonical case URL.
   - `StoryEvidence.astro` places the timeline, original pages, disputed leads and research links after the narrative. The page selection combines the clipping source, manuscript lead and featured sources by citation ID. Related stories and the random story link follow.
   - **Forensic Monograph**: The full working paper (`?view=monograph`), preserving all academic headings, principal claim cards, pre-1931 R2 proof-plate gallery, and citation tables. Visiting `/cases/<slug>/?view=monograph` or any deep-linked section anchor (`#evidence-summary`, `#principal-claims`, `#primary-scans`, `#rejected-leads`, etc.) automatically switches into Forensic Monograph mode.
   - **Lexicographer Slips (`?view=slips`)**: One-click copyable revision slips for OED, Merriam-Webster, and *Green's Dictionary of Slang*.
2. **Dedicated `/articles/` Directory & RSS Upgrade**:
   - `/articles/` indexes all published plain-English word stories with lead archival proof plates and reading times.
   - Homepage case cards display an `Article + Monograph` badge and a `"Readable articles first"` sort mode.
   - `/rss.xml` serves the readable Article prose when present, with direct footer links to `?view=monograph` and `?view=slips`.

## Daily case publication

Use the [Word Story editorial standards](word-story-editorial-standards.md) for both new cases and backfills. The canonical packer is `scripts/10_dragnet_batch_sync.py`. Pass 1 can use the standalone Python file. For daily editorial packaging, use one complete repository snapshot from `main`, Python 3, Node 22 and `npm ci`. Keep private schedules and outbox configuration outside Git.

Use the actual Pass 1 proposer identity and a separate Pass 2 conversation. Keep its reviewer identity consistent through the audit lock, red-team citation updates, certification and draft PR. When a bundle includes formal claim reviews, follow the [frozen review workflow](review-workflow.md) before inspection. Reserve the permanent target and block and freeze the final hosted scan paths and digests. Only unreviewed drafts can use provisional identifiers. If a reviewed source changes, preserve the verdict and review the new revision.

After the blind audit locks the evidence, a dedicated writer drafts `article.md`. An independent Pass 3 reviewer checks both manuscripts. Stage the approved files, ledgers, claims and scan metadata together in the checkout. Run the full validators below. From the checkout root, with the approved files in `$packet`, package the final submission.

Final Pass 2 uses the same append-only history check as ingestion. Use the current checkout including `scripts/validate_claim_history.py`. With `--repo-dir` on a Git checkout, the baseline is committed HEAD, before staging the candidate. Without it every review is treated as new. Record objections against the frozen revision actually inspected. Make corrections before requesting approval and use a fresh review snapshot of the final evidence. If an earlier approval was superseded before initial publication, retain the previous packet for audit and prepare the final submission from the pre-approval draft. Never reassign a review, edit a digest or remove published history. A verified contextual witness cannot substitute for a verified advancing citation.

```bash
python3 scripts/10_dragnet_batch_sync.py pack-outbox-pass2 \
  --target-id "$target" --run-id "$run" --case-slug "$slug" --agent-name "$reviewer" \
  --proposer-agent "$proposer" --shard-zips "$packet"/shards/*.zip --repo-dir . \
  --case-md-file "$packet/case.md" --article-md-file "$packet/article.md" \
  --monograph-md-file "$packet/monograph.md" --claims-json-file "$packet/claims.json" \
  --audit-md-file "$packet/audit_report.md" --oed-md-file "$packet/oed_slips.md" \
  --next-status STAGE_B_PACK_READY --open-draft-pr --out "$packet/pass2__${run}.dragnet.zip"
```

Upload the resulting volumes in order. Only the final volume carries the manuscripts. Legacy case-only submissions remain valid. If evidence needs more work, use `NEEDS_PHASE_2` and omit both the article and PR flags. To defer publication of a completed packet, omit `--open-draft-pr`. Never request publication during an embargo.

For bundles with a story, the poller stages the case and article together for Python and Node validation before mutating the submitted run or uploading its scans. It reconciles provisional identifiers, including lowercase links, and repeats the checks with the final evidence. The Worker verifies the story against the run and saves it with the case. Opening a PR rechecks the stored story against current evidence. Retry a failed GitHub operation with `open_case_pull_request` and the same run ID. If storage was never confirmed, inspect the run and recover the approved manuscript before requesting a PR.

### Deployment order

1. Check `PRAGMA table_info(runs)` on the target database. For an existing database missing `article_markdown`, apply [migration 0005](../worker/migrations/0005_run_article_markdown.sql) once before deploying the Worker. Fresh databases created from `worker/schema.sql` already include the column.
2. Deploy the matching Worker and repository poller. Confirm a test packet saves the story, opens one draft containing both manuscripts and retains the story on retry.
3. Enable the revised scheduled prompts only after those checks pass. The noon job keeps gathering evidence. The afternoon job adds writing and independent review. If the checkout or validator dependencies are unavailable, hold the packet and report the failure.

## Backfilling an already published case (Pass 4 Editorial Desk)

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

## Hub publication and the Drive outbox

Once deployed, plain-English Word Stories never require manual `.zip` downloads:

1. **Hub MCP (`dragnet.tch.one/mcp`) & REST API (`/api/v1/articles/*`)**:
   - `get_article_brief` (`GET /api/v1/articles/{caseSlug}/brief`): Compiles the closed-world Pass 4 Editorial Brief (`active_claims`, `verified_attestations` with `/citations/cert-.../` links and R2 proof scan paths, `verified_contextual_and_hypotheses`, `verified_rejected_leads`, and hygiene rules) from static assets or GitHub `main`.
   - `publish_articles` (`POST /api/v1/articles/publish`): Validates 1..25 `src/content/articles/<slug>.md` files against the live `public/ledgers/<slug>.json` and `public/claims/<slug>.json` on `main` before touching Git, then either opens a GitHub Pull Request (`mode: "pr"`, default) or fast-forwards `main` (`mode: "commit"`).
   - `save_run_artifacts_and_advance` persists `article_markdown` on the final case submission. `open_case_pull_request` uses the saved story by default and accepts an explicit validated article for legacy callers.
2. **Google Drive Outbox (`scripts/poll_drive_outbox.py` + `scripts/pack_article_outbox.py`)**:
   - Drop either a single raw `<slug>.article.md` file or a batch `articlepack__<batch_id>.articlepack.zip` archive into the configured `dragnet_outbox` folder.
   - On the next successful poll, GitHub Actions pulls `main`, runs `validate_submission.py` and `validate-site.mjs` (rolling back on any error), commits `src/content/articles/<slug>.md`, pushes straight to `main` (or opens a PR if `mode: "pr"`), and moves the outbox item to `processed/`.
