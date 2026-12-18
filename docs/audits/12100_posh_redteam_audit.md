# DRAgNEt Pass 2 Blind Red-Team Audit Report: *posh* (`TGT-143`, Case 12100)

**Run ID:** `RUN-12100-posh`
**Target:** `TGT-143` (`posh`, assigned block `12100`)
**Audit Date:** December 18, 2026
**Reviewer:** `gemini-scheduled-redteam` (4 independent zero-egress blind audit batches)
**Final Status:** `STAGE_B_PACK_READY` (Draft PR eligible)

## 1. Blind Audit Summary

All 65 Pass 1 candidate certificates (`CERT-12100-101`–`114`, `201`–`216`, `301`–`315`, `401`–`420`) and all pre-1931 composite `2400x1650` RGB WebP proof plates were audited across four disjoint blind batches from stripped JSON briefs (`short_gloss`, `linguistic_note`, `analysis_notes`, `notes`, and `dossier.md` withheld) before unblinding Pass 1's dossier:

- **Total Audited Citations (`verification_level: "agent_verified"`):** `65` (`0` duplicate `source_url`s).
  - **Primary Attestations (`attestation`, visually verified on pre-1931 scans, `masthead_date_verified: true`):** `21` (`CERT-12100-101`, `103`–`107`, `203`–`204`, `208`–`209`, `212`–`216`, `305`–`310`).
  - **Contextual Evidence (`contextual_evidence`):** `22` (Anglo-Romani newspaper compounds `102`, `108`; onomastic sobriquets `109`, `206`, `207`, `211`; Wright *EDD* `314`; OED3, Green's, Etymonline, *Mariner's Mirror*, and 1st-ed. bibliographic baselines `401`–`412`, `415`–`416`, `420`).
  - **Rival Hypotheses (`hypothesis`):** `11` (pre-1931 Anglo-Romani lexicons `301`–`304`, `315`; pre-1931 Urdu/Persian lexicons `311`–`313`; Wilton 2022 `413`, Quinion 2005 `414`, Partridge *DSUE* 5th ed. 1961 `419`).
  - **Rejected Leads (`rejected_lead`):** `11` (`110` 1825 OCR `"polishes"`; `111`, `112` dialect/Arctic slush `posh`; `113` 1884 Afghan Persian `suffaid posh`; `114` 1919 `pish-posh`; `201` 1787 `poſh` = *push*; `202` 1802 surname `Churchwarden Poſh`; `205` 1871 Vril-ya `Koom-Posh`; `210` 1903/1923 Wodehouse `push`; `417`, `418` post-1932 P&O `"Port Out, Starboard Home"` acronym myth).
- **Pre-1931 Proof Plates Verified:** **`45` composite `2400x1650` RGB WebP plates** (`30` Pass 1 plates verified intact + **`14` Pass 1 plates rebuilt** to fix copyright/edition traps, cropped mastheads, or sliced token boxes + **`1` brand-new pre-1931 plate added** on `CERT-12100-210` replacing Pass 1's unscanned Gutenberg e-text).

## 2. Major Trap A–D Catches & Remediation Applied in Pass 2

1. **Critical Post-1930 Facsimile Copyright Purge & First-Edition Replacement (`CERT-12100-313`, Fallon 1879):**
   - Pass 1 rendered `CERT-12100-313.webp` from Digital Library of India scan `in.ernet.dli.2015.69123` (cataloged as `1879`), whose physical title-page verso (`n4`) prints `BHARTI BHANDAR / ALLAHABAD ... © Publisher / Second Edition 1984`. Blind Batch 3 purged that 1984 reprint and rebuilt `CERT-12100-313.webp` from the authentic **1879** Medical Hall Press / E. J. Lazarus & Co., Banāras first-edition scan at Bayerische Staatsbibliothek (`bsb11334522`, p. 374, scan `00416`).
2. **Wodehouse 1901/1903/1923 Textual Crux Resolved on Primary Pre-1931 Ink (`CERT-12100-210`):**
The inspected 1923 Wodehouse printing reads “push”; the Project Gutenberg text reads “posh.” Dave Wilton previously reported “stylish” in the 1901 serial and “push” in 1903, and Merriam-Webster’s account credits Richard Usborne with a later Penguin change. The 1923 scan does not itself establish the first-edition wording or date the variant.
3. **Severe 24-Year Edition Misdate & Second-Hand Quote Misattribution (`CERT-12100-419`, Partridge *DSUE*):**
   - Pass 1 dated `in.ernet.dli.2015.460523` to `1937` and pasted a quote lifted second-hand from Green's Dictionary of Slang (including Green's `"J.P. Mayer"` typo for **J. Peter Maher**, 1985, pp. 64–65). Blind Batch 4 inspected the physical title page (`Routledge & Kegan Paul Ltd`, post-1947) and Contents (`Preface to the Fifth Edition`), re-dating the scan to **1961** (5th ed., Vol. I, p. 651, col. 2) and restoring Partridge's actual printed etymology (`"Ex posh, n., 2; or possibly a corruption of Scottish tosh"`).
4. **Hotten Title-Page Imprint Fixes (`CERT-12100-307` & `308`) & Broken Multi-Part URL Fix (`CERT-12100-312`):**
   - Corrected `CERT-12100-307` (`slangdictionary01hottgoog`) from IA catalog `1864` to physical NYPL title-page **`1865`** and `CERT-12100-308` (`slangdictionaryo00hottrich`) from IA catalog `1870` to physical UC Berkeley Large Paper title-page **`1869`**, rebuilding both WebP plates. Fixed `CERT-12100-312` (Platts 1884, Part 2, p. 662) so `source_url` resolves directly to Part 2 (`safaid-posh`) instead of Part 1, p. 42.
5. **Three Fabricated Pass 1 Quote Endings & Paleographic/Plate Repairs (Trap B):**
   - Replaced fabricated/normalized quote tails on `CERT-12100-201` (1787 Old Bailey, fixed page `p. 719` -> `p. 774`, restored long-s `poſh`/`puſh` and printed `"almoſt down ; I dare ſay he felt it..."`), `CERT-12100-204` (1869 Old Bailey, p. 556, preserved `"the proscutor"` and `"a ton of coals for his wife"` instead of `"a tool he had in pawn"`), and `CERT-12100-211` (1908 Blyth, fixed `Chapter I, p. 1` -> `Introduction, p. [13]`, restored `"ninety! hale and garrulous..."`).
   - Corrected Whiter's *Lingua Cingariana* (`CERT-12100-315`, *JGLS* Oct. 1908, p. 170, MS collected 1787–1800) from `posh Cawje kinnes` to **`posh Cawjĕ́ kŏnnes`**; restored stripped Romani/Urdu diacritics and Perso-Arabic script across `302`, `303`, `309`, `311`–`314`; rebuilt clipped/sliced plates on `106` (*Bridgeport Times* 1921, restoring `"Posh—ultra smart."`), `110` (*Wilmingtonian* 1825, restoring date line and dropped word `", separates,"`), `111` (Whitman 1872 *Passage to India* title page), `304`, `306`, `315`, and upgraded all five Old Bailey plates (`201`, `203`, `204`, `206`, `209`) with dated Session Title Pages.
   - Patched *Sunday Star* pagination (`CERT-12100-108`: LoC `sp=75` -> `Part 5 (Magazine Section), p. 1, col. 8`), normalized *Punch* small-caps (`103`), and synchronized live 2023–2026 OED3 modification dates and contiguous quotes across `401`–`418`, `420`.

## 3. Verified Antedatings & Etymological Synthesis

In the [January 21, 1920 Bemidji Daily Pioneer](https://www.loc.gov/resource/sn86063381/1920-01-21/ed-1/?sp=7), p. 7, col. 2, “Language Enriched by War” credits the Manchester Guardian. A witness described a man as “all poshed up”; the article discusses “poshing up” for parades and glosses “posh up” as making oneself look smart. [Garson O’Toole](https://listserv.linguistlist.org/pipermail/ads-l/2011-September/112396.html) reported the same syndicated text in the November 29, 1919 Kansas City Star in 2011 and noted OED verb evidence from August 1919. The Bemidji scan independently documents the reprint, not the first known occurrence. The predicative wording does not by itself establish the later attributive adjective sense. Notes and Queries (October 29, 1921, p. 347, col. 1, CERT-12100-105) separately records the gloss “Dressed up for a special occasion.”
The monetary noun and the modern adjective must be treated separately. Romani posh “half,” related coin terms and recorded monetary cant support a likely connection for the noun. No primary witness establishes how the adjective arose.
