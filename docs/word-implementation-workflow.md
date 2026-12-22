# Word correction implementation

The implementation queue turns completed word reports into private proposed edits. It does not record a review or confer verification. The independent adjudication commands remain separate.

Run from the repository root with Node 22 and Python 3.10+ (Pillow for scans). Keep the campaign, queues, and all raw returns outside tracked content.

1. Run `node scripts/prepare-implementation.mjs CAMPAIGN QUEUES`. The campaign directory contains the frozen desk, prior.json, assignments.json, report-index.json (an array of slug, team, file and size objects), and return-check/*.ndjson (one slug, team and raw body per line). Use a fresh output directory. The generator uses the existing word readiness and return checks and selects only correct outcomes. Use a publicly available HEAD with the same source files.
2. Give each team its own queue JSON, scripts/implement_word.py and docs/implement-word.md as START.md. The original reports are referenced in place. Keep the local queue originals for import.
3. Collect the returned *.implementation.json files and adjacent CERT WebPs into a dedicated inbox. Run `python scripts/stage_implementations.py QUEUES INBOX NEW_WORKTREE` from the source checkout. Use a fresh path under scratch. The importer accepts partial batches of complete words, prints exceptions and rejects repeated words, drift and unassigned edits. It uses the original queue, never a returned manifest.
4. A successful run with changes leaves a detached working copy with updated records, content-addressed scans, synchronized claim fingerprints and preserved review history. Both repository validators must pass. A failed worktree is diagnostic only. Nothing is committed, pushed or deployed. Retain the return packets as the exception log.
