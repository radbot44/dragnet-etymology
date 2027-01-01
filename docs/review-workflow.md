# Reviewing a frozen revision

Start from one checkout containing the validators and their shared modules in `src/lib`. Keep the proposer and reviewer in independent conversations. Use the actual author and reviewer names throughout. The Hub compares normalized identities at lock, certification and publication. A distinct label alone cannot demonstrate independent inspection.

## Source checks before freezing

Use the full current checkout with Node 22 and `npm ci`. During the existing blind inspection, open the final URL and read the original before consulting the proposed transcription. Check the title leaf, the passage and adjacent leaves when numbering is ambiguous. Inspect the final proof at reading size. A validator cannot tell whether the image is legible, the reader actually opened it or the transcription is faithful.

Pass 1 discoveries may omit `source_check`. For Pass 2 and slip preparation, put it **inside each verified attestation and each verified citation with a hosted scan**. If a dictionary citation supports an attribution, include its inspection too. An example from Foote’s comedy follows.

```json
{
  "source_check": {
    "url": "https://archive.org/details/bim_eighteenth-century_the-author-a-comedy-of_foote-samuel_1757/page/n44",
    "scan_index": 44,
    "locator_kind": "folio",
    "locator": "Act II, fol. 22r (scan n44)",
    "printed_year": 1757,
    "excerpt": "ways running on with your Riggmonrowles"
  }
}
```

- Capture the exact HTTPS `source_url` and `page_and_column` in `url` and `locator`. For Internet Archive use the inspected `/details/…/page/n…` link and numeric `scan_index`. Keep printed numbers separate. Choose `page`, `folio`, `entry`, `section` or `unpaginated`. When a volume is named give `volume` as a string in the printed notation, such as `"II"`.
- Set numeric `printed_year` from the inspected edition. Match `publication_year` and any `masthead_year`. Keep catalogue and copyright dates separate. If the sort year is different, give numeric `witness_year` with `date_basis` of `composition`, `entry`, `reprint` or `event`. For a compilation, describe both dates in `date_display`, such as “Glossary c. 1735–1736, edition 1874”. Leave the date of an undated entry open.
- Copy a distinctive `excerpt` from the printed passage, including the critical reading. Use at least twelve characters or the entire shorter quotation. It must occur in `verbatim_quote` with the same spelling and punctuation. Use JSON booleans for `masthead_date_verified` and any `scan.rights_cleared`. A verified attestation requires `masthead_date_verified: true`.
- For a directly inspected dictionary citation include `dictionary` and `edition`. For online entries use `locator_kind: "entry"` and the headword URL. Link that citation to claims relying on it. For an advance supply the actual `antedating_baseline` with authority, entry and sense, edition or revision, direct inspection and source. An inaccessible dictionary cannot support an asserted first quotation. Report the earliest witness in the stated search scope.
- When correcting a distinctive error, list the obsolete phrases in the optional `corrected_from` string array. Choose phrases that should disappear everywhere. Preserve an earlier reading in the audit by starting its own line with `Superseded:`. Never edit old reviews.

Run `node scripts/check-sources.mjs --ledger ledger.json` before capturing review snapshots. Add `--artifacts DIR` to check `claims.json` and whichever of `case.md`, `article.md`, `monograph.md`, `audit_report.md` and `oed_slips.md` are present in that directory. Check the filenames it reports. The final packer and importer repeat reconciliation. Slip `prepare` and `pack` use the same source rules. Source observations are part of reviewed material. Changes require fresh inspection of the affected claims. Existing unchanged records need no backfill.

## Before inspection

1. Reserve the permanent target and block. Finalize citations, proof bytes, hosted paths, claim references and the revision history. For a slip, prepare the review directory as described in [slip ingestion](slip-ingestion.md).
   For case bundles, set each plate’s nested `scan.hosted_path` to `/scans/<slug>/<CERT-ID>.<sha256>.webp`, including replacements. Keep the verified byte count and SHA-256 of each inherited plate in `public/data/r2-scan-manifests/<slug>.json` keyed by that path in the review checkout. Inspect both rendered panels at reading size. Keep the locator off the type.
   Run `pack-outbox-pass2` in the same checkout after recording reviews. It compares the normalized submission with the snapshots before producing any volumes. If it reports changed evidence, retain the rejected packet, reconcile the listed sources and dependent claims, and review the affected revisions afresh. Never transfer an approval to changed evidence.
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

## Evidence checks for new decisions

Use a current checkout with Node 22 and Python 3.10 or later. Supply the applicable sections together in a UTF-8 JSON object using `--checks @checks.json`. The recorder also accepts an inline JSON object. In a cross-family verdict put that object under `review_checks`. Leave unrelated sections out. The recorder, cross-family preflight, Pass 2 packer, importer, slip submission and publication history use the same policy in `src/lib/reviewPolicy.mjs`. Previously published reviews remain intact.

### Comparing dates

For an approval of an antedating or a claim with an advancing citation, inspect the actual dictionary entry and read the witness in context. Record the part of speech and a short sense label for each. Use the same label only when the meanings really agree. Explain the syntax and contextual evidence in `basis`. For example, a glossary naming the person who feigns a fit cannot advance the date of the noun meaning the fit. A participle in a verb phrase cannot advance an adjective on spelling alone.

An example for a hypothetical dictionary comparison follows. Substitute the inspected direct supporting CERT from `advancing_citation_ref` and the actual readings. A slip uses its own `pos` spelling.

```json
{
  "comparison": {
    "citation": "CERT-9900-001",
    "witness_pos": "noun",
    "baseline_pos": "noun",
    "witness_sense": "watch worn on the wrist",
    "baseline_sense": "watch worn on the wrist",
    "basis": "The fashion notice describes fastening the watch to the wrist. The dictionary names that wearable timepiece."
  }
}
```

If the entry is inaccessible or the senses differ, request revision. Keep a sound attestation separately and remove the unsupported advance from every public surface.

### Reporting absence

For an approval of negative evidence or a claim carrying negative evidence bounds, record the actual forms checked, what you saw in the type, and the limits of the search. Search the literal spelling, its Unicode compatibility form without combining marks or soft hyphens, and relevant variants. Include at least two distinct probes. Check spacing, hyphenation, diacritics, long s, ligatures and OCR confusions where relevant. Preserve the original spelling in the quotation.

```json
{
  "absence": {
    "forms": ["duſt", "dust", "duff"],
    "typography": "The tall letter matches long s elsewhere on the page. The instruction reads duſt it away.",
    "scope": "The drinking instruction in the 1699 dictionary, limited to the inspected leaf."
  }
}
```

### Refuting a proposal

An approval of a supported rebuttal requires an inspected direct CERT that supports the rebuttal. An approval of a contradicted claim or a `contradict` verdict requires an inspected direct CERT with the `contradicts` relationship. Describe the affirmative observation and the precise incompatible prediction. Here is a hypothetical example.

```json
{
  "counterexample": {
    "citation": "CERT-9900-002",
    "observation": "The dated 1888 advertisement prints the word in the proposed sense.",
    "conflict": "A coinage attributed to a specific 1902 event cannot explain the printed use fourteen years earlier."
  }
}
```

If a newly discovered counterexample has no ledger entry yet, request revision and cite the lead in the objection. Add and inspect the evidence before a new decision. A failed search, a possible parallel or missing transmission history leaves the origin unresolved. A wrong OCR reading can disprove that reading alone.

The software checks the supplied fields, references, normalized probes and agreement of labels. The reviewer is responsible for reading the page, inspecting the entry and judging the argument. Never copy a sample to satisfy the validator.

## Packaging and compatibility

- Pass 2 requires a named reviewer distinct from the proposer. Preserve the reviewed ledger and its final identifiers, hosted paths and SHA-256 values when packaging. Reviewed bundles that require remapping or new evidence must return to preparation. An unreviewed draft can still use the normal preparation path.
- Export new cross-family bundles before inspection. Each reviewer fills a blank template with actual observations. Run the importer with `--dry-run` before importing. A stale bundle requires a fresh inspection.
- Protected historical records produce warnings tied to the exact review and its revision. The history check rejects replacement or expansion of that exception list. Reassessment appends a new decision and retains the original history.
- Update scheduled jobs and standalone review kits before rollout. A checkout of the matching revision supplies the Python shims, Node validators and shared modules. Keep `--expected-fingerprint` only as an optional additional content check.
