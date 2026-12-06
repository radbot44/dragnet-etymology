# DRAgNEt Pass 2 Blind Adversarial Red-Team Audit Report — Case 10100 (`slum`, `TGT-144`)

- **Target ID**: `TGT-144` (`slum`, `underworld_and_cant`, Open Questions baseline `1812`)
- **Provisional Run ID**: `RUN-10100-slum` (`CERT-10100-101` .. `CERT-10100-418`)
- **Pass 1 Proposer Agent**: `gemini-proposer-slum` (`5700-A`..`5700-D`)
- **Pass 2 Blind Red-Team Agent**: `gemini-redteam-slum` (`5700-RT1`..`5700-RT4`)
- **Blind Isolation Protocol**: Strict `Proposer != Judge` separation via prose-, verdict-, and plate-stripped `5703_slum_blind_redteam_brief.json`; zero Pass 1 prose or proof-plate access; independent live web and raw IIIF/BookReader scan verification; `100%` rebuild of all `56` pre-1931 `2400x1650` RGB WebP proof plates (`0/56` SHA-256 overlaps with Pass 1, `0` internal SHA-256 duplicates, `0` `source_url` collisions).
- **Aggregate Verdict Tallies**: **`72/72` Promoted to `agent_verified`** — **`32` `CONFIRMED`**, **`40` `REMEDIATED_AND_CONFIRMED`**, **`0` `REJECTED`** (`31` `attestation`, `29` `contextual_evidence`, `3` `hypothesis`, `9` `rejected_lead`).
- **Five-Validator Gate**:
  1. `validate_submission.py`: `PASSED` (`1` case file, `72` citations, `10` claims, `56` pre-1931 scans, `0` errors)
  2. `validate_claims.py --require-all-cases`: `PASSED` (`10` active claims, `6` principal, `10` non-stale `independent_agent` reviews, `0` errors)
  3. `poll_drive_outbox.reconcile_and_validate_claims` (verified at both `5700` and remapped `8800`): `PASSED` (`0` errors)
  4. `node validate-claims.mjs --require-all-cases`: `PASSED` (`0` errors)
  5. `node validate-site.mjs`: `PASSED` (`0` errors)

## Executive Summary of Major Blind Red-Team Catches Across Batches `RT1`–`RT4`

1. **Confabulated Phrase Caught in Pierce Egan's *Life in London* (`5700-RT1`, `CERT-10100-114`)**: Pass 1 transcribed p. 274, l. 8 ([leaf `n333`](https://archive.org/details/life-in-london-1821/page/n333/mode/1up)) as `"visit the cock and dog pits ; lounge in the parks"`; raw page ink reads **`"visit the cock and dog pits ; spend a few interesting moments at gaffing ;⁴"`**.
2. **Copperplate Aquatint Caption & First-Edition Imprint Fixes (`5700-RT1`, `CERT-10100-115`, `116`, `117`, `118`)**: Restored 400%-zoomed engraving credit `"Drawn & Eng.d by I. R & G. Cruickshank."` (`ck` spelling, [leaf `n432`](https://archive.org/details/life-in-london-1821/page/n432/mode/1up)); corrected *Real Life in London* Vol. I ([leaf `n14`/`n12`](https://archive.org/details/real-life-in-london-v1-1821/page/n160/mode/1up)) from `"Warwick Lane / May 19"` to 1st-edition `"Paternoster-Row"` and engraved pictorial title `"May 26"` (`sort_date: "1821-05-26"`, l. 14); restored exact printed masthead `*The Wilmingtonian.*`, compositor typo `"From the New York Advocata."`, unclosed Shakespeare epigraph quote, and real LoC NDNP IIIF ID (`batch_deu_kedavra_ver01` / `00271740244`) on the April 8, 1824 unprefixed `slums` witness ([`sp=3`](https://www.loc.gov/resource/sn88053079/1824-04-08/ed-1/?sp=3)); and corrected long-`ſ` fidelity in Hitchin `1718` (`"all is ſafe"`, `CERT-10100-107`) vs. round-`s` in Tufts `1807` (`"a false key"`, `CERT-10100-110`).
3. **Quarterly Issue & Typesetter Spelling Fixes (`5700-RT2`, `CERT-10100-204`, `209`, `212`, `214`, `216`, `217`)**: Corrected Rev. Thomas Beames's `"Rookeries of London"` in [*The Anglo-Saxon*](https://archive.org/details/anglosaxon00unkngoog/page/n113/mode/1up) (`CERT-10100-212`) from `Part IV (October 1849)` to **`Vol. I, Part II` (April 1849**, `sort_date: "1849-04-30"`, leaves `n113–n130`); restored typesetter spelling **`domicilitated`** in the June 22, 1854 [*Litchfield Enquirer*](https://www.loc.gov/resource/sn84020071/1854-06-22/ed-1/?sp=1) (`CERT-10100-214`); restored Hotten's omitted sixth `SLUM` entry (`"SLUM, a letter.—Prison Cant."`, `CERT-10100-216`); noted BYU's 2nd-issue cancel title and cross-page quote span (`n144–n145`) in Dickens's `1838` *Oliver Twist* (`CERT-10100-209`); and restored lowercase `(née VERE DE VERE)` and lowercase `slums` verse in the January 12, 1884 *Punch* (`CERT-10100-217`).
4. **Pagination Crop, Displaced Gathering Block & Title-Leaf Fixes (`5700-RT3`, `CERT-10100-306`, `307`, `312`, `313`, `318`)**: Proved via gathering `3G` collation across [Mackay's *Gaelic Etymology* (1877)](https://archive.org/details/cu31924027421944/page/n449/mode/1up) (`CERT-10100-313`) that `[S]LUM` stands on **`p. 432`** (outer-left margin cropped to `'2'`, not `p. 434`); audited Grose's displaced `SLUG -> SLY BOOTS` block on `sig. [Y1v]` (`n183`, `CERT-10100-307`); restored macron `schmindāna` in Smart & Crofton (`1875`, `CERT-10100-312`); and corrected Johnson `1755` Vol. II (`CERT-10100-306`) and *Notes and Queries* `1851` Vol. III (`CERT-10100-318`) title-page leaves from `n6` to **`n8`**.
5. **OED Modification History, Mayhew Dedication & Micro-Zoom Punctuation (`5700-RT4`, `CERT-10100-401..404`, `407`, `408`, `412`, `418`)**: Replaced editorial summaries with verbatim OED prose across `CERT-10100-401..404` and caught that [`slumlord, n.`](https://www.oed.com/dictionary/slumlord_n) itself was modified in **December 2025** (`CERT-10100-403`); corrected Mayhew `1864` (`CERT-10100-407`) frontmatter date `'EISENACH, Aug. 21, 1863.'` from `Preface` to **Dedication** (`p. iv, leaf n9`); verified the June 3, 1884 LC copyright stamp and printed semicolon `'slumming party;'` in the June 14, 1884 [*National Police Gazette*](https://archive.org/details/sim_national-police-gazette_1884-06-14_44_351/page/n2/mode/1up) (`CERT-10100-408`); and corrected the printed headline subtitle `'Soldier in the Artillery'` in the November 7, 1896 [*Evening Star*](https://www.loc.gov/resource/sn83045462/1896-11-07/ed-1/?sp=23) (`CERT-10100-418`).

# DRAgNEt Pass 2 Blind Red-Team Audit Report — Batch `5700-RT1` (`slum`, `TGT-144`)

- **Target**: `slum` (`TGT-144`, `case_slug: "slum"`, Provisional Series `5700`, baseline `1812`)
- **Batch**: `5700-RT1` (`CERT-10100-101` .. `CERT-10100-118`, 18 records: 6 post-1930 baselines + 12 pre-1931 archival records)
- **Auditor Agent**: `gemini-redteam-slum`
- **Audit Date**: `2026-12-05`
- **Operating Protocol**: Strict Blind Independence (`Proposer != Judge`; zero Pass 1 prose/verdict/plate access; zero Drive searches; zero Connected App / HTTP `POST` mutations)

## 1. Executive Summary & Verdict Counts

All 18 candidate records in slice `CERT-10100-101..118` were audited independently from scratch against live dictionary endpoints (`oed.com`, `greensdictofslang.com`, `etymonline.com`, `merriam-webster.com`) and raw high-resolution archival scans (Internet Archive, Old Bailey Proceedings / DHI Sheffield, Library of Congress Chronicling America IIIF/JSON, and Wikimedia Commons / Digital Library of India). Twelve brand-new `2400x1650` RGB WebP 3-panel proof plates (`CERT-10100-107.webp` .. `CERT-10100-118.webp`, total `3,702,138` bytes) were rendered from primary scans and visually inspected.

| Verdict | Count | Record IDs |
| :--- | :---: | :--- |
| `CONFIRMED` | **6** | `CERT-10100-101`, `CERT-10100-102`, `CERT-10100-103`, `CERT-10100-106`, `CERT-10100-108`, `CERT-10100-112` |
| `REMEDIATED_AND_CONFIRMED` | **12** | `CERT-10100-104`, `CERT-10100-105`, `CERT-10100-107`, `CERT-10100-109`, `CERT-10100-110`, `CERT-10100-111`, `CERT-10100-113`, `CERT-10100-114`, `CERT-10100-115`, `CERT-10100-116`, `CERT-10100-117`, `CERT-10100-118` |
| `REJECTED` / `DEMOTED` | **0** | None |

## 2. DRAgNEt Trap A–D Verification Synthesis

1. **Trap A (Catalog/Reprint/Serial-Wrapper Dating)**:
   - `CERT-10100-109` (Higginson's October 2, 1885 *Science* diplomatic transcription of Thomas Mount's May 1791 Newport flash glossary) is strictly kept at `publication_year: 1885` (`sort_date: "1885-10-02"`, `record_type: "contextual_evidence"`), and `source_publication` was refined to note Higginson's explicit statement on p. 284 that D. B. Updike's Newport pamphlet copy lacked its title page.
   - `CERT-10100-111` and `CERT-10100-112` (James Hardy Vaux, *Memoirs*, Vol. II) are anchored to the verified 1819 W. Clowes London title page (`leaf n4`, reviewed March 13, 1819) rather than the July 5, 1812 Newcastle manuscript dedication (`leaf n161`).
   - `CERT-10100-116` (*Real Life in London*, Vol. I, 1821) was refined from Pass 1's unverified `May 19, 1821` frontispiece claim and later-issue `Warwick Lane` address to the actual 1st-edition `Paternoster-Row` letterpress title (`leaf n14`) and `May 26` engraved pictorial title (`leaf n12`, `sort_date: "1821-05-26"`).
   - `CERT-10100-118` (*The English Spy*, Vol. II, 1826) is anchored to the verified 1826 bound-volume title page (`PDF p. 5`) rather than its 1825 serial issue wrapper.
2. **Trap B (Dirty OCR, Silent Normalization & Confabulation)**:
   - **Critical textual confabulation caught (`CERT-10100-114`)**: On p. 274 (`leaf n333`, l. 8) of Pierce Egan's *Life in London* (1821), Pass 1 wrote `visit the cock and dog pits ; lounge in the parks` — a phrase absent from p. 274. Primary ink reads `visit the cock and dog pits ; spend a few interesting moments at gaffing ;⁴`.
   - **Hallucinated long-`ſ` in round-`s` glossary font (`CERT-10100-110`)**: In Henry Tufts's *Narrative* (1807, p. 316, `316.JPG`), Samuel Bragg set the two-column glossary body in a round-`s` font despite long `ſ` in the italic heading (`Flaſh`). Pass 1's `a falſe key` and `a priſoner` were corrected to printed `a false key` and `a prisoner`.
   - **Dropped long-`ſ` in 1718 cant glossary (`CERT-10100-107`)**: On p. `(19)` (`leaf n18`) of Hitchin's *Regulator* (1718), Pass 1 silently modernized `all is ſafe.` to `all is safe.` while preserving long `ſ` elsewhere.
   - **Copperplate engraving transcription errors (`CERT-10100-115`)**: Upright 4x zoom of leaf `n432` revealed `Drawn & Eng.d by I. R & G. Cruickshank.` (period before superscript `d`, no period after `R`, and surname spelled `Cruickshank.` with `ck`, not `Engd. by I. R. & G. Cruikshank.`).
   - **Newspaper compositor typo, unclosed epigraph quote & NDNP batch ID (`CERT-10100-117`)**: On *The Wilmingtonian.* (April 8, 1824, `sp=3`, col. 1), the printed credit line reads `From the New York Advocata.` (`-a.` typo), the Shakespeare epigraph `What is't you do ?` has no closing quotation mark in the printed ink, the April 8, 1824 masthead is `The Wilmingtonian.` alone (not *The Wilmingtonian, and Delaware Advertiser*), and the LoC NDNP IIIF service is `service:ndnp:deu:batch_deu_kedavra_ver01:data:sn88053079:00271740244:1824040801:0146` (replacing Pass 1's nonexistent `batch_deu_kaiser_ver01` / `0027955723A`).
3. **Trap C (Homograph & Semantic Stratification)**:
   - Preserves clean philological separation across five early strata: (i) transitive burglary cant verb `To ſlum the Ken` (1718, `CERT-10100-107`); (ii) colloquial/vernacular `ſlum` 'slumber' (1782, `CERT-10100-108`); (iii) enclosed-space cant `slum` 'prison cell / room / back entrance' ([1791]/1885 `CERT-10100-109`, contrasted with 1807 `Qua` negative control `CERT-10100-110`, and 1812/1819 Vaux `CERT-10100-111..112`); (iv) discursive/fraudulent cant `slum` 'bother / racket / gammon' (1812/1819 `CERT-10100-112`, 1820 `CERT-10100-113`, 1821 `CERT-10100-116`); and (v) metropolitan topographical plural `back-slums` / `Back Slums` (1821 `CERT-10100-114..115`) truncating to standalone plural `slums` / `Slums` by April 8, 1824 (`CERT-10100-117`) and 1825/1826 (`CERT-10100-118`).
4. **Trap D (Rights & Public-Domain Hosting Gate)**:
   - All 6 post-1930 records (`CERT-10100-101..106`) carry `hosted_path: null` and `rights_status: "post_1930_external_link_only"`. All 12 pre-1931 records (`CERT-10100-107..118`, published `1718`–`1885 <= 1930`) carry `rights_status: "us_public_domain_pre_1931"` and newly rendered `2400x1650` RGB WebP proof plates.

## 3. Itemized Audit & Remediation Ledger (`CERT-10100-101..118`)

- **`CERT-10100-101` (`CONFIRMED`)**: OED Online `slum, n.²` (2026). Live factsheet & entry-history wording verified verbatim.
- **`CERT-10100-102` (`CONFIRMED`)**: Philip Durkin, OED Word Stories essay (July 2023). All six excerpted passages verified verbatim.
- **`CERT-10100-103` (`CONFIRMED`)**: OED Online `slum, v.¹` (2025). Live factsheet & entry-history wording verified verbatim.
- **`CERT-10100-104` (`REMEDIATED_AND_CONFIRMED`)**: Green's Dictionary of Slang `slum, n.¹` (`oidewly`).
  - *Before*: `"slum n. 1 [...] 1. (UK Und.) a room; usu. defined by a descriptive n. [...] 1791 [US] 'Flash Lang.' in Confessions of Thomas Mount 19: Knocked down upon the slum, a place of confinement. [...] [? SE slumber]"`
  - *After*: `"slum n.¹ [? SE slumber] 1. (UK Und.) a room; usu. defined by a descriptive n. [...] 1791 [US] ‘Flash Lang.’ in Confessions of Thomas Mount 19: Knocked down upon the slum, a place of confinement."` (restored transposed etymology bracket `[? SE slumber]` to its true DOM position before sense 1; normalized `n.¹` and curly single quotes in `source_publication`, `page_and_column`, and `verbatim_quote`).
- **`CERT-10100-105` (`REMEDIATED_AND_CONFIRMED`)**: Etymonline `slum`.
  - *Before*: `"slum(n.) ... slum(v.) ..."`
  - *After*: `"slum (n.) ... slum (v.) ..."` (restored headword space before `(n.)` and `(v.)` per live DOM `<span class="pl-2">(n.)</span>`).
- **`CERT-10100-106` (`CONFIRMED`)**: Merriam-Webster Online `slum` (November 17, 2026). Definitions, inflections, and First Known Use dates (1825 noun; 1884 verb) verified verbatim.
- **`CERT-10100-107` (`REMEDIATED_AND_CONFIRMED`)**: [Charles Hitchin], *The Regulator* (1718), p. `(19)`, sig. `C 2`.
  - *Before*: `verbatim_quote` had `"All's Boman, alias all is safe."`; `source_publication` had `"amongst the Thieves, &c."`.
  - *After*: Restored printed long `ſ` in `"All's Boman, alias all is ſafe."` (`leaf n18`); corrected 1718 recto title-page subtitle (`leaf n0`) to `"Also An Account of all the Flash Words now in Vogue amongſt the Thieves, with an Explanation of each Word."` and added explicit leaf anchors in `page_and_column`.
- **`CERT-10100-108` (`CONFIRMED`)**: *Whole Proceedings... Old Bailey*, July 3, 1782 (`178207030004.gif`), p. `[452]`, sig. `[5Y1v]`. Every letter, long `ſ`, italicization, and spaced semicolon verified against `0001.gif`, `0003.gif`, and `0004.gif`.
- **`CERT-10100-109` (`REMEDIATED_AND_CONFIRMED`)**: T. W. Higginson, *Science* Vol. VI, No. 139 (October 2, 1885), p. 285, col. 1 (`leaf n4`).
  - *Before*: `"Turnips . . . . . . .  Acquitted. / Naptatees . . . . . .  A man to be flogged."` (7 and 6 leader dots).
  - *After*: `"Turnips . . . . . . . .  Acquitted. / Naptatees . . . . . . .  A man to be flogged."` (8 and 7 leader dots per zoomed page ink); documented Higginson's title-page-wanting Newport copy (`p. 284, leaf n3`) and letter opening (`p. 283, col. 2, leaf n2`).
- **`CERT-10100-110` (`REMEDIATED_AND_CONFIRMED`)**: Henry Tufts, *Narrative* (Dover, N.H., 1807), p. 316, col. 1 (`316.JPG` = `leaf n314`).
  - *Before*: `"Dub  a falſe key ... Drag  a priſoner"`; `page_and_column` `"sig. [2C2v]–[2C3r]"`.
  - *After*: `"Dub  a false key ... Drag  a prisoner"` (round `s` in glossary font on `316.JPG`); updated `page_and_column` to record explicitly printed signature `'C c 2'` on p. 317 (`317.JPG`) and 1807 title page on `001.JPG`.
- **`CERT-10100-111` (`REMEDIATED_AND_CONFIRMED`)**: James Hardy Vaux, *Memoirs*, Vol. II (1819), p. 154 (`leaf n163`), `BACK-SLUM`.
  - *Before*: `"by the back-door; or,"` (missing printed space before semicolon) and dateline `"Newcastle, New South Wales, 5th July, 1812"`.
  - *After*: Restored `"by the back-door ; or,"` and curly apostrophes (`we ’ll`, `’em`), added printed `'H 4'` signature on p. `[151]` (`leaf n160`), and quoted exact p. 152 dateline (`'Newcastle, 5th July, 1812.'`).
- **`CERT-10100-112` (`CONFIRMED`)**: James Hardy Vaux, *Memoirs*, Vol. II (1819), p. 206 (`leaf n215`), `SLUM`. Verified 100% verbatim (`SLUM, a room. / SLUM. See RACKET and LODGING-SLUM.`) with `[K7v]` collation confirmed from p. 193 (`leaf n202`, `VOL. II.  K`).
- **`CERT-10100-113` (`REMEDIATED_AND_CONFIRMED`)**: *Jack Randall's Diary* (1820), Canto II, p. 22 (`leaf n35`).
  - *Before*: `page_and_column` `"l. 4 & fn. *"`.
  - *After*: Corrected line count on p. 22 to `"l. 5 & fn. *"` and added title-verso J. Brettell colophon (`leaf n9`).
- **`CERT-10100-114` (`REMEDIATED_AND_CONFIRMED`)**: Pierce Egan, *Life in London* (1821), Book II, Ch. V, p. 274 (`leaf n333`).
  - *Before*: `"... stroll through the back-slums;³ visit the cock and dog pits ; lounge in the parks [...] ³ Low, unfrequented parts of the town."`
  - *After*: Replaced confabulated `"lounge in the parks"` with actual printed l. 8 text `"spend a few interesting moments at gaffing ;⁴"` and restored thin space in `"back-slums ;³"`.
- **`CERT-10100-115` (`REMEDIATED_AND_CONFIRMED`)**: Egan & Cruikshank, *Life in London* (1821), aquatint plate (`leaf n432`) facing p. 346 (`leaf n431`).
  - *Before*: `"Drawn & Engd. by I. R. & G. Cruikshank."`
  - *After*: `"Drawn & Eng.d by I. R & G. Cruickshank."` (three copperplate engraving fixes verified at 4x zoom).
- **`CERT-10100-116` (`REMEDIATED_AND_CONFIRMED`)**: *Real Life in London*, Vol. I (1821), Ch. VII, p. 131 (`leaf n160`), `rum slum`.
  - *Before*: `source_publication` had `"Oxford Arms Passage, Warwick Lane [engraved frontispiece: May 19, 1821]"`; `sort_date` `"1821-01-01"`; `page_and_column` `"l. 16 & fn. ||"`.
  - *After*: Corrected to 1st-ed. letterpress title `"Oxford Arms Passage, Paternoster-Row"` (`leaf n14`), engraved pictorial title `"May 26"` (`leaf n12`, `sort_date: "1821-05-26"`), and exact p. 131 line number `"l. 14 & fn. ||"`.
- **`CERT-10100-117` (`REMEDIATED_AND_CONFIRMED`)**: *The Wilmingtonian.* (Wilmington, Del.), Vol. I, No. 30 (April 8, 1824), `[p. 3]` (`sp=3`), col. 1.
  - *Before*: Title `"The Wilmingtonian, and Delaware Advertiser"`; credit `"From the New York Advocate."`; epigraph `"What is’t you do?”  SHAKES."`; archive `"storage-services:service:ndnp:deu:batch_deu_kaiser_ver01:data:sn88053079:0027955723A:1824040801:0146"`.
  - *After*: Corrected printed masthead to `"The Wilmingtonian."`; restored compositor credit typo `"From the New York Advocata."`; removed unprinted closing quote after `"What is't you do ?"` and completed sentence to `"enough of the blunt."`; corrected NDNP IIIF service to `"service:ndnp:deu:batch_deu_kedavra_ver01:data:sn88053079:00271740244:1824040801:0146"`.
- **`CERT-10100-118` (`REMEDIATED_AND_CONFIRMED`)**: 'Bernard Blackmantle' [C. M. Westmacott], *The English Spy*, Vol. II (1826), p. 129 (`PDF p. 167`), `Slums`.
  - *Before*: `source_publication` `"Eccentric, and Notorious"`; `page_and_column` `"stanza 2, l. 6"`.
  - *After*: Corrected Vol. II title-page punctuation (`PDF p. 5`) to `"Eccentric and Notorious"` (contrasted with Vol. I `dli.granth.35844` `PDF p. 7`), verified colophon on `PDF p. 484`, and disambiguated locus to `"stanza 2, l. 2 [overall verse l. 6]"`.

## 4. Pre-1931 Proof-Plate Manifest (`2400x1650` RGB WebP)

| Citation ID | Package Path | Hosted Path | Year | Spec | Size (Bytes) | SHA-256 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `CERT-10100-107` | `scans/CERT-10100-107.webp` | `/scans/slum/CERT-10100-107.b6787aaa1fb770328c98b48ced9b63cd399d2761fb30150f2d22feba885847eb.webp` | 1718 | `2400x1650` `RGB` | 327,546 | `b6787aaa1fb770328c98b48ced9b63cd399d2761fb30150f2d22feba885847eb` |
| `CERT-10100-108` | `scans/CERT-10100-108.webp` | `/scans/slum/CERT-10100-108.5a9d4891fd3bb5cad31da89c0bde331a93413da32dced14e6f5360ce505bd318.webp` | 1782 | `2400x1650` `RGB` | 390,544 | `5a9d4891fd3bb5cad31da89c0bde331a93413da32dced14e6f5360ce505bd318` |
| `CERT-10100-109` | `scans/CERT-10100-109.webp` | `/scans/slum/CERT-10100-109.bf97d6f9da32480073315813e05d3ebe4181c39b63bf4c505c127c8a4e8b19b0.webp` | 1885 | `2400x1650` `RGB` | 448,494 | `bf97d6f9da32480073315813e05d3ebe4181c39b63bf4c505c127c8a4e8b19b0` |
| `CERT-10100-110` | `scans/CERT-10100-110.webp` | `/scans/slum/CERT-10100-110.d38fea4c6ccb9bc6182cb2621858dbc4bdc324c74b7f65b15cf6cc72803e7be0.webp` | 1807 | `2400x1650` `RGB` | 215,008 | `d38fea4c6ccb9bc6182cb2621858dbc4bdc324c74b7f65b15cf6cc72803e7be0` |
| `CERT-10100-111` | `scans/CERT-10100-111.webp` | `/scans/slum/CERT-10100-111.db9255262c7292a4fa043343f9cbb7cebd7cb6be1c42a80ca401261c5d102b66.webp` | 1819 | `2400x1650` `RGB` | 274,236 | `db9255262c7292a4fa043343f9cbb7cebd7cb6be1c42a80ca401261c5d102b66` |
| `CERT-10100-112` | `scans/CERT-10100-112.webp` | `/scans/slum/CERT-10100-112.f7096e6385110bd84e2518d9d1b6a5343e8e9c53ad5d6d6eb4ef9d6df9c1df71.webp` | 1819 | `2400x1650` `RGB` | 249,936 | `f7096e6385110bd84e2518d9d1b6a5343e8e9c53ad5d6d6eb4ef9d6df9c1df71` |
| `CERT-10100-113` | `scans/CERT-10100-113.webp` | `/scans/slum/CERT-10100-113.e72a3d0b1a9b77ae33224a8034c9830baa6ccc5641577b9d16b19fd62e4e2d43.webp` | 1820 | `2400x1650` `RGB` | 221,714 | `e72a3d0b1a9b77ae33224a8034c9830baa6ccc5641577b9d16b19fd62e4e2d43` |
| `CERT-10100-114` | `scans/CERT-10100-114.webp` | `/scans/slum/CERT-10100-114.42a7c25f167eccf99b98d64e0ec7975cf29d716ed50e0e7fb98f1371ddc81d90.webp` | 1821 | `2400x1650` `RGB` | 294,876 | `42a7c25f167eccf99b98d64e0ec7975cf29d716ed50e0e7fb98f1371ddc81d90` |
| `CERT-10100-115` | `scans/CERT-10100-115.webp` | `/scans/slum/CERT-10100-115.5ed8577343740732d4c4224360e9d54c84dc74aba266bc37e60e5ccfbc7f2945.webp` | 1821 | `2400x1650` `RGB` | 237,928 | `5ed8577343740732d4c4224360e9d54c84dc74aba266bc37e60e5ccfbc7f2945` |
| `CERT-10100-116` | `scans/CERT-10100-116.webp` | `/scans/slum/CERT-10100-116.3e013199bc3b56f648c4610f1ee432c3ffd078e047f8c681cd435cd8209c8aec.webp` | 1821 | `2400x1650` `RGB` | 260,914 | `3e013199bc3b56f648c4610f1ee432c3ffd078e047f8c681cd435cd8209c8aec` |
| `CERT-10100-117` | `scans/CERT-10100-117.webp` | `/scans/slum/CERT-10100-117.9b3c6dff2ba14e135aa5f09b2e686e2ee0b1d32ed2e104e6d6a3789976e9410e.webp` | 1824 | `2400x1650` `RGB` | 500,428 | `9b3c6dff2ba14e135aa5f09b2e686e2ee0b1d32ed2e104e6d6a3789976e9410e` |
| `CERT-10100-118` | `scans/CERT-10100-118.webp` | `/scans/slum/CERT-10100-118.f263b636de4c5e71b313354dcd54d95a9242ad8da26af273edd030608ac6b980.webp` | 1826 | `2400x1650` `RGB` | 280,514 | `f263b636de4c5e71b313354dcd54d95a9242ad8da26af273edd030608ac6b980` |

# DRAgNEt Pass 2 Blind Red-Team Audit Report — Batch 5700-RT2 (`slum`, `TGT-144`)

- **Target**: `slum` (`TGT-144`, `case_slug: "slum"`, Provisional Series `5700`, baseline `1812`)
- **Batch Scope**: `CERT-10100-201` through `CERT-10100-218` (18 candidate records: 3 post-1930 lexicographical baselines + 15 pre-1931 archival witnesses)
- **Red-Team Auditor**: `gemini-redteam-slum`
- **Audit Date**: `2026-12-05`
- **Operating Protocol**: Strict Blind Independence (`Proposer != Judge`; zero Pass 1 Google Drive files read or searched; zero mutating Connected App calls; zero HTTP `POST`/`PUT`/`PATCH`; fresh primary web and archival scan verification + 15 brand-new `2400x1650` RGB WebP 3-panel proof plates built from scratch).

## 1. Executive Verdict Summary

| Verdict | Count | Citation IDs |
| :--- | :---: | :--- |
| `REMEDIATED_AND_CONFIRMED` | **10** | `CERT-10100-201`, `CERT-10100-202`, `CERT-10100-203`, `CERT-10100-204`, `CERT-10100-209`, `CERT-10100-212`, `CERT-10100-214`, `CERT-10100-215`, `CERT-10100-216`, `CERT-10100-217` |
| `CONFIRMED` | **8** | `CERT-10100-205`, `CERT-10100-206`, `CERT-10100-207`, `CERT-10100-208`, `CERT-10100-210`, `CERT-10100-211`, `CERT-10100-213`, `CERT-10100-218` |
| `REJECTED` | **0** | None (all 18 witnesses verified authentic against live web / primary archival ink) |
| **Total Audited** | **18** | `verification_level: "agent_verified"` across all 18 Schema v3.0 records |

## 2. Detailed Remediations (`REMEDIATED_AND_CONFIRMED`, 10 Records)

1. **`CERT-10100-201` (English Wiktionary, s.v. "slum", revid `93723085`)**
   - **Verification**: Live MediaWiki API query (`pageid: 223043`, `revid: 93723085`, `2026-10-19T11:07:30Z`) and live full-page browse.
   - **Remediations**: Replaced four Pass 1 editorial bracketed summaries (`[quoting 1855 Household Words 'slums behind Battlebridge']`, `[1956]`, `[ref. 1873 Hotten]`, `[1820 Jack Randall's Diary]`) and omitted transitivity/register labels (`(intransitive)`, `(UK, obsolete, slang)`) in `verbatim_quote` with exact verbatim text and standard `[...]` ellipses from revision `93723085` (preserving Wiktionary's secondary quotation `And this, without more slum began`). Applied canonical post-1930 `scan` object.

2. **`CERT-10100-202` (Green's Dictionary of Slang Online, s.v. "slum, v.3", `blu5ely`)**
   - **Verification**: Live search and full-page browse of `https://greensdictofslang.com/entry/blu5ely`.
   - **Remediations**:
     - Expanded `page_and_column` from `"Online entry blu5ely, Senses 1–2"` to `"Online entry blu5ely, Senses 1–3"` (the published entry has three numbered senses, including figurative Sense 3 attested 1926–2023).
     - Updated `attested_form` (`do the slums` -> `slum it` / verbatim `do de slums`).
     - Replaced silent definitional omissions in Senses 1–2 (`poss. with an eye on 'immoral pursuits', also as do the slums; thus slumming` and `but secure in the knowledge that one's real life is elsewhere ... for personal reasons, e.g. political support or`) and editorial bracketed summaries in `verbatim_quote` with exact verbatim text + `[...]` across Senses 1–3.

3. **`CERT-10100-203` (Green's Dictionary of Slang Online, s.v. "slum, v.2", `ckbowqi`)**
   - **Verification**: Live search and full-page browse of `https://greensdictofslang.com/entry/ckbowqi`.
   - **Remediations**:
     - Expanded `page_and_column` from `"Online entry ckbowqi, Senses 1–4 & Phrases"` to `"Online entry ckbowqi, Senses 1–7 & Phrases"` (the published entry has seven numbered senses plus sub-entry `slum the gorger (v.)` Senses 1–2).
     - Added `slum the gorger` to `attested_form`.
     - Replaced editorial bracketed summaries (including silent normalization `G.W.M. Reynolds` where Green prints `G.M.W. Reynolds`) with exact verbatim text and `[...]` ellipses.

4. **`CERT-10100-204` (1823 Pierce Egan, *Grose's Classical Dictionary of the Vulgar Tongue*, sig. `[O4r]`, leaf `n268`)**
   - **Verification**: Raw Internet Archive scans (`groseeganvulgartongue` leaves `n8`, `n14`, `n33`, `n262`, `n268`).
   - **Remediations**:
     - **Trap A Sort-Date Alignment**: Changed `sort_date` from `"1822-12-01"` to `"1823-01-01"` so chronological sorting aligns strictly with the 1823 title-leaf imprint (`publication_year: 1823`) rather than backsliding into 1822 via the pre-publication editorial preface date; clarified `date_display` as `"1823 [Editor's Preface dated December 1, 1822]"`.
     - **Preface Leaf & Pagination Fix**: Corrected `page_and_column` from `"Preface p. [viii] leaf n14 dated Dec. 1, 1822"` (leaf `n14` is actually `p. ix` of Francis Grose's 1785 First Edition Preface) to `"Editor's Preface ['PREFACE TO THE THIRD EDITION.'] p. xxviii leaf n33 dated December 1, 1822"`.

5. **`CERT-10100-209` (1838 Charles Dickens, *Oliver Twist*, 1st 3-vol. ed., 2nd issue, Vol. I, pp. 129–130 — Negative Literary Control)**
   - **Verification**: Raw BYU Internet Archive scans (`olivertwist18381dick` leaves `n8`, `n9`, `n136`, `n144`, `n145`) plus full-text negative-control sweep across Vol. I (393,951 chars: `0` `slum*` tokens), Vol. II (`olivertwist18382dick`: only `slumbers`/`slumbered`), and complete three-volume text (`0` tokens of `slum`/`slums`).
   - **Remediations**:
     - **Issue / Cancel-Title Accuracy**: Updated `source_publication` because the digitized BYU witness (`olivertwist18381dick`, leaf `n8`) is the November 1838 **second-issue cancel title** (`OLIVER TWIST. BY CHARLES DICKENS. AUTHOR OF "THE PICKWICK PAPERS."`), omitting `'Boz'` and `; or, The Parish Boy's Progress`, with Samuel Bentley's printer imprint on verso leaf `n9`.
     - **Cross-Page Quote Span**: Updated `page_and_column` from `"p. 130, sig. [G5v] (BookReader leaf n145)"` to `"pp. 129–130, sig. G5r–[G5v] (BookReader leaves n144–n145)"` because the opening six words of `verbatim_quote` (`Oliver was just considering whether he`) stand on the bottom line of `p. 129` (`leaf n144`, signed `G 5`). Both leaves are shown in Panel C of `CERT-10100-209.webp`.

6. **`CERT-10100-212` (April 1849 [Rev. Thomas Beames], "The Rookeries of London," *The Anglo-Saxon*, Vol. I, Part II, `[p. 65]` — Negative Sociological Control)**
   - **Verification**: Raw NYPL Internet Archive scans (`anglosaxon00unkngoog` leaves `n9`, `n47`, `n49`, `n103`, `n113`–`n130`) plus full-volume 1,869,590-character OCR sweep confirming `0` tokens of `slum`/`slums` (all 7 `slum*` matches are forms of `slumber`).
   - **Remediations**:
     - **Quarterly Part & Publication Date Fix**: Corrected `Vol. I, Part IV` (`October 1849`, `sort_date: "1849-10-31"`) to **`Vol. I, Part II`** (**April 1849** Easter quarterly issue, `sort_date: "1849-04-30"`). Gathering signature `VOL. I.—PART II. E` on `p. 57` (`leaf n103`), Part II's separate title page (`leaf n47`), and Part II's Table of Contents (`leaf n49`, opening with `"An Easter Offering"`) prove that `leaf n113` (`[p. 65]`) is in **Part II** (continued in Part III, `pp. 37–54`, July 1849; Part IV contains no `"Rookeries of London"` installment at all).
     - **Page/Leaf Span Fix**: Corrected `page_and_column` from `"whole pp. 65–120 = leaves n113–n168"` (leaves `n138–n168` actually contain `"Christendom"` and `"Old England"`) to `"Part II installment [p. 65]–p. 82 = leaves n113–n130; Part II title leaf n47; collective Vol. I title leaf n9"`.

7. **`CERT-10100-214` (June 22, 1854 *The Litchfield Enquirer*, `[p. 1]`, col. 3 [of 6], `"SLANG."`)**
   - **Verification**: Full-resolution Library of Congress Chronicling America IIIF scan (`5091x7338`, `sn84020071/1854-06-22/ed-1/?sp=1`).
   - **Remediations**:
     - **Trap B Primary-Ink Spelling Restoration**: Restored the newspaper typesetter's actual hyphenated ink spelling **`domicilitated`** (`in the slums and stables, quite domicili- / tated in the parlor.`), which Pass 1 had silently normalized to `domiciliated`.
     - **Headline Quotation Marks**: Corrected nested `"'SLANG.'"` to actual headline ink `"SLANG."` in `source_publication` and `page_and_column`.
     - **Complete Verbatim Sentence**: Replaced unbracketed mid-clause `strangers...` (where the scan prints `strangers,`) with the complete sentence verbatim from column 3 (`...that were born in the obscene purlieus of low night cellars, and form the standard vocabulary of such as frequent them.`).

8. **`CERT-10100-215` (1859 [c. 1877 R. Worthington stereotype reissue] George W. Matsell, *Vocabulum; or, The Rogue's Lexicon*, p. 81, leaf `n96`)**
   - **Verification**: Raw Cornell Internet Archive scans (`cu31924073798740` leaves `n10`, `n11`, `n15`, `n96`, `n145`–`n148`).
   - **Trap A Audit & Remediations**:
     - Confirmed that Cornell witness `cu31924073798740` is an unaltered stereotype reissue (`vi, [7]–130 pp.`, identical in pagination to the dated 1859 first impression) bearing a sine-anno title leaf (`n10`, `masthead_year: null`), the 1859 SDNY copyright notice on verso leaf `n11`, `'New-York, 1859.'` at the close of Preface `p. vi` (`leaf n15`), and a bound-in **3-page** R. Worthington (750 Broadway) `NEW BOOKS` catalogue (`leaves n146–n148`, internally datable to **1877** via Tennyson's *Harold*, Buchanan's *The Shadow of the Sword*, and Russell's *Tour of the Prince of Wales in India*).
     - Corrected `page_and_column` rear-catalogue span from `"leaves n146–n147"` to `"leaves n146–n148"` and added `"Preface p. vi leaf n15 dated 'New-York, 1859.'"`.
     - Removed unprinted quotation marks around `National Police Gazette` in `source_publication` to match title leaf `n10`.
     - Replaced unattested `"May 1859"` (`sort_date: "1859-05-31"`) with witness-grounded `sort_date: "1859-12-31"` and `date_display: "1859 [SDNY copyright & Preface dated 1859; c. 1877 R. Worthington stereotype reissue]"`.

9. **`CERT-10100-216` (June 1, 1864 [John Camden Hotten], *The Slang Dictionary*, p. 236, sig. `[P6v]`, leaf `n269`)**
   - **Verification**: Raw Library of Congress Internet Archive scans (`slangdictionary00hott` leaves `n12`, `n19`, `n258`, `n269`).
   - **Remediations**:
     - Removed unprinted part-of-speech tag `, v.` from `attested_form` (`"SLUM / BACK SLUM / Westminster SLUMS / SLUM THE GORGER / SLUMMING"`), as Hotten `p. 236` prints bare `SLUM, to saunter about...` without `v.`.
     - Restored the omitted sixth `SLUM` entry on `p. 236` (`SLUM, a letter.—Prison Cant.`) printed in the lower Prison Cant addendum block immediately above `SLUMMING, passing bad money.`, and preserved line-break spacing before `—Cambridge University Slang.`.

10. **`CERT-10100-217` (January 12, 1884 *Punch, or the London Charivari*, Vol. LXXXVI, No. 2218, p. 18, leaf `n7`)**
    - **Verification**: Raw Internet Archive microfilm scans (`sim_punch_1884-01-12_86_2218` leaves `n0`, `n7`).
    - **Remediations**:
      - Corrected uppercase `(NÉE VERE DE VERE)` in `verbatim_quote` to match the actual lowercase italic `(née VERE DE VERE)` in Du Maurier's caption.
      - Restored the omitted stanza line `As goes sniffin' round in the slums, to the jolly disgust of the residents;` from `"The Bitter Cry of Bumbledom"` (`p. 18`, col. 1) so that lowercase `slums` in `attested_form` is directly substantiated in `verbatim_quote` alongside capitalized `Slums`.

## 3. Unmodified Confirmations (`CONFIRMED`, 8 Records)

- **`CERT-10100-205` (May 1823 'Jon Bee' [John Badcock], *Slang: A Dictionary of the Turf...*, p. 161, sig. `[H9r]`, leaf `n159`)**: Title leaf `n7` (`1823.`), Preface `p. iv` (`leaf n10`, `(May 1823)`), gathering `H` (`p. 145` signed `H`, `p. 153` signed `H 5` -> `p. 161` = `[H9r]`), and every single quote mark, semicolon, dash, apostrophe, and `[slummily]` bracket verified exact.
- **`CERT-10100-206` (January 1827 *Robins's London and Dublin Magazine*, p. 84, sig. `[M2v]`, leaf `n85`)**: Masthead `leaf n0` (`JANUARY, 1827.`, `VOL. I. B`), `p. 81` (`leaf n82`, `VOL. I. M` -> `p. 84` = `[M2v]`), and italicized *back slums* passage verified word-for-word.
- **`CERT-10100-207` (1829 John Mactaggart, *Three Years in Canada*, Vol. II, p. 325, sig. `[P7r]`, leaf `n336`)**: Title leaf `n6` (`1829.`), `p. 313` (`P`) & `p. 321` (`P 5`) -> `p. 325` = `[P7r]`, and *slums of Holborn* passage verified word-for-word.
- **`CERT-10100-208` (August 1838 *Fraser's Magazine*, Vol. XVIII, No. CIV, p. 173, col. 2, leaf `n50`)**: Issue wrapper `n0` (`AUGUST, 1838.`), vol. title `n2`, and `slums of Paris` dialogue verified character-for-character.
- **`CERT-10100-210` (1859 'Ducange Anglicus', *The Vulgar Tongue*, 2nd ed., p. 32, sig. `[C8v]`, leaf `n40`)**: Title leaf `n5` (`1859.`), source-key leaf `n9` (`*` = Brandon 1839, unmarked = 1856–57, `†` = 1858–59), gathering `C` (`p. 17` = `C1r` -> `p. 32` = `[C8v]`), and all four `SLUM`/`SLUMMING` entries (`†` and `*` symbols, italics, `April 2, 1859`) verified exact.
- **`CERT-10100-211` (1848 *Sinks of London Laid Open*, p. 96, col. 1, leaf `n105`)**: Luminance-normalized title leaf `n10` (`J. Duncombe, 1848`) and `FLASH DIRECTORY` `p. 96` (`Abram, to sham, to slum, to pretend sickness`) verified exact.
- **`CERT-10100-213` ([Nov.] 1850 Cardinal Nicholas Wiseman, *An Appeal to the Reason and Good Feeling...*, p. 30, leaf `n35`)**: Title leaf `n6` (`1850.`), colophon `p. 32` (`leaf n37`, Cox & Wyman), Section VI opening `p. 29` (`leaf n34`), and `lanes and courts, and alleys and slums` passage on `p. 30` verified exact.
- **`CERT-10100-218` (September 14, 1884 *The New-York Times*, Vol. XXXIII, No. 10,305, p. 4, col. 5 [of 7], leaf `n3`)**: Front-page masthead `n0`, 7-column layout on `p. 4` (`leaf n3`), three-deck headline, lead metalinguistic gloss of `"Slumming"`, and Five Points `slummers` sentence verified exact.

## 4. Pre-1931 WebP Proof Plate Manifest (15 Plates, `2400x1650` RGB)

| Citation ID | Pub. Year | Archive Path | Hosted Path | Format | Bytes | SHA-256 |
| :--- | :---: | :--- | :--- | :---: | ---: | :--- |
| `CERT-10100-204` | 1823 | `scans/CERT-10100-204.webp` | `/scans/slum/CERT-10100-204.caa002694522b64415d0628042cfa6a4db07222c9fdbcc27714dc24a8df5903a.webp` | 2400x1650 RGB | 262,336 | `caa002694522b64415d0628042cfa6a4db07222c9fdbcc27714dc24a8df5903a` |
| `CERT-10100-205` | 1823 | `scans/CERT-10100-205.webp` | `/scans/slum/CERT-10100-205.a882d33294d9cdd3f6b13e4c9539a2415e16eb7ed22e194e21e88f07eef4bda4.webp` | 2400x1650 RGB | 466,426 | `a882d33294d9cdd3f6b13e4c9539a2415e16eb7ed22e194e21e88f07eef4bda4` |
| `CERT-10100-206` | 1827 | `scans/CERT-10100-206.webp` | `/scans/slum/CERT-10100-206.33e5c2f89616f894dd5d0c3a70f021994a5e8bb87a4e708746e289f5ae347600.webp` | 2400x1650 RGB | 344,906 | `33e5c2f89616f894dd5d0c3a70f021994a5e8bb87a4e708746e289f5ae347600` |
| `CERT-10100-207` | 1829 | `scans/CERT-10100-207.webp` | `/scans/slum/CERT-10100-207.f8e80ec73c8df9544f57a07edfb1ea2295ad6acdcaecd7c6e096ad34fe04e529.webp` | 2400x1650 RGB | 200,546 | `f8e80ec73c8df9544f57a07edfb1ea2295ad6acdcaecd7c6e096ad34fe04e529` |
| `CERT-10100-208` | 1838 | `scans/CERT-10100-208.webp` | `/scans/slum/CERT-10100-208.e3f0f447789ced411ce1e8885b06beaa80df355ee54468506c9bde53ca828316.webp` | 2400x1650 RGB | 238,826 | `e3f0f447789ced411ce1e8885b06beaa80df355ee54468506c9bde53ca828316` |
| `CERT-10100-209` | 1838 | `scans/CERT-10100-209.webp` | `/scans/slum/CERT-10100-209.216f3f6e44fd784fff09285b7721ec72e303fa865ff97741e1f74484d2b5c7a5.webp` | 2400x1650 RGB | 205,610 | `216f3f6e44fd784fff09285b7721ec72e303fa865ff97741e1f74484d2b5c7a5` |
| `CERT-10100-210` | 1859 | `scans/CERT-10100-210.webp` | `/scans/slum/CERT-10100-210.af07c2496e32fdb9ffbf2a62530cfa6503fe063c262908bb342ba56a8a140f13.webp` | 2400x1650 RGB | 251,452 | `af07c2496e32fdb9ffbf2a62530cfa6503fe063c262908bb342ba56a8a140f13` |
| `CERT-10100-211` | 1848 | `scans/CERT-10100-211.webp` | `/scans/slum/CERT-10100-211.1cd2849b000964c8ea1882ab345b7646225f06a183b5f9233af9281a53476853.webp` | 2400x1650 RGB | 183,952 | `1cd2849b000964c8ea1882ab345b7646225f06a183b5f9233af9281a53476853` |
| `CERT-10100-212` | 1849 | `scans/CERT-10100-212.webp` | `/scans/slum/CERT-10100-212.5bb58623cd16afd58b6ed8805ce464deadbd1bfcb853fe3fc19565647d6cf4e7.webp` | 2400x1650 RGB | 271,692 | `5bb58623cd16afd58b6ed8805ce464deadbd1bfcb853fe3fc19565647d6cf4e7` |
| `CERT-10100-213` | 1850 | `scans/CERT-10100-213.webp` | `/scans/slum/CERT-10100-213.2bdfe7a8e6d87e69b91a41b00c61cbe044f4931b9fb76ab5bde2df6e8a176e61.webp` | 2400x1650 RGB | 414,688 | `2bdfe7a8e6d87e69b91a41b00c61cbe044f4931b9fb76ab5bde2df6e8a176e61` |
| `CERT-10100-214` | 1854 | `scans/CERT-10100-214.webp` | `/scans/slum/CERT-10100-214.0b6393708044b410eabb52bd896f0a346444b47ead8e2cbc9cbd7109a9515b88.webp` | 2400x1650 RGB | 716,374 | `0b6393708044b410eabb52bd896f0a346444b47ead8e2cbc9cbd7109a9515b88` |
| `CERT-10100-215` | 1859 | `scans/CERT-10100-215.webp` | `/scans/slum/CERT-10100-215.c1c48eb1cdb2cd9ed27ac3f286f8c4b790f1d66458b4f6bb8e8fed9989b1b99b.webp` | 2400x1650 RGB | 191,782 | `c1c48eb1cdb2cd9ed27ac3f286f8c4b790f1d66458b4f6bb8e8fed9989b1b99b` |
| `CERT-10100-216` | 1864 | `scans/CERT-10100-216.webp` | `/scans/slum/CERT-10100-216.6fbb3c9df8f10ec326225140b6f7c4c09c6ed6255286033b7df563c25497d122.webp` | 2400x1650 RGB | 221,254 | `6fbb3c9df8f10ec326225140b6f7c4c09c6ed6255286033b7df563c25497d122` |
| `CERT-10100-217` | 1884 | `scans/CERT-10100-217.webp` | `/scans/slum/CERT-10100-217.e9db2422f2fcf073b8f65ea2733671631e026f370fd83e8674e6dda75147fbaf.webp` | 2400x1650 RGB | 324,964 | `e9db2422f2fcf073b8f65ea2733671631e026f370fd83e8674e6dda75147fbaf` |
| `CERT-10100-218` | 1884 | `scans/CERT-10100-218.webp` | `/scans/slum/CERT-10100-218.60f690976cead258c2f5230551d9127507c4b5cd4eb1fb5d972336e8699e41e3.webp` | 2400x1650 RGB | 578,670 | `60f690976cead258c2f5230551d9127507c4b5cd4eb1fb5d972336e8699e41e3` |

# DRAgNEt Pass 2 Blind Red-Team Audit Report — Batch `5700-RT3` (`TGT-144`: *slum*)

- **Target**: `slum` (`TGT-144`, `case_slug: "slum"`, Provisional Series `5700`, baseline `1812`)
- **Audit Batch**: `5700-RT3` (`CERT-10100-301` .. `CERT-10100-318`, 18 records: 3 post-1930 baselines + 15 pre-1931 archival witnesses)
- **Red-Team Auditor**: `gemini-redteam-slum` (Pass 2 Isolated Blind Judge)
- **Audit Date**: `2026-12-05`
- **Verdict Tallies**: **18 audited** — **8 `CONFIRMED`**, **10 `REMEDIATED_AND_CONFIRMED`**, **0 `REJECTED`** (including 3 primary `rejected_lead` donor/folk-etymology falsifications verified on original ink: `CERT-10100-312`, `CERT-10100-313`, `CERT-10100-318`)
- **Proof Plates Rendered**: **15 brand-new `2400x1650` RGB WebP 3-panel plates** (`CERT-10100-304.webp` .. `CERT-10100-318.webp`, all `<= 680 KB`, visually inspected in full)

## 1. Blind-Independence & Protocol Compliance Attestation

1. **Strict Blind Independence (`Proposer != Judge`)**: Zero Pass 1 dossiers, prose shards, or prior plates in Workspace storage were searched or read. Every transcription, collation signature, running header, press figure, title-page imprint, wrapper date, and etymological claim was audited strictly from the stripped 18-item candidate array against live web pages (`blog.oup.com`, `oed.com`) and freshly fetched high-resolution Internet Archive scans.
2. **Zero-POST / Read-Only Execution**: Zero mutating Etymology Hub or GCP MCP endpoints were called, and zero HTTP `POST`/`PUT`/`PATCH` requests were issued.
3. **Schema v3.0 & Guardrail Validation**: Every record in `citations.json` contains all 28 canonical Schema v3.0 fields (`verification_level: "agent_verified"`, `verified_by_agent: "gemini-redteam-slum"`), with zero decimal years, zero 4-decimal raw scores, and zero external workspace links.

## 2. Summary of All 10 Blind Red-Team Remediations

| Record ID | Short Source | Field(s) Remediated | Defect Caught on Live Web / Primary Scan | Exact Remediation Applied |
| :--- | :--- | :--- | :--- | :--- |
| `CERT-10100-301` | Liberman (OUPblog, 13 Mar 2019) | `page_and_column`, `verbatim_quote` | Cited `paras. 5-8` (para. 5 treats Jespersen's *slender*; *slum*/*slim-slam-slum* span **paras. 6-9**) and used a bare two-word snippet `"slim-slam-slum [...]"` | Updated locus to `paras. 6-9 & comment 1` and quoted full verbatim sentences from paras. 6 & 9 plus Stephen Goranson's 13 March 2019 comment |
| `CERT-10100-302` | *OED Online*, s.v. `slum, n.1` (2023/2025) | `verbatim_quote`, `page_and_column` | Candidate `verbatim_quote` contained a synthetic metadata summary rather than verbatim OED prose | Replaced with exact verbatim OED Factsheet & Entry History sentences (`There are three meanings listed...`, `slum is of uncertain origin.`, `OED's earliest evidence for slum is from 1747, in a dictionary by W. Hooson.`, July 2023 / December 2025 history) |
| `CERT-10100-303` | *OED Online*, s.v. `slum, v.2` (2023) | `verbatim_quote`, `page_and_column` | Candidate `verbatim_quote` contained a synthetic summary, and `page_and_column` called the OED1/OED2 lemma `slum, v.1` whereas OED1 (1912) and OED2 (1989) had unnumbered `Slum, v.` / `slum, v.` | Replaced `verbatim_quote` with verbatim OED Factsheet & Entry History sentences and clarified `split from OED1 1912 / OED2 1989 slum, v. [now OED3 slum, v.1]` |
| `CERT-10100-304` | B. E., *Canting Crew* ([c. 1699]) | `verbatim_quote` | Omitted printed comma after `Bullet` in `Slug` (`Bullet beat` vs ink `Bullet, beat`) on sig. `L3r` (`n156`), col. 2 | Restored exact printed punctuation `Bullet, beat` |
| `CERT-10100-306` | Johnson, *Dictionary*, Vol. II (1755) | `page_and_column` | Cited `[Vol. II title leaf n6]`, but leaf `n6` of `b30451541_0002` is a blank brown flyleaf; the red-and-black Vol. II title leaf (`MDCCLV.`) is at **`n8`** | Corrected Vol. II title leaf locus from `n6` to `n8` and built Panel A of `CERT-10100-306.webp` from true title leaf `n8` |
| `CERT-10100-307` | Grose, *Vulgar Tongue*, 1st ed. (1785) | `page_and_column` | Inspected only `n182` (`sig. Y1r`, `SLUBBER DE GULLION -> SLUR`), overlooking catchword `'SLUG,'` at bottom right of `n182` and the compositor's displaced block (`SLUG -> SLUG A BED -> SLY BOOTS`) at top of `n183` (`sig. [Y1v]`) | Audited both `n182` and `n183` (`0x SLUM` in both loci), documented the transposition in `page_and_column`, and included both crops in Panel C of `CERT-10100-307.webp` |
| `CERT-10100-312` | Smart & Crofton, *English Gypsies* (1875) | `verbatim_quote` | Dropped macron over `ā` in `schmindāna` (`schmindana`) and truncated line-end citation `Pasp., so` on p. 139 (`n166`) | Restored `Lieb., schmindāna; Mikl., i., 40` and `Pasp., so` |
| `CERT-10100-313` | Mackay, *Gaelic Etymology* (1877) | `page_and_column` | Cited **`p. 434`**, whereas collation across `n445` (`[42]8`) .. `n449` (`[43]2`) .. `n451` (`[43]4`) proves target leaf `n449` (`sig. [3G2v]`) is **`p. 432`** (left margin cropped to `'2'`, clipping initial `S` of `[S]LUM`) | Corrected page number from `p. 434` to `p. 432 [outer-left margin cropped to '2']` and documented the Cornell scan margin crop explaining `[S]LUM` |
| `CERT-10100-316` | Whitney, *Century Dict.*, Pt. XIX (1891) | `verbatim_quote` | Truncated `slum2 (slum), n.` mid-clause (`"A dirty back street of a city"`) without punctuation/ellipsis and omitted `slum2 (slum), v. i.` despite listing it in `page_and_column` | Completed `slum2, n.` main definition clause and added verbatim `slum2 (slum), v. i.` senses 1-2 |
| `CERT-10100-318` | W. M. W., *Notes and Queries* (22 Mar 1851) | `page_and_column` | Cited `Vol. III title leaf n6`, whereas `n6` is only the undated half-title (`NOTES AND QUERIES. / VOL. III.`); the full dated 1851 Vol. III title page is at **`n8`** | Updated to `Vol. III half-title leaf n6, title leaf n8` and displayed both `n8` and No. 73 masthead `n242` in Panel A of `CERT-10100-318.webp` |

## 3. Trap A–D Philological & Bibliographic Audit Findings

- **Trap A (Catalog Metadata vs. Physical Imprint / Fascicle Chronology)**:
  - `CERT-10100-310` (Wright, *EDD* Vol. V): Internet Archive metadata gives Vol. I start date `1898`, whereas bound Vol. V (`R-S`) title leaf `n6` prints `1905` (`R-S` fascicles issued `1903-1904`).
  - `CERT-10100-311` (Grimm/Heyne, *DWB* Bd. IX): Internet Archive metadata gives Vol. I date `1854`, whereas Bd. IX (*Schiefeln–Seele*) title leaf `n8` prints `1899`.
  - `CERT-10100-315` (Craigie, *OED1* Vol. IX Pt. I): Internet Archive metadata and bound half-volume title leaf `n6` print `1919`, whereas p. 247 (`sig. [31_4r]`, `n256`) was published in W. A. Craigie's fascicle *Sleep–Sniggle* (pp. 193–320) in **June 1912** (`publication_year: 1912`, `sort_date: "1912-06-01"`, `masthead_year: 1919`).
  - `CERT-10100-316` (Whitney, *Century Dictionary* Part XIX): Internet Archive metadata gives range `1889-1891` (`catalog_year: 1889`), whereas the original Part XIX front wrapper at `n0` carries `'COPYRIGHT, 1891, BY THE CENTURY CO.'` above `'DESIGN COPYRIGHT, 1889'` (`publication_year: 1891`, `masthead_year: 1891`).
- **Trap B (Dirty OCR vs. Primary Ink)**:
  - Every long-`ſ` (`alſo`, `ſlight`, `ſluice`, `ſluymeren`, `ſleep`, `naſty`, `ſlur`, `ſcandalize`, `ſome`, `Moiſture`, `ſaid`, `ſoft`, `Greaſy`), Insular Old English glyph (`ꞅlumeꞃan` in Johnson `1755`), NED phonetic vowel (`slʋm` vs `Slumber (slʋ·mbəɹ)` in OED1 `1912`), antiqua lowercase-noun orthography (`SCHLAMM, m. weicher, nasser bodensatz, koth` in Grimm `1899`), macron (`schmindāna` in Smart & Crofton `1875`), and outer-margin scan clipping (`[S]LUM` on p. `[43]2` in Mackay `1877`) was verified directly on high-resolution scan pixels.
- **Trap C & D (Homograph Disentanglement & Donor Falsification)**:
  - **Pre-1812 Cant & Standard Negative Controls (`CERT-10100-304..308`)**: Across B. E. (`[c. 1699]`), *New Canting Dictionary* (`1725`), Johnson (`1755`), Grose (`1785`, including the displaced `SLUG` block on `n183`), and Clarke's *Lexicon Balatronicum* (`1811`), `slum` occurs **0x**, tightly bounding cant `slum` ('room') to the Regency threshold (`1812` Vaux).
  - **1747 Mining Homograph (`CERT-10100-309` vs `CERT-10100-302`)**: William Hooson's *Miners Dictionary* (`1747`, sig. `T1r`, `n150`) prints exclusively **`A SLAWM.`** / **`Slawms`** ('clay-filled joint in stone or ore') and never `<Slum>`, clarifying OED3's `slum, n.1` factsheet summary and separating mining *slawm/sloam/slum* from urban/cant *slum* (`OED3 slum, n.2`).
  - **Dialectal, Continental Germanic, Romani, Celtic, and *Asylum* Hypotheses (`CERT-10100-310..314`, `318`)**: Northern British `<slum>` = *sloum/sloom* (`[slūm]` < OE *slūma* 'slumber', Wright `1905`) and German *Schlamm* / MLG *slam* ('millers' husks', Grimm `1899`; Skeat `1910`) lack any pre-1812 'room' or 'urban alley' sense; Anglo-Romani lacks any *sl-m* root (`Slugus -> Sménting`, Smart & Crofton `1875`); and Mackay's Gaelic *sluagh-mor* (`1877`) and Stokesley's *asylum* (`Notes and Queries`, 22 March `1851`) are phonologically and chronologically untenable.

## 4. Record-by-Record Verdict Schedule (`CERT-10100-301` .. `CERT-10100-318`)

| ID | Year | Type | Attested Form | Verdict | Proof Scan |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `CERT-10100-301` | `2019` | `hypothesis` | `slim-slam-slum / back slums` | `REMEDIATED_AND_CONFIRMED` | `external_link_only (post-1930)` |
| `CERT-10100-302` | `2023` | `contextual_evidence` | `slum, n.1` | `REMEDIATED_AND_CONFIRMED` | `external_link_only (post-1930)` |
| `CERT-10100-303` | `2023` | `contextual_evidence` | `slum, v.2` | `REMEDIATED_AND_CONFIRMED` | `external_link_only (post-1930)` |
| `CERT-10100-304` | `1699` | `contextual_evidence` | `Slug -> Slur [0x Slum]` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-304.3eadc197c3bef7ed520e970dc57a56bee457bb6aea6f1e98b4549dd69a0bdfb8.webp` |
| `CERT-10100-305` | `1725` | `contextual_evidence` | `SLUG -> SLUR [0x SLUM]` | `CONFIRMED` | `/scans/slum/CERT-10100-305.71d058f7cc121eaeb1e1737e84dfefe27881423afda651cfbd0abeb0b32a0ace.webp` |
| `CERT-10100-306` | `1755` | `contextual_evidence` | `SLU'ICY -> TO SLU'MBER [0x SLUM]` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-306.7de1983cc707f15d6c89bbb530aa1b9be5da5be8e2972c9719eb456bc4e8e33a.webp` |
| `CERT-10100-307` | `1785` | `contextual_evidence` | `SLUBBER DE GULLION -> SLUR [0x SLUM]` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-307.4c7dc34c5cde5d62f7031c8161c8d0aabc202aed2c2cfc91d5fb907b8eb2e427.webp` |
| `CERT-10100-308` | `1811` | `contextual_evidence` | `SLUICE YOUR GOB -> SLUR [0x SLUM]` | `CONFIRMED` | `/scans/slum/CERT-10100-308.a1bae2ac9d306f14e955313457ace4ef6c75ce6c08f72f6db10493ac12e7ab39.webp` |
| `CERT-10100-309` | `1747` | `contextual_evidence` | `A SLAWM. / Slawms` | `CONFIRMED` | `/scans/slum/CERT-10100-309.37cacd53cd3339f8299c00c9e08847b8befaa00f540ed0047d9ca087bf244ba7.webp` |
| `CERT-10100-310` | `1905` | `hypothesis` | `SLOUM / sloom / slum` | `CONFIRMED` | `/scans/slum/CERT-10100-310.81f56f089fb8e09a77ca1d779119b9ded7804d116cadbfe2920e2a21a5afb439.webp` |
| `CERT-10100-311` | `1899` | `contextual_evidence` | `SCHLAMM, m. / mnd. slam` | `CONFIRMED` | `/scans/slum/CERT-10100-311.4cba56d38632acaa086b42bdf88fc83c84d351c77a6c521c5b95e1401b7279b8.webp` |
| `CERT-10100-312` | `1875` | `rejected_lead` | `Slugus -> Sménting [0x slum]` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-312.9bf5db140fa28201696031b64c16cdf0c4edd15edbde103bac63facff57c2802.webp` |
| `CERT-10100-313` | `1877` | `rejected_lead` | `SLUM < Gaelic sluagh-mor` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-313.0fa9926de34013b505b5ec15eb2e8cc7dc4cadb70493cc29ac5309d5b6251c47.webp` |
| `CERT-10100-314` | `1910` | `hypothesis` | `SLUMP / SLUMS` | `CONFIRMED` | `/scans/slum/CERT-10100-314.8909bd31075eb46b99a0e21c00ad529f917cdb37b75c6bfe7fbb4f5f2d2e7299.webp` |
| `CERT-10100-315` | `1912` | `contextual_evidence` | `Slum (slʋm), sb.1 / Slum, sb.2 / Slum, v.` | `CONFIRMED` | `/scans/slum/CERT-10100-315.838e87a2a54f71d58eb8b2d7c01c8894b867d8ca45aba297f2b38fdf98f3160e.webp` |
| `CERT-10100-316` | `1891` | `contextual_evidence` | `slum1 / slum2` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-316.ed7af4ece1e78d598f5ba6d83f7b4a812fc5bab3afb2b283fe4fabbbc8547185.webp` |
| `CERT-10100-317` | `1921` | `contextual_evidence` | `slum` | `CONFIRMED` | `/scans/slum/CERT-10100-317.ef9061015b7cf8394ffbc69709d2517cc20249a36b026874a2338288e8b855d9.webp` |
| `CERT-10100-318` | `1851` | `rejected_lead` | `slums [< asylum?]` | `REMEDIATED_AND_CONFIRMED` | `/scans/slum/CERT-10100-318.c7a6c8bcd6edfddd1532563eb82c99be2263a4f62ea75dc0facf3cf624ee79b4.webp` |

## 5. Pre-1931 WebP Proof-Plate Manifest (`2400x1650` RGB WebP)

| Cert ID | Archive Path | Dimensions | Bytes | SHA-256 Digest |
| :--- | :--- | :---: | ---: | :--- |
| `CERT-10100-304` | `scans/CERT-10100-304.webp` | `2400x1650 RGB` | `678,872` | `3eadc197c3bef7ed520e970dc57a56bee457bb6aea6f1e98b4549dd69a0bdfb8` |
| `CERT-10100-305` | `scans/CERT-10100-305.webp` | `2400x1650 RGB` | `573,054` | `71d058f7cc121eaeb1e1737e84dfefe27881423afda651cfbd0abeb0b32a0ace` |
| `CERT-10100-306` | `scans/CERT-10100-306.webp` | `2400x1650 RGB` | `460,414` | `7de1983cc707f15d6c89bbb530aa1b9be5da5be8e2972c9719eb456bc4e8e33a` |
| `CERT-10100-307` | `scans/CERT-10100-307.webp` | `2400x1650 RGB` | `323,626` | `4c7dc34c5cde5d62f7031c8161c8d0aabc202aed2c2cfc91d5fb907b8eb2e427` |
| `CERT-10100-308` | `scans/CERT-10100-308.webp` | `2400x1650 RGB` | `381,098` | `a1bae2ac9d306f14e955313457ace4ef6c75ce6c08f72f6db10493ac12e7ab39` |
| `CERT-10100-309` | `scans/CERT-10100-309.webp` | `2400x1650 RGB` | `363,224` | `37cacd53cd3339f8299c00c9e08847b8befaa00f540ed0047d9ca087bf244ba7` |
| `CERT-10100-310` | `scans/CERT-10100-310.webp` | `2400x1650 RGB` | `332,696` | `81f56f089fb8e09a77ca1d779119b9ded7804d116cadbfe2920e2a21a5afb439` |
| `CERT-10100-311` | `scans/CERT-10100-311.webp` | `2400x1650 RGB` | `470,360` | `4cba56d38632acaa086b42bdf88fc83c84d351c77a6c521c5b95e1401b7279b8` |
| `CERT-10100-312` | `scans/CERT-10100-312.webp` | `2400x1650 RGB` | `249,542` | `9bf5db140fa28201696031b64c16cdf0c4edd15edbde103bac63facff57c2802` |
| `CERT-10100-313` | `scans/CERT-10100-313.webp` | `2400x1650 RGB` | `339,952` | `0fa9926de34013b505b5ec15eb2e8cc7dc4cadb70493cc29ac5309d5b6251c47` |
| `CERT-10100-314` | `scans/CERT-10100-314.webp` | `2400x1650 RGB` | `359,156` | `8909bd31075eb46b99a0e21c00ad529f917cdb37b75c6bfe7fbb4f5f2d2e7299` |
| `CERT-10100-315` | `scans/CERT-10100-315.webp` | `2400x1650 RGB` | `467,230` | `838e87a2a54f71d58eb8b2d7c01c8894b867d8ca45aba297f2b38fdf98f3160e` |
| `CERT-10100-316` | `scans/CERT-10100-316.webp` | `2400x1650 RGB` | `515,196` | `ed7af4ece1e78d598f5ba6d83f7b4a812fc5bab3afb2b283fe4fabbbc8547185` |
| `CERT-10100-317` | `scans/CERT-10100-317.webp` | `2400x1650 RGB` | `395,428` | `ef9061015b7cf8394ffbc69709d2517cc20249a36b026874a2338288e8b855d9` |
| `CERT-10100-318` | `scans/CERT-10100-318.webp` | `2400x1650 RGB` | `404,870` | `c7a6c8bcd6edfddd1532563eb82c99be2263a4f62ea75dc0facf3cf624ee79b4` |

# DRAgNEt Pass 2 Blind Red-Team Audit Report — Batch `5700-RT4` (`slum`, `TGT-144`)

- **Target / Case Slug**: `TGT-144` / `slum` (Provisional Series `5700`, baseline `1812`)
- **Audit Batch**: `5700-RT4` (`CERT-10100-401` – `CERT-10100-418`, 18 records)
- **Pass 2 Blind Red-Team Auditor**: `gemini-redteam-slum`
- **Audit Date**: `2026-12-05`
- **Blind Independence & Zero-POST Compliance**: Strictly enforced (`Proposer != Judge`). Zero Pass 1 Google Drive files searched or read; zero mutating Connected App calls; zero HTTP `POST`/`PUT`/`PATCH` requests; zero persistent memory mutations. All 18 records were audited strictly from the stripped candidate JSON slice against live web sources (`oed.com`, `etymonline.com`, `greensdictofslang.com`) and primary archival scans retrieved from Internet Archive and Library of Congress (Chronicling America).

## 1. Executive Audit Summary & Verdict Counts

- **Total Records Audited**: `18` (`CERT-10100-401` .. `CERT-10100-418`), all promoted to `verification_level: "agent_verified"`
- **Verdict Breakdown**:
  - **`CONFIRMED`**: `10` (`5` pre-1931 `attestation`: `CERT-10100-405`, `406`, `409`, `410`, `411`; `5` pre-1931 `rejected_lead` Trap A/B shields: `CERT-10100-413`, `414`, `415`, `416`, `417`)
  - **`REMEDIATED_AND_CONFIRMED`**: `8` (`4` post-1930 OED Online `contextual_evidence` baselines: `CERT-10100-401`, `402`, `403`, `404`; `3` pre-1931 `attestation`: `CERT-10100-407`, `408`, `412`; `1` pre-1931 `rejected_lead` Trap C shield: `CERT-10100-418`)
  - **`REJECTED` (newly disqualified Pass 1 attestations)**: `0` (all `8` Pass 1 `attestation` claims survived primary-ink audit; all `6` Trap A–C controls were already properly typed `rejected_lead` and were independently verified on primary scans)
- **Proof Plate Deliverables**: `14` brand-new `2400x1650` RGB WebP 3-panel proof plates (`scans/CERT-10100-405.webp` .. `scans/CERT-10100-418.webp`, totaling `4,927,836` bytes / `4.70 MB` uncompressed across all 14 files; max single file `587,114` bytes), visually inspected for complete four-edge legibility, plus `4` post-1930 external-link-only `scan` metadata blocks (`CERT-10100-401` .. `404`).

## 2. Adversarial Catches, Remediations & Primary-Ink Verifications

1. **`CERT-10100-401` – `CERT-10100-404` (Post-1930 OED Online Baselines — Paraphrase Purge + `slumlord, n.` December 2025 Modification-Date Catch)**:
   - **Editorial Paraphrase Remediated (`401..404`)**: Pass 1 placed editorial summaries (`"Modern OED Online reference baseline for..."`) inside `verbatim_quote` on all four baseline records. All four `verbatim_quote` fields were replaced with **exact verbatim text** from the live OED Online Factsheet, Nearby Entries index, and Entry History (`https://www.oed.com/dictionary/slummy_adj2`, `slumming_adj`, `slumlord_n`, `slum_adj`), using `[...]` for omissions, and cross-checked against Etymonline (`1873` *slummy*; `1899` *slumlord*) and *Green's Dictionary of Slang* (`https://greensdictofslang.com/entry/yr2ls6y`: *slum, n.3* Sense 3 `'cheap or counterfeit jewellery'` `1909`, Sense 5 `'carnival prizes'` `1949`, and *slum-worker, n.* `1950`).
   - **Entry History Date Remediation (`CERT-10100-403`)**: Pass 1 assigned `publication_year: 2023`, `sort_date: "2023-07-02"`, and `date_display: "July 2023 (nearby slum landlord mod. Dec. 2025)"`, assuming only nearby *slum landlord, n.* had been modified in December 2025. Live verification of `https://www.oed.com/dictionary/slumlord_n` proved that `slumlord, n.` **itself** reads `"slumlord, n. was revised in July 2023. slumlord, n. was last modified in December 2025."` Updated `publication_year` to `2025`, `sort_date` to `"2025-12-01"`, `date_display` to `"December 2025 (rev. July 2023)"`, and `source_publication` accordingly (matching `CERT-10100-401`'s March 2026 convention).
2. **`CERT-10100-407` (Mayhew 1864, `“back-slum”-like` — Frontmatter Dedication vs. Preface Remediation)**:
   - Pass 1 recorded `date_display: "1864 [Preface dated August 21, 1863]"`. Inspection of `germanlifeandma01mayhgoog` leaves `n6`–`n14` proved that the Preface (pp. v–ix) is **undated**, whereas `'EISENACH, Aug. 21, 1863.'` stands at the foot of the **Dedication** (`'TO MRS. HENRY MAYHEW'`, p. iv, `leaf n9`). Remediated `date_display` to `"1864 [Dedication dated August 21, 1863]"` and plated both the `1864` Wm. H. Allen title page (`leaf n6`) and dated p. iv Dedication (`leaf n9`) in Panel A.
3. **`CERT-10100-408` (*National Police Gazette*, June 14, 1884 [LC Stamp June 3, 1884], `slumming party` — Dual Punctuation & Ellipsis Remediation + Deposit-Stamp Verification)**:
   - **Date Verification (`leaf n0` & `leaf n2`)**: Confirmed that while the masthead on cover `leaf n0` and p. 3 header `leaf n2` reads `SATURDAY, JUNE 14, 1884` (Richard K. Fox's standard ~11-day post-dating for national rail newsstand distribution), the upper-left corner of `leaf n0` bears the physical Library of Congress oval copyright stamp `JUN 3 1884 / CITY OF WASHINGTON`, and p. 3 col. 4 advertises *Fox's Illustrated Week's Doings* `No. 60, out Saturday, May 31`—fully validating `sort_date: "1884-06-03"`.
   - **Quote Remediations (`leaf n2`, p. 3, col. 4)**: Replaced Pass 1's unbracketed `...` with `[...]`, and corrected Pass 1's colon in `'slumming party:'` to the actual printed **semicolon** `'slumming party;'` verified under 400% micro-zoom (contrasting its downward comma-tailed bottom mark against the round bottom dot of colon `'famine:'` two lines higher).
4. **`CERT-10100-411` (*The New York Clipper*, March 9, 1895, Pitchman `slum` — Compositor Dropped-Period Verification)**:
   - Native-resolution inspection (`5232x7417` px, `leaf n15`, p. 14, cols. 4–5) of the Umatilla Indian Medicine Co. trade advertisement confirmed that **no period is printed after `people`** (`'Long engagements given successful people   Do not sell slum and call it medicine because it is cheap...'`)—an authentic 1895 compositor dropped-period / quad-space setting, confirming Pass 1's diplomatic transcription without alteration (`CONFIRMED`).
5. **`CERT-10100-412` (*The Billboard*, July 26, 1902, `SLUM WORKERS` — Ellipsis Bracket Remediation)**:
   - Verified cover masthead (`leaf n0`) and Holsman & Alter Wholesale Jewelers display advertisement (`leaf n29`, p. 30, cols. 1–2), confirming all capitalization (`'JEWELRY SLUM WORKERS'`, `'Horses Heads'`, `'Streetmen, Pick outs'`) and wholesale prices (`'$1.25'`, `'65c'`). Remediated Pass 1's unbracketed `...` to DRAgNEt standard `[...]` for the five omitted price lines.
6. **`CERT-10100-418` (*The Evening Star*, November 7, 1896, Army Stew `“slum”` — Headline Subtitle Remediation)**:
   - Verified Chronicling America `sn83045462` Nov. 7, 1896 `?sp=1` masthead and `?sp=23` (p. 23, col. 4) subhead `'The Cook's Sarcasm.'` and quote text verbatim, while catching an inaccurate subtitle in Pass 1's `source_publication`: the printed headline deck in col. 2 of p. 23 reads `'At the Barracks — Day in the Life of a Soldier in the Artillery'` (not `'Soldier in the United States'`). Remediated `source_publication` and plated both the col. 2 headline and col. 4 text.

## 3. Verified Derivative & Sense Antedating Gains in Batch `5700-RT4`

| Citation ID | Attested Form | Verified Date | Benchmark Dictionary & Date | Net Chronological Gain |
| :--- | :--- | :--- | :--- | :--- |
| `CERT-10100-405` | `slummy` (adj.) | Dec. 1854 | Etymonline `1873` (OED3 `1847`) | **-19 years** vs. Etymonline |
| `CERT-10100-406` | `slum-dom` (n.) | June 1855 | OED Online *slumdom, n.* `1878` | **-23 years** vs. OED Online |
| `CERT-10100-407` | `“back-slum”-like` (adj.) | 1864 [Ded. Aug. 21, 1863] | OED Online *slum-like, adj.* `1883` | **-19 years** (-like formation) |
| `CERT-10100-408` | `slumming party` (attrib.) | June 14 [LC June 3], 1884 | OED Online *slumming, adj.* `1884` | Co-1884 early U.S. transfer |
| `CERT-10100-409` | `slumlord` (n.) | Aug. 6, 1884 | OED Online `1894` / Etymonline `1899` | **-10 years** vs. OED / **-15 yrs** vs. Etymonline |
| `CERT-10100-410` | `slum-landlord` (n.) | 1885 [Pref. Sept. 1884] | OED Online *slum landlord, n.* `1885` | Co-earliest `1885` (Sept. 1884 pref.) |
| `CERT-10100-411` | `slum` (n.4, pitchman trash) | March 9, 1895 | OED Online *slum, adj. & n.4* `1900` | **-5 years** vs. OED Online |
| `CERT-10100-412` | `SLUM WORKERS` (n.) | July 26, 1902 | Green's *slum, n.3* (3) `1909` / *slum-worker* `1950` | **-7 years** (jewelry) / **-48 years** (*slum-worker*) |

## 4. Complete 18-Record Audit Ledger & WebP Scan Manifest

| Cert ID | Year | Sort Date | Record Type / Subtype | Attested Form | Verdict | WebP Bytes | SHA-256 (first 16 hex) |
| :--- | :---: | :---: | :--- | :--- | :--- | ---: | :--- |
| `CERT-10100-401` | 2026 | `2026-03-01` | `contextual_evidence` / `lexicographical_baseline` | `slummy` | `REMEDIATED_AND_CONFIRMED` | N/A (post-1930) | `hosted_path: null` |
| `CERT-10100-402` | 2023 | `2023-07-01` | `contextual_evidence` / `lexicographical_baseline` | `slumming` | `REMEDIATED_AND_CONFIRMED` | N/A (post-1930) | `hosted_path: null` |
| `CERT-10100-403` | 2025 | `2025-12-01` | `contextual_evidence` / `lexicographical_baseline` | `slumlord` | `REMEDIATED_AND_CONFIRMED` | N/A (post-1930) | `hosted_path: null` |
| `CERT-10100-404` | 2023 | `2023-07-03` | `contextual_evidence` / `lexicographical_baseline` | `slum` | `REMEDIATED_AND_CONFIRMED` | N/A (post-1930) | `hosted_path: null` |
| `CERT-10100-405` | 1854 | `1854-12-01` | `attestation` / `derivative_antedating` | `slummy` | `CONFIRMED` | 348,014 | `89b62d5462568e02...` |
| `CERT-10100-406` | 1855 | `1855-06-01` | `attestation` / `derivative_antedating` | `slum-dom` | `CONFIRMED` | 397,498 | `5b08d67306fb92ae...` |
| `CERT-10100-407` | 1864 | `1864-01-01` | `attestation` / `derivative_antedating` | `“back-slum”-like` | `REMEDIATED_AND_CONFIRMED` | 263,986 | `1a7936ab5adb7a12...` |
| `CERT-10100-408` | 1884 | `1884-06-03` | `attestation` / `derivative_antedating` | `slumming party` | `REMEDIATED_AND_CONFIRMED` | 456,010 | `83b49e14a42abcbb...` |
| `CERT-10100-409` | 1884 | `1884-08-06` | `attestation` / `derivative_antedating` | `slumlord` | `CONFIRMED` | 319,412 | `1f4102d2353bdb5a...` |
| `CERT-10100-410` | 1885 | `1885-01-01` | `attestation` / `derivative_antedating` | `slum-landlord` | `CONFIRMED` | 253,104 | `eaec0cbfbd173c22...` |
| `CERT-10100-411` | 1895 | `1895-03-09` | `attestation` / `sense_antedating` | `slum` | `CONFIRMED` | 427,644 | `100aca36c0e8783a...` |
| `CERT-10100-412` | 1902 | `1902-07-26` | `attestation` / `sense_antedating` | `SLUM WORKERS` | `REMEDIATED_AND_CONFIRMED` | 333,424 | `788d096315b67522...` |
| `CERT-10100-413` | 1910 | `1910-12-31` | `rejected_lead` / `trap_a_catalog_misdate` | `slums` | `CONFIRMED` | 214,394 | `179634e8deb257dc...` |
| `CERT-10100-414` | 1912 | `1912-12-31` | `rejected_lead` / `trap_a_catalog_misdate` | `slums` | `CONFIRMED` | 336,630 | `c7fd00b109076f8d...` |
| `CERT-10100-415` | 1800 | `1800-12-31` | `rejected_lead` / `trap_b_ocr_ghost` | `ſhun [OCR: flum]` | `CONFIRMED` | 344,090 | `f835b877756b9fb1...` |
| `CERT-10100-416` | 1810 | `1810-12-17` | `rejected_lead` / `trap_b_ocr_ghost` | `from [OCR: ftum]` | `CONFIRMED` | 414,718 | `0431fb55c733ebea...` |
| `CERT-10100-417` | 1903 | `1903-02-05` | `rejected_lead` / `trap_b_ocr_ghost` | `Minn. [OCR: Slum.]` | `CONFIRMED` | 231,798 | `95bf1e9b3132c5da...` |
| `CERT-10100-418` | 1896 | `1896-11-07` | `rejected_lead` / `trap_c_polygenetic_homograph` | `“slum”` | `REMEDIATED_AND_CONFIRMED` | 587,114 | `1a1ff910ba266b6a...` |
