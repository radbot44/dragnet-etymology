# Citation copy desk

These batches change the reader-facing copy on citation pages and in the citation index. A single assignment in `editorial/assignments/<batch>.json` can include case citations and published antedating slip citations. Editorial work never grants research verification or changes a diplomatic transcription. The source stays in its ledger or slip pack. Readers can expand the archival notes to see the original copy.

## Assignment

[Issue rules](editorial-issues.md)

You may divide the roster among writers. Merge proposals into one form before generating reviews. Keep each record with an independent reviewer who can inspect its sources. Hold research corrections for the final pass. Never change the evidence to make an edit pass validation.

Use only the assigned IDs. A slip may have several citations. Review each assigned citation separately, distinguishing the advancing witness from contextual evidence. Preserve the quoted form, sense and date precision. Do not infer a dictionary advance from the slip title. Do not run a research pass, change research files or schedules, write D1 or R2, or submit an article or case bundle.

Use Node.js 22 from the root of the extracted kit. No install or credentials are needed. The kit includes the generated `work/sources.json`, `work/proposals.json` and a read-only subset of the public records used to validate them. Work in a fresh directory. Keep the supplied files until the submission is accepted.

### 1. Write

Read each source, including the original quotation, printed date, record type, limits and notes. Inspect the hosted plate using `image_url` and follow `source_url` when necessary. For a link-only witness, inspect the original through `source_url` and flag it if the required evidence is inaccessible. Read the printed date, page and column. Locate the words in the page context and enlarged passage. Check line breaks and the beginning and end of the quotation. Flag a wrong page, unrelated crop or incomplete passage even if the masthead matches. Do not assume that a catalog year is the printed year. Preserve approximate dates and distinguish spelling, sense, transmission and origin.

In `work/proposals.json`, set `writer` to the actual writer or coordinating editorial team. Leave `batch`, every `id` and every `source` digest unchanged. Keep all assigned rows together. Set one decision per record.

- `keep` preserves good prose. Leave `changes` empty and `flag` empty.
- `edit` supplies only the changed fields in `changes`. Allowed fields are `short_gloss` and `linguistic_note`. Leave `flag` empty.
- `flag` holds the entire record for separate research review. Leave `changes` empty, set `show_note` false, and describe the specific discrepancy or missing evidence in `flag`. Never correct a factual or transcription error through an editorial change.

Use a single plain-English sentence for `short_gloss`, ideally 15–35 words. Explain what appears in the source. Supply any missing gloss or flag the record. Keep a good gloss unchanged. Use `linguistic_note` only when it adds a useful explanation. Aim for two to four accessible sentences. Distinguish what the source establishes from a possible interpretation. For a rejected lead explain what disqualified it. Preserve uncertainty and avoid new priority claims, unsupported origin stories, internal identifiers, links, markup and numerical confidence estimates.

Set `show_note` true only to display an independently checked explanation. This can be an existing linguistic note or a revision. A revised note requires true. Leave it false when no explanation is needed or the original note belongs in archival detail. Never repeat the gloss for filler. Do not edit `analysis_notes`, claim relationships, verification, dating, or scans.

An example of the editable portion of one proposal follows.

```json
{
  "decision": "edit",
  "changes": {
    "short_gloss": "H. C. Evans & Co. offered a prize wheel for $75 complete, or $35 without the “Gimmick.”",
    "linguistic_note": "The two prices put a $40 value on the gimmick. The ad promises control of the wheel but does not explain how the mechanism worked."
  },
  "show_note": true,
  "issues": [],
  "flag": ""
}
```

### 2. Independent review

After the writer finishes, generate an empty review form.

```sh
node scripts/citation-editorial.mjs review work
```

Give the reviewer the source records, the proposals, and `work/reviews.json`. Every row, including keeps and flags, needs an independent reader who took no part in writing that proposal. The reviewer checks the quotation, source, chronology, inference limits, any proposed explanation and plain-language fidelity. If the evidence is inaccessible or disputed, flag the issue instead of implying a scan was inspected.

Keep `id` and `digest` unchanged. Enter the actual `reviewer` identity, a specific one-line `findings` statement, and `verdict`. Use `approve` for accepted edits or keeps and `escalate` for flags. Never invent a reviewer, automate approval or use a second name for the writer. The checks bind the review to the text and source. They cannot prove independence. If independent review is unavailable, return the unfinished files for review.

For a revision, retain the old reviews under a different filename. Generate the review form again. Carry over only reviews whose IDs and digests match exactly and have the changed proposals independently reviewed again. Output files are never overwritten.

### 3. Pack and return

```sh
node scripts/citation-editorial.mjs pack work
node scripts/citation-editorial.mjs check work/editorial__<batch>.outbox.json
```

Return only `work/editorial__<batch>.outbox.json` in this conversation, with the edit, keep and flag totals and each flagged ID and reason. Do not submit to Drive, open a pull request or publish. Stop after this batch.

## Repository operation

Follow the [queue and reconciliation workflow](editorial-workflow.md) when collecting batches for a joint research pass.

The citation catalog reads case ledgers and every citation in each `published_slip` entry under `public/slips/packs/`. Staged and withdrawn entries are excluded. Use the permanent certificate ID for each assignment. The kit includes only assigned witnesses. Source digests cover the original citation, so an unrelated change to another citation in the same pack will not retire the edit.

The site validates whole packets before generating the index, static case pages and per-pack `/previews/citation-copy/<pack>.json` files. The Worker pairs these display fields with the published slip citation. Flags and review findings stay out of those files. The raw pack and claim review fingerprints remain unchanged.

To generate a fresh assignment kit from a checkout, run `python scripts/prepare_editorial_kit.py wave-1 /path/to/kit.zip`. Alternatively run `node scripts/citation-editorial.mjs prepare wave-1 scratch/work` and use `scratch/work` in place of `work`. Future batches require their own reviewed roster of permanent IDs. An active editorial entry cannot be silently superseded by another batch.

The poller recognizes `editorial__<batch>.outbox.json`. It validates the complete batch against the current checkout, stages a single file under `src/data/citation-editorial/` in a temporary Git worktree, and runs the site validator. Only the isolated branch is pushed. The authenticated publishing Worker checks the branch and commit before opening a draft PR. The PR includes the flags for separate investigation. A repeated delivery reuses the branch and PR or recognizes a merged file. A differing packet for the same batch fails. Review the draft and CI before any merge.

Changes to the source record after publication cause that row's display text to be skipped with a build warning. Recheck the source before assigning a new review. The release ledger, citation IDs, evidence fingerprints and review statuses remain independent of display copy.
