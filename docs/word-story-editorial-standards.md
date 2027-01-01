# Word Story editorial standards

A Word Story gives a curious reader a reason to look at the original page. The monograph carries the full argument. Keep the two accounts consistent wherever they touch the same evidence.

## Daily handoff

1. Pass 1 gathers candidates and the dossier. Keep the proposed explanation away from the blind reviewers.
2. Pass 2 checks the scans and mastheads before unblinding and records [source observations](review-workflow.md#source-checks-before-freezing) before freezing. The coordinator reconciles corrections and locks the ledger, claim graph, plates and Case File for one word.
3. A dedicated writer works from that packet. Give the writer the actual plates, the verified transcriptions and the limits of each active claim. Send missing or conflicting evidence back to Pass 2.
4. A fresh Pass 3 reviewer checks the Case File, full monograph and story against the locked evidence, without new research. Record the offending passage and source for each finding. Return prose changes to the writer. Recheck the revised files and reopen evidence review if a source changes.
5. Release the approved story in the same final bundle as the case. Follow [the packaging instructions](article-view-architecture.md#daily-case-publication). Keep the separate backfill route for articles about already published cases.

These editorial roles confer no claim or citation review status. Keep new claims unreviewed with empty review histories. For a separate named review, follow the [frozen review workflow](review-workflow.md). Never self-certify human inspection.

## Writing the story

Start with something a reader could point to on the page. In the carnival advertisement, the complete wheel was $75 and the wheel without the gimmick was $35. The difference gives the reader a question to follow. What did the extra $40 buy?

Choose a few witnesses that change the reader's understanding. Give each one a job. A passage might identify a physical object, overturn a tempting story or show a change of meaning. Explain specialist terms in context. A date earns its place when it changes the argument. Follow the evidence to a clear answer, then say precisely what remains unknown.

Aim for about four or five minutes of reading, often 950 to 1,350 words. Use as many section breaks as the story needs. Put a descriptive source link on the phrase the reader will want to check. Leave exhaustive variant lists and search logs in the monograph. The site editor can select display headlines, teasers, clipping crops and homepage features separately.

## Curating the published story

The directory lists new stories automatically with the manuscript title, deck and hero scan. The site editor can then prepare the illustrated edition without changing the manuscript or evidence.

1. Add the display headline, teaser, credit and crop coordinates to `articleStories` in [featuredStories.ts](../src/lib/featuredStories.ts). Choose a verified scan linked in the story. Check the framing at both phone and desktop sizes, including the zoom button.
2. Place the case slug in a reading sequence in [storyCollections.ts](../src/lib/storyCollections.ts). Each collection needs at least three distinct stories. Its first story supplies the cover. The first collection leads the articles page and the next four appear beside it. Keep published collection slugs stable so saved links continue to work.
3. Read the recommendations in both directions. The next and previous stories wrap at the ends. When a word belongs in several collections, the site prefers a next story from each theme and removes duplicates. Check that the two suggestions make sense for the reader.
4. To feature a story on the homepage, add its slug to `rotation` in [featuredStories.ts](../src/lib/featuredStories.ts). The next three entries appear alongside it. Keep the separate word suggestions in [storyDiscovery.ts](../src/lib/storyDiscovery.ts) distinct from the rotation.

Run `npm test` and `npm run build` to check the catalog, evidence links and generated pages.

## Pass 3 evidence checks

Apply the [review checks](review-workflow.md#evidence-checks-for-new-decisions) to headlines, decks, captions, the story, monograph and slips. Match part of speech and meaning for each claimed advance. Inspect normalized forms and historical type before claiming absence. State what affirmative evidence rules out an origin, or leave the origin open. Return any disagreement to the case coordinator before packaging.

- **Crop containment.** Inspect the rendered plate at readable size. Check every quoted word, attribution and scene detail against the visible evidence and ledger transcription. If a line is missing, widen the crop or narrow the prose. OCR alone cannot supply the missing words.
- **Masthead.** Match publication and edition, then verify the printed date, volume, issue number and page or column against the ledger and prose. Record missing information honestly. A binding date cannot date an individual issue.
- **Inference ceiling.** An ad establishes an offer. A request, sale and actual use each need their own evidence. A first known printed instance cannot by itself prove coinage, origin or transmission. Report advances only to the coarser endpoint's precision, in whole years, months and days where warranted.
- **Negative evidence.** Keep a reading disproved by the scan separate from one still inaccessible. Bound unsuccessful searches by the named collections, spellings and dates checked. Never turn a search miss into universal absence.

## Pass 3 reader checks

1. Does the first paragraph make the reader curious?
2. Does each discovery move the story forward?
3. Can a reader explain why the discovery matters?
4. Does the ending answer the opening question as far as the evidence allows?
5. Is uncertainty clear where it matters without repetitive hedging?
6. Would someone with no prior interest in etymology enjoy the piece?

## Manuscript contract

Use [the shared schema](../src/lib/article-schema.mjs) and [article validator](../scripts/article-validation.mjs). The validator checks structure and references. The reviewer must check what the ink says.

- Supply `title`, `deck`, `caseSlug`, `headword`, `pubDate`, `author` and `authorCitation` in YAML frontmatter. Use `Last, First` for the author citation and `YYYY-MM-DD` for dates. Estimate `readingMinutes` from the finished piece.
- Select a verified `heroCertId` and any `featuredCertIds` from hosted pre-1931 plates for this case. Choose a legible primary witness. Preserve enough context to locate the quoted line and verify its source. Respect scan rights and embargoes.
- Use a nonempty `claimRefs` list covering the active claims the story actually makes. Leave unrelated claims in the monograph. Supply at least two `atAGlanceStrip` entries with quoted string `year`, `label` and `detail`. Use `certId` for a witness and `isBaseline` for a dictionary baseline.
- Include `mythsTested` only when warranted. Each entry needs `title`, `verdict`, `summary` and a verified `certId`. Use at least three inline Markdown links to verified records, using `[source description](/citations/cert-xxxx-nnn/)` with the actual record's lowercase slug. Keep raw identifiers, private locations, scores and editorial notes out of the prose.
