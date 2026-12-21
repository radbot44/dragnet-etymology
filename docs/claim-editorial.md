# DRAgNEt claim copy desk

## Assignment

[Issue rules](editorial-issues.md)

You may divide the roster among writers. Merge proposals into one form before generating reviews. Keep each record with an independent reviewer who can inspect its sources. Hold research corrections for the final pass. Never change the evidence to make an edit pass validation.

Work from the frozen roster in `editorial/assignments/<batch>.json`. Use only the assigned IDs. The kit contains the public record snapshots, a source guide, and an empty proposal form. Node.js 22 is sufficient. Run commands from the extracted kit root. No package installation, credentials, or research-system access is needed.

The assignment is editorial. Preserve each proposition, evidence link, assessment, review status, date precision, transcription and fingerprint. Do not change ledgers, create new research, modify schedules, upload scans or run a case publishing job. Editorial approval cannot grant scientific review status.

## Read and write

Use `work/sources.json`. Each item has a claim, its directly linked citations and premise claims in evidence order, the page URL and any hosted plate URLs. Read the statement, rationale, boundaries, limitations, review findings, and reasons for each link. Inspect relevant scans through `image_urls` and external originals through `source_url`. Distinguish the printed date from a catalog date. Check that each highlight shows the cited passage and that the evidence links support the exact assertion. Flag missing support or a mismatched crop. Do not claim an inspection you couldn't make.

In `work/proposals.json`, set `writer` to the actual writer or coordinating editorial team. Preserve the batch name, every ID and every source digest. Keep one proposal per assigned claim.

- `edit` supplies only changed fields under `changes`. Set `flag` to an empty string.
- `keep` uses the existing record display. Leave `changes` empty and `flag` an empty string.
- `flag` holds the whole record for research review. Leave `changes` empty and explain the specific issue in `flag` (up to 700 characters). Use this for unsupported reasoning, an unclear subject of contradiction, material source conflicts, or evidence you need but cannot inspect.

For edits, use single-line plain text without links, markup, scores, or raw identifiers in prose. Names, dates and technical terms should earn their place. Every optional field has a fallback.

| Field | Purpose | Limit |
| --- | --- | --- |
| `headline` | A short, specific finding, or an honest question for an unresolved interpretation. Aim for 6–14 words. | 150 characters |
| `introduction` | Say what readers can learn in one or two sentences. Preserve scope and uncertainty. | 450 |
| `reasoning` | Explain why the evidence supports or limits the proposition. Give the decisive detail. | 580 |
| `uncertainty` | Explain the limit or the evidence needed to decide the question. | 500 |
| `disputed_reading` | Name the reading or proposal contradicted by the evidence. Required for edits to contradicted records and forbidden elsewhere. | 110 |
| `highlights` | Select one or two distinct directly linked citations. Each has a `ref` and optional `caption` of at most 220 characters. | 2 sources |

For a pair of semantic, transmission, phonological, derivation or source-relationship witnesses, you may give each highlight a short `label` of up to 52 characters to distinguish the uses, such as “Wire clamp” and “Wheel control”. Omit labels on contradicted records.

A caption should help the reader locate the relevant printed words or understand the source's role. Preserve quotation spelling. Use the exact `advancing_citation_ref` first whenever a baseline carries one. An easier-to-read reprint may come second. Never promote a contextual example to an earlier attestation. A narrower search result cannot be described as a dictionary advance. Preserve the supplied duration and the coarser date precision. Keep an attestation separate from a proposed route of transmission. For negative evidence, identify the search scope and limitations. For a rebuttal, make clear what was tested. A finding against one explanation cannot prove a competing one.

Example changes for CLM-1100-006 illustrate the format. Recheck the evidence and exercise your own judgment.

```json
{
  "decision": "edit",
  "changes": {
    "headline": "A prize wheel had a “gimmick” by 1914.",
    "introduction": "H. C. Evans & Co. offered its wheel for $75 complete or $35 without the gimmick.",
    "reasoning": "The January story describes a practical joke. The March advertisement connects the word directly to a prize wheel.",
    "uncertainty": "An earlier dealer price list could still turn up.",
    "highlights": [
      { "ref": "CERT-900-204", "caption": "The March advertisement sets the date." },
      { "ref": "CERT-1100-207", "caption": "The April printing gives a clearer view of the two prices." }
    ]
  },
  "flag": ""
}
```

## Independent review and delivery

After writing, generate a blank review form.

```sh
node scripts/editorial.mjs review work
```

Give a separate reviewer the sources, proposals and `work/reviews.json`. Every row, including keeps and flags, needs someone who did not write it. Check evidence, dates, limits, relationship labels, captions and readability. Preserve `id` and `digest`. Supply the real `reviewer`, specific single-line `findings` (up to 700 characters), and a `verdict` of `approve` for sound edits and keeps or `escalate` for flags. Never invent a reviewer or automate approval. If no independent reviewer is available, return the unfinished work for review.

If a row needs revision, save the old reviews under a different filename and regenerate the form. Carry over only reviews with identical IDs and digests. Re-review changed proposals independently. The commands never overwrite output files.

```sh
node scripts/editorial.mjs pack work
node scripts/editorial.mjs check work/editorial__<batch>.outbox.json
```

Return only `work/editorial__<batch>.outbox.json` in this conversation, with the edit, keep and flag totals and each flagged ID and reason. Do not submit to Drive, open a pull request or publish. Stop after this batch.

## Repository operations

Follow the [queue and reconciliation workflow](editorial-workflow.md) when collecting batches for a joint research pass.

Use batch names beginning with `claims-` and a reviewed JSON list of permanent IDs under `editorial/assignments/`. For example, run `python scripts/prepare_editorial_kit.py claims-wave-1 claims-wave-1.zip` from a checkout, or `node scripts/editorial.mjs prepare claims-wave-1 scratch/work`. Future batches can mix active case and published slip claims. Keep the citation roster and packet type separate.

The shared outbox stages one file in `src/data/claim-editorial/` in an isolated worktree, validates the current sources and site, and requests a draft PR. No automatic merge occurs. Check the draft, review findings, flags and CI. Identical redeliveries are idempotent. Competing current batches for an ID are rejected. After a source correction, the build skips stale copy for the affected record with a warning. Reassign that record in a fresh batch. Approved slip display fields are generated per pack, separately from the research payload. The kit contains no reviews or publication permissions.
