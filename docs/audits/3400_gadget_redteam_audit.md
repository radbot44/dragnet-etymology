# Case 3400 Blind Adversarial Red-Team Audit Report — `gadget` (`TGT-005`)

**Run ID:** `RUN-3400-gadget` (Block `3400`)  
**Proposer Agent:** `gemini-proposer-3400` (4 Discovery Shards `3400-A`..`3400-D`)  
**Single-Reviewer CAS Lock Holder:** `gemini-redteam-3400` (4 Blind Red-Team Batches `3400-RT1`..`3400-RT4`)  
**Blind First-Look Enforcement:** Verified (`get_target_brief` invoked with `blind_audit=true` prior to unblinded dossier comparison across all four batches)

## 1. Aggregate Audit Metrics

- **Total Evaluated Citations:** `72` (`100%` promoted to `agent_verified` with `masthead_date_verified = true`)
- **Final Record-Type Distribution:** `26` `attestation`, `30` `contextual_evidence`, `5` `hypothesis`, `11` `rejected_lead`
- **Pre-1931 R2 WebP Proof Plates:** `70` (`53` rebuilt during blind Red-Team review: `11` in RT1, `11` in RT2, `18` in RT3, `13` in RT4)
- **Post-1930 External-Link-Only Records:** `2` (`CERT-3400-402` 1946 *Marion Star* Trap A misdate; `CERT-3400-418` 2001 Quinion *World Wide Words* analysis; `scan.hosted_path = null` enforced)

## 2. Key Blind Red-Team Catches, Epistemic Calibrations & Diplomatic Rescues

### Batch 1 (`3400-RT1`: `CERT-3400-101`–`118`, Glassmaking & Patents — 11 R2 Plates Rebuilt)
- **Post-Catchword Extrapolation Rescued (`CERT-3400-112`)**: Caught Pass 1's extrapolated continuation after the p. 251 catchword `to` in [Robert Dossie's *The Handmaid to the Arts* Vol. II (1758)](https://archive.org/details/bim_eighteenth-century_the-handmaid-to-the-arts_dossie-robert_1758_2/page/n281/mode/1up) and replaced it with the exact printed ink of page 252 (`leaf n281`), while fixing `Part II, Ch. II` to `Part III, Ch. IV`.
- **1699 & 1864 Handset Spacing Patched (`CERT-3400-111`, `CERT-3400-104`)**: Restored the original 1699 compositor space-shift `he make sit [sic] into Glass` in [Blancourt's *The Art of Glass* (p. 26)](https://archive.org/details/gri_artofglasssh00haud/page/n49/mode/1up) and hair-spaced `No. 36, 364.` in [Oesterling's 1862/1864 U.S. Patent Report](https://archive.org/details/s607id13664310/page/n624/mode/1up).
- **Undated Imprints Fixed via *English Catalogue* (`CERT-3400-116`, `CERT-3400-117`)**: Anchored Percival Marson's undated [*Glass and Glass Manufacture*](https://archive.org/details/glassglassmanufa00marsrich/page/n100/mode/1up) to February 1918 (`Pitman, Feb. '18`) and M. S. Dudley Westropp's undated [*Irish Glass*](https://archive.org/details/irishglassaccoun00westuoft/page/n286/mode/1up) to November 1920 (`H. Jenkins, Nov. '20`).
- **Cross-Shard De-Duplication (`CERT-3400-110`)**: Calibrated Archibald Sparke's July 1918 [*Notes and Queries* p. 187](https://archive.org/details/s12notesqueries04londuoft/page/n192/mode/1up) dictionary-absence query to `contextual_evidence` (`publication_year: 1918`, `catalog_year: 1849`) so it complements `CERT-3400-216` (Oct. 1918 `rejected_lead`).

### Batch 2 (`3400-RT2`: `CERT-3400-201`–`218`, Maritime & Engineering — 11 R2 Plates Rebuilt)
- **Conservative Sobriquet Calibration (`CERT-3400-204`)**: Reclassified March 9, 1878 [*The London Reader* (p. 456)](https://archive.org/details/sim_london-reader-of-literature-science-art-and-general_1878-03-09_30_775/page/456/mode/1up) (`"RUM, GADGET, and TOBACCO, three sailors in the Royal Navy... Gadget is twenty"`) from `attestation` to `contextual_evidence` (`lower_deck_sobriquet_precursor`) so an object-sobriquet is never overclaimed as a common-noun lexical antedating.
- **Quarterly Print vs. Oral Reading Calibration (`CERT-3400-208`)**: Verified via Editing Committee notices and an included June 7, 1886 Annapolis paper (`p. 363`) that Whole No. 38 of [*Proceedings of the U.S. Naval Institute*](https://archive.org/details/sim_united-states-naval-institute-proceedings_1886_12_3/page/283/mode/1up) (`"gilguys and gadgets"`) was printed in Q3 1886 (`sort_date: 1886-07-01`) following pre-May 7 printed branch proofs and May 12/18 oral sessions.
- **Undated Reprint Replaced with Dated 1917 1st U.S. Edition (`CERT-3400-214`)**: Replaced Grosset & Dunlap's undated post-1918 reprint of Alan Bott (`cavalryofclouds00bottiala`) with Doubleday, Page & Co.'s dated 1st U.S. edition [*The Flying Ace* (`1917`, LC deposit Dec. 26, 1917, p. 187)](https://archive.org/details/flyingace00bott/page/187/mode/1up).
- **BookReader Leaf & Diplomatic Fixes (`CERT-3400-201`–`203`, `205`, `209`, `211`, `215`)**: Fixed `/page/n358` (p. 37) to `/page/n353` (printed p. 34) on November 1897 [*Marine Engineering*](https://archive.org/details/marineengineerin11897newy/page/n353/mode/1up), fixed HTTP 404 `/page/` links on Dana (`1840`) and *The Academy* (`Dec. 12, 1885`), and restored exact ink `tracing up` in Smyth (`1867`) and `of the part,` in *The Engineer* (`1891`).

### Batch 3 (`3400-RT3`: `CERT-3400-301`–`318`, Donors & Lexicons — 18 R2 Plates Rebuilt)
- **Wrong Cropped Leaf Rescued (`CERT-3400-306`)**: Caught that Pass 1 cited `p. 290 (leaf n310)` (a blank diagram) instead of **page 289 (`leaf n309`)** (`chez MM. Chance frères, de Birmingham`) in [Georges Bontemps's *Guide du verrier* (1868)](https://archive.org/details/guideduverriert00bontgoog/page/n309/mode/1up) and rebuilt the plate with the actual Birmingham passage alongside page 511 (`pontil à branches` / `sabot`).
- **Multilingual Paleography & Collation Fixes (`CERT-3400-301`–`305`, `311`–`317`)**: Fixed Cotgrave (`1611`) signature `sig. Rr ii v` to printed `sig. Sſ ij r`; fixed Aubin (`1702`) `p. 445` to `p. 446` and restored `ou pour quelque autre beſoin.`; removed Pass 1's unprinted circumflex on Willaumez (`1831`) `gachette`; restored pre-1878 Académie `piége` in Littré (`1873`); caught acute `-é` on Simson (`1865`) `Gadgé,`; fixed *OED1* Vol. IV (`1901`) locus from `Part II (G), p. 5, col. 2` to **`Part II (G), p. 6, col. 1`** and pronunciation `(gædʒ)` to printed **`(gadʒ)`**; and rebuilt all 18 plates to eliminate Unicode header tofu boxes and clipped margins.

### Batch 4 (`3400-RT4`: `CERT-3400-401`–`418`, Word-Family & Myths — 13 R2 Plates Rebuilt)
- **USPTO Patent Quote Rescued (`CERT-3400-415`)**: Caught paraphrased boilerplate in Pass 1's `verbatim_quote` for [Bartholdi's U.S. Design Patent No. `11,023` (Feb. 18, 1879)](https://patentimages.storage.googleapis.com/9c/b2/8e/bf8be790df1c64/USD11023.pdf) and replaced it with exact page 2 USPTO ink (`"commenorative [sic] monument... in the form of a statue or statuette"`).
- **Multi-Volume & BookReader URL Collisions Fixed (`CERT-3400-404`–`409`, `413`, `416`, `417`)**: Fixed *Punch* Vol. CLII/CLIII `/page/289` collision to `/page/n764` (Oct. 24, 1917), *Lucky Bag* 1909 `/page/n227` (Winters) to `/page/n222` (Luther Welsh), Bartholdi 1885 `p. 56` to `p. 51` (`/page/n58`), and *Motor Cycle* / *Saturday Evening Post* / *New Yorker* off-by-one `/page/` URLs, while harmonizing authentic 1885 historical witnesses `CERT-3400-416` and `CERT-3400-417` to `contextual_evidence`.
