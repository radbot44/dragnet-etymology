# Pass 2 Blind Red-Team Audit Report: dingbat (TGT-069, Block 12400)

**Editorial correction:** The original [1811 page](https://archive.org/details/lexiconbalatron00clargoog/page/n76) and [1823 page](https://archive.org/details/grosesclassical00grosgoog/page/n114) read *Ding Boy*, a term for a rogue or bully. The apparent donor *Ding Bot* is an OCR error (CERT-12400-301, CERT-12400-302), not a witness to *dingbat*. In the historical audit below, the donor verdict is superseded. The 1866 spoof does not identify a specific watch-chain ornament; the 1899 witness is glossed as a headache.

- **Target:** `TGT-069` (`dingbat`, slug `dingbat`, block `12400`)
- **Proposer:** `gemini-proposer` (4 separate shard ZIPs, 17 citations, 6 WebP proof plates)
- **Red-Team Judge:** `gemini-redteam` (true blind inspection completed prior to reading `12400_dingbat_candidate_dossier.md`)
- **Verdict Status:** `STAGE_B_PACK_READY` (with transparent crop/reprint/unplated caveats)

## Summary Table

| Cert ID | Date | Record Type | Pass 2 Verdict | Key Trap / Finding |
| :--- | :--- | :--- | :--- | :--- |
| `CERT-12400-101` | 1853-03-02 | `attestation` | **Uphold (`agent_verified`, `mdv=true`)** | Trap A reprint provenance: *Washington Telegraph* reprints *Carlisle Democrat* ("A Printer's Declaration"). Antedates 1858 by 5y 2m 11d; later than Quinion’s 1848 *Spirit of Jefferson*. |
| `CERT-12400-104` | 1856-06-07 | `attestation` | **Uphold (`agent_verified`, `mdv=true`)** | Gold Country reprint (*Volcano Weekly Ledger*) with minor wording variants. |
| `CERT-12400-105` | 1865-01-28 | `attestation` | **Uphold (`agent_verified`, `mdv=true`)** | Trap A dual-date: *Placer Herald* Jan. 28, 1865 prints Morris Island letter dated Dec. 5, 1864; explicit gloss `"our name for greenbacks"`. |
| `CERT-12400-103` | 1866-04-07 | `attestation` | **Uphold (`agent_verified`, `mdv=true`)** | Quote diplomatically tightened to zoomed crop (`watch and ding bats`); ornament phrase sits below crop. |
| `CERT-12400-201` | 1895-01-12 | `contextual_evidence` | **Uphold (`agent_verified`, `mdv=true`)** | Quote diplomatically tightened to col. 2 zoomed crop (*New Haven Morning Journal and Courier*). |
| `CERT-12400-202` | 1899-07-21 | `attestation` | **Uphold (`agent_verified`, `mdv=true`)** | Ink verified verbatim (*Elasticity of English.*, from *N. Y. Commercial Advertiser*). Caveat: top strip cropped above title masthead. |
| `CERT-12400-102` | 1858-05-13 | `attestation` | Retain (`discovered`, `mdv=false`) | Unplated in Pass 1; LOC API timed out during Pass 2 retry. |
| `CERT-12400-301` | 1811 | `hypothesis` | Retain (`discovered`, `mdv=false`) | *Lexicon Balatronicum* `Ding Bot` confirmed in BigQuery `candidate_hits_cache`; semantic gap vs. 1838 unresolved. |
| `CERT-12400-302` | 1823 | `hypothesis` | Retain (`discovered`, `mdv=false`) | *Grose's Classical Dictionary* `Ding Bot` reprint confirmed in BigQuery `candidate_hits_cache`. |
| `CERT-12400-303` | 1895-10-08 | `contextual_evidence` | Retain (`discovered`, `mdv=false`) | Unplated contextual lead. |
| `CERT-12400-203` | 1895-12-04 | `contextual_evidence` | Retain (`discovered`, `mdv=false`) | Unplated contextual lead. |
| `CERT-12400-304` | 1896-06-21 | `contextual_evidence` | Retain (`discovered`, `mdv=false`) | Unplated contextual lead. |
| `CERT-12400-403` | 1896-11-08 | `contextual_evidence` | Retain (`discovered`, `mdv=false`) | Unplated contextual lead. |
| `CERT-12400-204` | 1904-02-08 | `contextual_evidence` | Retain (`discovered`, `mdv=false`) | Unplated contextual lead. |
| `CERT-12400-401` | 1871-07-13 | `rejected_lead` | **Rejected (`agent_verified`)** | Trap C fictional given name *Ding Bat*. |
| `CERT-12400-402` | 1890-01-27 | `rejected_lead` | **Rejected (`agent_verified`)** | Trap C humorous surname *Mr. Dingbat*. |
| `CERT-12400-404` | 1904-06-17 | `rejected_lead` | **Rejected (`agent_verified`)** | Trap B/C column-wrap brand split *Spal-ding Bat*. |

## Independent BigQuery Corpus Sweep
- `candidate_hits_cache` (1750–1930, 43 hits): confirmed 1811 & 1823 Grose *Ding Bot* entries; remaining pre-1853 hits were OCR word-breaks (`sending bat`, `finding bat`, `ding but`, `cling but`).
- `american_stories` (1830–1860, 30 hits): zero genuine pre-1853 attestations (all 30 were OCR word-break false positives such as `bedding bath`, `including bath`, `Riding BATS`).
- Phonetic check: `score_phonetics_and_variants("dingbat", "ding bot")` confirms skeleton `TNPT`, edit distance `0`, chronological gap `+27` years, yet semantic continuity remains unproved.

**Plate update:** The enlarged CERT-12400-103 crop shows “valuable ornaments” without identifying the objects. New CERT-12400-202A independently supplies the front-page date for the page-four Monticellonian quotation; earlier notes refer to the original cropped plate.
