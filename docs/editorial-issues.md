## Issue rules

New packets use version 2. Keep the generated `issues` array on every proposal. Leave it empty when no repair is needed. Every flag requires a summary in `flag` and at least one structured issue. Each issue has exactly three fields.

```json
{"target":"CERT-900-204","category":"crop","detail":"The enlarged passage cuts off the last line of the price list."}
```

Use the actual permanent ID. For citation work target the assigned citation. For claims target the claim for its argument, dating or evidence relationships, and the specific directly linked CERT for a defect in that witness. Add a separate entry for each affected target and category. Combine related details for one target and category in a single plain line of up to 700 characters. Include the printed reading, discrepancy and proposed check. Category sets priority automatically.

| Category | Priority | Scope |
|---|---|---|
| research | P1 | Material disagreement, unsupported inference, inaccessible or missing proof, incorrect date or wording changing the finding |
| relationship | P1 | Claim references missing from its evidence list, or incorrect links. Target the claim. |
| metadata | P2 | Bibliographic detail, volume, issue, locator or column |
| crop | P3 | Wrong, clipped or missing panel where the underlying witness can still be identified |
| transcription | P4 | Minor punctuation, spelling or typography with no material effect |

Escalate a material transcription error as research. Record both types when a bad panel also prevents verifying the finding. An issue on the assigned record or any P1 requires a flag. On an otherwise sound claim you may report a P2–P4 repair on a linked CERT while keeping or editing the claim. Keep its flag string empty. Put every needed repair in issues, including those mentioned in reviewer findings.

Claim sources include `missing_evidence` with specific fields and references. The form pre-fills relationship holds for these. Check them, preserve the hold and describe the context. Unlinked references are leads for the final pass. Never silently add an evidence edge or remove the reference to clear the check. These rows also require independent review.

Reviewers must check targets, categories, and the scope of each issue. Any change to an issue requires a new independent review of that row. No issue or receipt changes an underlying research assessment.
