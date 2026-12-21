# Preparing and reviewing newspaper slips

## Choose the claim before assigning IDs

Use a documentary attestation when the page shows a word but the dictionary sense or date is uncertain. Keep the headword, printed form and part of speech distinct. Quote the legible passage exactly. Leave out damaged edges and explain any truncation. Record the issue date separately from a reprinted letter, statute or event. Verify the printed date on the page or another page of the same issue. A catalog date alone belongs in a staged candidate.

For an attestation, omit `antedating_baseline`. Keep each dictionary lookup in `prior_art_baselines`. Set `baseline_date` to `unavailable` when a search establishes no date, and explain the result in `note`. A dated headword summary can remain there with a note about the unconfirmed sense. It cannot, by itself, support an advance.

For an antedating, use a separate claim per authority and sense. Inspect the actual entry, including the meaning, part of speech, spelling, date precision and scope. Use a direct link to the entry. Copy its authority, checked date, edition, entry name, URL and first-use date into the comparison. Start `entry_and_sense` with the reference's `entry` followed by a description of the relevant sense. Link the actual supporting CERT and use the canonical advance at the coarser precision. An approximate year or an upper bound must never be silently converted into an exact year.

## Prepare a private review workspace

Prefer Gemini Carbon for research. Give the reviewer the original primary material and independent dictionary access. Use separate author and reviewer identities. Record the actual model version and a stable identifier for the instructions used in `revision_history[].model_version` and `prompt_version`. Each draft starts at revision 1 with `review_status` set to `unreviewed` and an empty `reviews` array. Supply a JSON list of complete publication candidates and one WebP per provisional CERT. Keep unresolved items outside the publication batch.

Run from the current checkout with Python 3.10+ and Node 22. Use a new output directory per batch.

```sh
python scripts/pack_slip_outbox.py prepare --entries-json drafts.json --scans-dir plates --out scratch/review
```

Preparation assigns IDs, derives the scan paths and computes the claim fingerprints in the private workspace. Nothing has been uploaded or approved. Inspect the final records under `scratch/review/public/slips/packs` and the matching plates under `scratch/review/scans`.

## Record the independent decision

Before inspection, run `python scripts/record_claim_review.py --root scratch/review --id "$CLAIM_ID" --print-fingerprint` and save the returned `review_snapshot` as `REVIEW_SNAPSHOT`. Follow the [review workflow](review-workflow.md) for each claim. Include only scopes and evidence personally inspected by the reviewer. State the specific reading, printed date evidence, sense and remaining limits in the findings. Use `--recommendation revise --objection "$OBJECTION"` when the claim fails. A rejected or incomplete review blocks publication.

```sh
python scripts/record_claim_review.py --root scratch/review --id "$CLAIM_ID" \
  --expected-snapshot "$REVIEW_SNAPSHOT" --reviewer "$REVIEWER" \
  --reviewer-kind independent_agent --model-version "$MODEL_VERSION" \
  --prompt-version "$PROMPT_VERSION" --inspected-refs "$INSPECTED_REFS" \
  --scopes archival,transcription,baseline --findings "$FINDINGS" --recommendation "$VERDICT"
```

The recorder binds the review to the revision, citation evidence, scan bytes, slip gloss, part of speech and dictionary references. A substantive correction requires a fresh review. Preserve historical reviews on existing published slips and append a new revision. Never feed an existing published entry back into draft preparation.

## Package and submit

```sh
python scripts/pack_slip_outbox.py pack --entries-json scratch/review \
  --scans-dir scratch/review/scans --batch-id "$BATCH" --agent-name "$PROPOSER" \
  --out "scratch/slippack__${BATCH}.dragnet.zip"
```

Submit the ZIP to the existing Drive outbox. It contains the submitted draft, converted entries, changed field paths, preparation version and plates. Retain the ZIP in the processed or failed folder. The importer independently verifies the bundle and the full site before uploading. A duplicate slug is skipped. An ID collision requires preparing the original unreviewed draft against current main and repeating independent review. Never edit identifiers or review digests in a packaged submission.

The intake tests run with `python tests/test_slip_ingestion.py` and `npm test`. They require no external uploads. Automated checks establish consistency. The independent reviewer remains responsible for the historical reading and sense match.
