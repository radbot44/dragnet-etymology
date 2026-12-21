# Reviewing a frozen revision

Start from one checkout containing the validators and their shared modules in `src/lib`. Keep the proposer and reviewer in independent conversations. Use the actual author and reviewer names throughout. The Hub compares normalized identities at lock, certification and publication. A distinct label alone cannot demonstrate independent inspection.

## Before inspection

1. Reserve the permanent target and block. Finalize citations, proof bytes, hosted paths, claim references and the revision history. For a slip, prepare the review directory as described in [slip ingestion](slip-ingestion.md).
2. Stamp only a new, unreviewed revision. For changed evidence on a published case use the revision process in [claim architecture](claim-architecture.md). Preserve the old revision and its verdicts.
3. In the review checkout capture the output of the following command and retain the `review_snapshot` value as `REVIEW_SNAPSHOT`. Use the same root and claim ID for recording. For a case, supply `--slug "$SLUG"` as well.

```sh
python3 scripts/record_claim_review.py --root "$ROOT" --id "$CLAIM_ID" --print-fingerprint
```

The snapshot binds the revision and author, claim content, evidence fingerprints and applicable slip context. If it changes, inspect the new material before recording another decision. Never regenerate a token just to make an old verdict pass. A snapshot establishes material identity. It cannot attest to who opened a scan or when.

## Record the review

Use the reviewer’s actual inspected references and scopes. Both options accept comma-separated values. An approval requires all evidence edges, including contrary witnesses and other claims used as premises.

| Claim | Minimum scopes for approval |
| --- | --- |
| Attestation or source relationship | archival, transcription |
| Antedating | archival, transcription, baseline |
| Negative evidence | archival, structural |
| Interpretive claim | archival, linguistic_argument |

```sh
python3 scripts/record_claim_review.py --root "$ROOT" --slug "$SLUG" --id "$CLAIM_ID" \
  --expected-snapshot "$REVIEW_SNAPSHOT" --reviewer "$REVIEWER" \
  --reviewer-kind independent_agent --model-version "$MODEL_VERSION" --prompt-version "$PROMPT_VERSION" \
  --scopes "$SCOPES" --inspected-refs "$INSPECTED_REFS" \
  --recommendation "$VERDICT" --findings "$FINDINGS"
```

Use `uphold` only after resolving every material issue. For `revise`, `downgrade`, `contradict`, `withdraw` or `needs_human_review`, add `--objection "$OBJECTION"` for each specific concern. Include the evidence you inspected even when the review was incomplete. If nothing could be inspected, report the blocker separately and leave the claim unreviewed. A non-upholding verdict keeps this revision unreviewed even after another reviewer approves. Correct the material in a new revision and obtain a fresh review. Only a named human can submit a human review. Use `--reviewer-kind human` and omit model and prompt flags for that route.

## Packaging and compatibility

- Pass 2 requires a named reviewer distinct from the proposer. Preserve the reviewed ledger and its final identifiers, hosted paths and SHA-256 values when packaging. Reviewed bundles that require remapping or new evidence must return to preparation. An unreviewed draft can still use the normal preparation path.
- Export new cross-family bundles before inspection. Each reviewer fills a blank template with actual observations. Run the importer with `--dry-run` before importing. A stale bundle requires a fresh inspection.
- Protected historical records produce warnings tied to the exact review and its revision. The history check rejects replacement or expansion of that exception list. Reassessment appends a new decision and retains the original history.
- Update scheduled jobs and standalone review kits before rollout. A checkout of the matching revision supplies the Python shims, Node validators and shared modules. Keep `--expected-fingerprint` only as an optional additional content check.
