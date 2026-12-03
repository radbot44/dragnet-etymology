# DRAgNEt Connected MCP Servers & Direct GitHub PR Workflow

AI agents (including Gemini coordinator, Proposer, and Red-Team audit sessions) operating on `radbot44/dragnet-etymology` have access to three complementary MCP servers. Every agent modifying Case Files, citation ledgers (`v3.0`), claim ledgers (`v1.0`), or repository scripts should follow the routing rules below alongside `AGENTS.md`.

## 1. Three-Server Division of Labor

1. **DRAgNEt Etymology Hub MCP (`dragnet.tch.one/mcp`):**
   Authoritative pipeline state machine for target claims (`claim_next_target`, `resume_phase2_run`), phonetic and dirty-OCR variant scoring (`score_phonetics_and_variants`), R2 proof-scan uploads (`upload_proof_scan`), D1 citation and artifact persistence (`upsert_citations`, `save_run_artifacts_and_advance`), blind worker batches, and automated Stage-B Draft PR assembly (`open_case_pull_request`).
2. **DRAgNEt GCP MCP:**
   High-volume archival discovery and plate rendering (`search_historical_corpora` across BigQuery `candidate_hits_cache` and `american_stories`, `ocr_archival_page` via Document AI, `render_proof_plate` for canonical `2400x1650` RGB WebP plates, and server-to-server `promote_run_to_dragnet`).
3. **GitHub MCP Server (`radbot44/dragnet-etymology`):**
   Direct repository read/write access via GitHub App installation (`get_file_contents`, `list_branches`, `create_branch`, `create_or_update_file`, `push_files`, `create_pull_request`, `pull_request_read`, `update_pull_request`).

## 2. When to Use Direct GitHub MCP Tools vs. Hub PR Promotion

- **Standard Case Promotion:** Always promote new or Phase-2 case runs through `promote_run_to_dragnet` or `open_case_pull_request` first so Cloudflare D1, R2 scan manifests (`public/data/r2-scan-manifest.json`), `public/data/open-questions.json`, and SHA-256 claim fingerprints stay synchronized.
- **Surgical PR Fixes & Follow-Up Commits:** When an open `case/*` Draft PR needs schema remediation, diplomatic transcription fixes, frontmatter/prose refinements, or CI repairs (`.github/workflows/verify-submission.yml`), use the GitHub MCP tools (`pull_request_read`, `create_or_update_file`, `push_files`) directly on the PR branch rather than re-running full discovery.
- **Repository Docs, Schemas & Tooling Updates:** For documentation, workflow, validator, or Worker updates outside a single word run, create a dedicated topic branch (`docs/*`, `fix/*`, `feat/*`) from `main` via `create_branch`, commit via `create_or_update_file` or `push_files`, and open a Pull Request (`create_pull_request`)—never push unreviewed changes directly to `main`.

## 3. Gemini MCP Client Operational Notes

- **Reading File Contents & Blob SHAs:** Calling `get_file_contents` on a file returns its current Git blob `sha` (required when updating existing files via `create_or_update_file`). When inspecting full line-by-line file text in Gemini sessions that summarize downloaded blobs, pair `get_file_contents` with `pull_request_read` (`method: "get_diff"`) or file-scoped `get_commit` (`detail: "full_patch"`).
- **Cloudflare Bot-Protected URLs in Tool Payloads:** Gemini's outbound MCP argument verifier probes full `https://` URLs embedded in write-tool payloads (`create_or_update_file`, `push_files`, `create_pull_request`). Because `dragnet.tch.one` sits behind Cloudflare bot protection, embedding the literal `https://` scheme before `dragnet.tch.one` inside a direct Gemini GitHub MCP write payload triggers a client-side `PERMISSION_DENIED` preflight block. Reference the live domain without the scheme (`dragnet.tch.one`) in Gemini-authored PR descriptions and docs, or route full-case file writes containing canonical frontmatter/JSON URLs through `promote_run_to_dragnet` / `open_case_pull_request` (which push server-to-server).
- **Schema & Leak Guardrails Still Apply:** Every direct GitHub MCP commit is gated on PR and push by `scripts/validate-site.mjs`, `scripts/validate_submission.py`, `scripts/validate-claims.mjs`, and `scripts/validate_claims.py`—preserve all `AGENTS.md` zero-leak, dynamic-count, pre-1931 scan boundary, and register rules.
