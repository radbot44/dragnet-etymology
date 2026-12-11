# DRAgNEt Pass 2 Adversarial Red-Team Audit Report — Case 10500: *humdinger* (`RUN-10500-humdinger` / `TGT-028`)

- **Run ID / Block**: `RUN-10500-humdinger` / `Case 10500`
- **Target ID / Headword**: `TGT-028` / *humdinger* (`humdinger`, `hum-dinger`, `hum dinger`, `humdingers`)
- **Proposer Agent**: `gemini-scheduled-proposer`
- **Red-Team Judge**: `gemini-scheduled-redteam` (4 independent blind zero-egress audit subagents, `proposer != judge`)
- **Disposition**: **`STAGE_B_PACK_READY`** (`--open-draft-pr` enabled; **100%** of 47 Schema v3.0 citations verified at `verification_level: "agent_verified"`; **100%** of 10 v1.0 claims independently reviewed as `REV-10500-001-01` through `REV-10500-010-01` at `review_status: "independently_agent_reviewed"`)
- **Best Verified Primary-Scan Year**: **`1893` (August 3, 1893 — *Canton Weekly Register*, Canton, Fulton County, Illinois, p. 5, col. 3, `CERT-10500-105`)** — antedates OED (`1905`) by **12 years** (12 calendar years), Green's earliest surviving valid citation (`Feb. 16, 1904`) by **10 years, 6 months, and 13 days**, and Fred Shapiro's April 7, 1896 Rockford, Illinois ADS-L citation by **2 years, 8 months, and 4 days**, while independently confirming the Trap A falsification of both the June 4, 1883 Livingston *Daily Enterprise* and August 25, 1898 *Yakima Herald* baselines.

## 1. Blind Audit Protocol & Unblinded Synthesis

All four Red-Team batches inspected physical archive scans, NDNP microfilm reel sequences, running page headers, colophons, and hosted proof plates strictly from the stripped blind brief (`blind_audit=true`, omitting `dossier_markdown`, `short_gloss`, `linguistic_note`, and `analysis_notes`) before unblinding Pass 1's candidate dossier:

- **Total Audited Citations**: **47** (`26` `attestation`, `14` `contextual_evidence`, `7` `rejected_lead`), all promoted to `verification_level: "agent_verified"`.
- **Total Audited Pre-1931 `2400x1650` RGB WebP Proof Plates**: **45** (`12` plates rebuilt from native primary scans during Pass 2 to eliminate Panel 3 margin clipping or synchronize corrected page/column banners; the two post-1930 records — `CERT-10500-101` [c. July 1933] and `CERT-10500-413` [March 1938] — retain `scan.hosted_path = null` under the pre-1931 rights gate).

## 2. Independent Confirmation of Central Claims & Baseline Falsifications

1. **August 3, 1893 Earliest Primary-Scan Attestation Upheld (`CERT-10500-105`)**:
   Blind inspection of NDNP microfilm reel `00542864527` (`batch_iune_bunting_ver01`) confirmed an unbroken sequence from the July 27, 1893 issue (`seq. 0650`) across all eight uniform broadsheet pages of the August 3, 1893 *Canton Weekly Register* (`seq. 0651–0658`, `3744–3810 x 5400–5443` px) into August 10, 1893 (`seq. 0663`). Both the front-page masthead (`THURSDAY, AUGUST 3, 1893. NUMBER 40.`) and the page 5 running header (`CANTON WEEKLY REGISTER: CANTON, ILLINOIS, THURSDAY, AUGUST 3, 1893. 5`) are cast in nineteenth-century foundry type, anchored internally by an August 3 Lewistown dispatch citing low attendance `"on Account of the World's Fair"` (1893 Chicago World's Columbian Exposition) and an August 1893 Fulton County circuit court notice immediately above `"It Was a Muley Bull."` Native-resolution paleography confirms `"This animal was in every sense of the word a 'humdinger' and it was imposssble to keep him still long enough to read the warrant to him"` (with authentic triple-`s` compositor foul-case sort).
2. **June 4, 1883 Livingston *Daily Enterprise* Baseline Independently Confirmed Falsified (`CERT-10500-101`, Trap A -> c. July 1933)**:
   Blind comparison of frames `0004–0007` (`1883060401`, `1920x2424` px two-column miniature handout filmed in reverse page sequence `pp. 4, 2, 3, 1`) against frames `0011–0014` (`1883060601`, authentic June 6, 1883 Vol. 1, No. 3 broadsheet measuring `6200x9976` px — over thirteen times larger in pixel area on the same reel) independently verified 20th-century machine-cast Linotype Ionic/Legibility Group slugs (predating Mergenthaler's July 1886 commercial newspaper Linotype debut by three years and matching Ionic No. 5's post-1925 release), verbatim copying of the June 6, 1883 bank notice onto page 3, and the tongue-in-cheek 50-year "prophecy" naming the exact dates (**July 2, 3, and 4, 1933**) of Livingston's Golden Jubilee and the Livingston Round-Up rodeo.
3. **August 25, 1898 *Yakima Herald* (GDoS) Baseline Independently Confirmed Falsified (`CERT-10500-104`, Trap A -> October 1921)**:
   Blind inspection of all 20 frames of `sn88085523/1898-08-25/ed-1/` confirmed that frames `17–20` (`seq. 0546–0549`, `2725x3624` px) are a spliced four-page Elks Lodge bulletin titled **`THE Wapiti Clarion`** (`B.P.O.E. 318, Yakima, Washington, Vol. 1, October, 1921, No. 12`), corroborated on page 2 by lodge candidates `"Initiated September 22, 1921"`, `"Pep Club"`, `"Jazz Dance, October 6th"`, and post-1918 `"Yakima, Wash."` municipal naming.
4. **Northwestern University *Syllabus* Tightened from `1904` to `Spring 1903` (`CERT-10500-202`)**:
   While Pass 1 conservatively assigned `publication_year: 1904` after stripping IA's `1885` serial-start-year misdate, blind Batch 2 inspection of the physical title page (`BY EDWARD R. LADD, '04 / Evanston, Illinois / Nineteen Hundred and Three / VOLUME NINETEEN`, `Press of The Blakely Printing Company, Chicago`), the graduating `Class of 1903` senior roster, the internal academic calendar closing February 28, 1903, and the p. 288 story subtitle `"The Pride of The Class of Naughty Three"` proved **Spring 1903** publication under standard American Junior-class yearbook practice — strengthening the pre-OED Illinois cluster (`1893` Canton, `1896` Rockford, `Spring 1903` Evanston, `April 1904` Rock Island).

## 3. Summary of Pass 2 Diplomatic, Bibliographic & Proof-Plate Corrections

| Certificate | Pass 1 State | Blind Red-Team Correction |
| :--- | :--- | :--- |
| `CERT-10500-108` | Panel 3 right-edge letter clipping | Rebuilt `2400x1650` WebP plate from native LoC IIIF (`seq. 0407` & `0413`). |
| `CERT-10500-109` | `p. 11, col. 1`; mid-sentence truncation | Updated to `p. 11, cols. 1–2` (*Omaha Sunday Bee* front masthead / *Daily Bee* running header) and completed sentence across column wrap. |
| `CERT-10500-110` | Mid-sentence truncation & tight crop | Completed opening sentence (`...best in Minnesota.`) and rebuilt uncropped `2400x1650` WebP plate. |
| `CERT-10500-201` | `[July–September, 1903]`, `[No. 910]` | Patched from physical cover & p. 238 caption to `August–September, 1903`, docket `No. 872`; rebuilt unclipped `CONTEXTUAL EVIDENCE` plate. |
| `CERT-10500-202` | `publication_year: 1904`, Evanston imprint | Tightened to **`publication_year: 1903`** (`Spring 1903`, title-page imprint `Nineteen Hundred and Three`, Blakely Printing Co., Chicago); rebuilt plate. |
| `CERT-10500-204` | `p. 20, col. 3`, `draw from, $1,500` | Patched to `p. 20, cols. 3–4` and exact printed period `draw from. $1,500`; rebuilt full-width Panel C. |
| `CERT-10500-205` | `p. 61, col. 3` (half-clipped box) | Corrected from printed running numeral to **`p. 51, cols. 3–4`** and rebuilt full two-column Panel C. |
| `CERT-10500-206` | `p. 39, col. 4` (left-clipped) | Updated to `p. 39, cols. 3–4` and rebuilt unclipped WebP plate. |
| `CERT-10500-207` | 1913 book subtitle; `So-and-So; etc.` | Restored March 1911 magazine subtitle (`"Fate Hands Our Two Old Friends a Lemon..."`) and physical comma `So-and-So, etc.`. |
| `CERT-10500-208` | Attributed to `Charles H. Mackintosh` | Corrected from p. 72 printed signature to **`William F. Henry, Assoc. Ed.`**. |
| `CERT-10500-210`–`212` | Minor section/column/truncation slips | Added `"California Knapsack"` (`210`), completed sentence & rebuilt plate (`211`), refined `cols. 1–2` (`212`). |
| `CERT-10500-301` | `"that was the Lady he came to me about;"` | Corrected from 1681 quarto ink to `"that was the thing he came to me about:"`. |
| `CERT-10500-305` | Truncated before closing quotation mark | Verified initial `h` (`hummer`, not ALTO `bummer`) at pixel level and extended quote to closing mark. |
| `CERT-10500-306` | `"Hummer, E.,"` | Corrected to physical North Holderness siglum `"Hummer, N.,"` and `"[uom·in]"`. |
| `CERT-10500-310` | `p. 80, cols. 1–2`; `"War.2"` | Corrected to printed running header **`p. 78, col. 1`** and `"War.3"`. |
| `CERT-10500-311` | `Vol. XXV, No. 20` | Corrected from Sept. 10, 1904 masthead to **`Vol. XXV, No. 38`**. |
| `CERT-10500-402`–`404`, `408` | Minor column/page coordinate slips | Patched full-sheet coordinates (`402`: `col. 5`; `403`: `p. 6, col. 3`; `404`: `cols. 5 & 7`; `408`: `col. 4`), completed `405` sentence, verified `$10.` glyph on `412`, and rebuilt 4 plate banners. |

## 4. Validator & Claim-Review Gate Summary

- **Schema v3.0 Citation Ledger (`public/ledgers/humdinger.json`)**: `47` `agent_verified` records, `0` errors.
- **Isolated R2 Scan Manifest Shard (`public/data/r2-scan-manifests/humdinger.json`)**: `45` pre-1931 WebP SHA-256 + byte entries (`r2-scan-manifest.json` preserved untouched).
- **Schema v1.0 Claim Ledger (`public/claims/humdinger.json`)**: `10` active claims (`CLM-10500-001` through `CLM-10500-010`), `100%` stamped with `REV-10500-001-01` through `REV-10500-010-01` (`review_status: "independently_agent_reviewed"`), `0` errors across `validate_claims.py`, `record_claim_review.py --verify-fingerprints`, `validate_submission.py`, and `validate-site.mjs`.
