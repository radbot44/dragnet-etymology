# Editorial queues and final research review

## Prepare the desk

Each file in `editorial/assignments/` lists permanent IDs. Assign a batch to one team in `editorial/queues.json`. Run the queue builder at the repository root with a **new** destination.

```sh
python scripts/prepare_editorial_queues.py scratch/new-editorial-queue
```

The builder checks team paths, namespaces, historical ownership and duplicate records. It exports a ZIP and working directory per batch, then regenerates sources and proposals from each isolated kit and compares the bytes. Use its inventory for team manifests. Freeze that inventory, the exact ZIPs and the team order for the campaign. Keep the campaign roster fixed through adjudication. The builder is for initial distribution. Once intake begins, use the frozen kits. Archive the completed campaign before configuring another.

Keep private storage links, receipts and operational IDs outside the repository. Reviewers work from their verified kit, preserve the original sources and submit an independently checked packet and matching receipt. Review applies to the whole proposal including its issues. See [issue rules](editorial-issues.md) for severity, scope and required holds.

## Collect without publishing

Compare the packet name, file ID and byte size against the assigned team's Governance listing. Obtain the packet and its matching completion receipt. A local copy of the exact packet can be used if its SHA-256 matches the returned receipt. Keep raw receipts outside version control.

```sh
node scripts/corrections.mjs collect scratch/returns/editorial__BATCH.outbox.json scratch/returns/BATCH.done.json
node scripts/corrections.mjs status
node scripts/corrections.mjs words
node scripts/corrections.mjs report
node scripts/corrections.mjs json
node scripts/editorial-backlog.mjs --write
```

Substitute the assigned batch in both filenames. Collection checks file size, SHA-256, counts and the complete set of flagged IDs. The packet must pass the shared roster, source, issue and independent review checks. Original packet bytes go into `editorial/pending/`. Only the public-safe receipt fields go into `editorial/receipts/`. Repeating an identical delivery is safe. If interrupted between writes, repeat collection. Conflicts require investigation. A packet held with the older `--hold` command still needs its receipt.

The status command reports verified and outstanding waves. The report is a human-readable worklist. JSON carries exact issue details, provenance, dependent claims and revision snapshots. The [backlog](../editorial/backlog.md) is the underlying packet report. Its raw item counts differ because the correction desk adds historical review exceptions and groups full investigations.

Correction review opens one word at a time. The words command groups current CERT and active CLM records by case slug, including published slip records. It looks up every ID in the complete assignment inventory, including undelivered waves. A campaign wave needs both its validated packet and matching receipt. A legacy wave needs its pinned packet. A new unassigned record holds its word. An assigned ID that cannot be located fails validation. Evidence linking cases joins their coverage requirements because a claim reviewer can flag another case’s source.

The same check applies to export, decision review and recording. The full campaign hold still applies to staging display copy. CI checks packet integrity, the assignment inventory and receipts. Readiness never publishes research or authorizes changes.

## Three queues

| Queue | Assignment | Required checks |
| --- | --- | --- |
| Mechanical | One CERT with only a crop/highlight problem or an explicitly classified page or column locator | Compare the original, full page and enlargement. Preserve the source and transcription. Escalate material uncertainty. |
| Scholarly | A disputed quotation, metadata, dating, inference, evidence link, missing source, stale copy or review gap | Inspect primary sources, record the precise reading and limitations, check downstream claims, slips, articles and monographs. |
| Independent reinvestigation | A whole case selected in [routing.json](../editorial/corrections/routing.json) | Use a new investigator and a separate adjudicator. Freeze readings before consulting reports or proposed interpretations. Seek counterevidence and document search limits. |

Priority and assignment are separate. Reports from both desks on a target stay together. Mixed findings go to the scholarly queue. A whole-case referral absorbs all of its targets, including records with no flags, so no second team independently changes the same witness. Use the case slug and a substantive reason in `reinvestigations`. An external report is advisory. It cannot clear a hold or confer research verification.

Use `locators` only after determining a metadata issue is confined to page or column numbering. Supply the exact finding group’s `resolutionKey` from the JSON report and the reason for that classification. An additional report invalidates the classification. A material reading, disputed date, uncertain edition or unavailable proof requires scholarly review. Never infer that a missing reference supports a proposition.

## Hand off complete words

List each assigned slug once under its team in `editorial/corrections/teams.json`. Keep that roster fixed until returns are processed. Use fresh folders per round. Exclude cases requiring blind investigation and words with previous adjudications.

```sh
node scripts/correction-words.mjs prepare scratch/round
node scripts/correction-words.mjs unpack scratch/returns/WORD.return.json scratch/decisions/WORD
```

Prepare builds each team’s ordered guide, source snapshots and consolidated reports. Check that every file fits Governance readback before distribution. Upload to separate team folders with overwrite disabled and verify each saved file. Follow the [handoff guide](word-correction-handoff.md). Keep private delivery information and returned proposals outside version control.

Unpack validates the team, word, current coverage, source and task snapshot, and exactly one disposition per target. It writes candidate decisions only after validating the entire return. Review each candidate independently with the commands below. A changed snapshot requires a fresh handoff. Never change a digest to accept a stale return.

## Review eligible assignments

Run these steps separately. Give each assignment to one investigator. Use the ID from the report, a CERT, a CLM or a case slug.

```sh
node scripts/corrections.mjs export ID scratch/task
```

For reinvestigations, give the investigator only `blind/witnesses.json` first. Resolve scan paths against the public site. Withhold the other directory until the investigator has preserved the independent readings. Record which pages were inaccessible. Reviewers must be independent of prior revision authors.

The investigator reads `adjudication/task.json` and fills `adjudication/decision.json`. Include inspected evidence as printed bibliographic locators or permanent IDs, downstream impact, and one disposition per target. Choose `retain`, `correct` or `defer`. Explain each decision. Use plain text and leave private links out. For an unresolved issue choose defer. Preserve the ID and snapshot.

```sh
node scripts/corrections.mjs review scratch/task/adjudication/decision.json scratch/task/review.json
```

A different reviewer independently checks the evidence and fills the review with their name, findings and `approve` or `return`. Any proposal change requires a new review. The recording step checks the live snapshot and reviewer identity again.

```sh
node scripts/corrections.mjs record scratch/task/adjudication/decision.json scratch/task/review.json
```

The command saves a digest-named adjudication in `editorial/corrections/decisions/`. A return or deferral holds the entire assignment. Preserve that history. Resolve the uncertainty with fresh evidence or escalate the case, then issue a new assignment when the snapshot changes. An approval records a proposed retention or proposed correction. These commands have no research write or publication path.

A changed witness, upstream premise, affected claim, finding or routing decision reopens the task and archives the prior decision in the report. Use a separately authorized correction PR for actual changes. Recheck every impacted claim, preserve history and follow the [review workflow](review-workflow.md). Revalidate scans, case pages, articles, slips and affected display copy. Verify the resulting snapshot before closing out the work. The old `editorial/resolutions.json` is for historical dispositions. New decisions must use the adjudication workflow.
