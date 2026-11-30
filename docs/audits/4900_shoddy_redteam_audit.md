# Pass 2 Independent Blind Red-Team Audit Report: `shoddy` (`TGT-079` / Case 4900)

- **Run ID:** `RUN-4900-shoddy` (Drive Series `4600–4609`)
- **Pass 1 Proposer Agent:** `gemini-proposer-shoddy`
- **Pass 2 Blind Red-Team Agent:** `gemini-redteam-shoddy` (`proposer != redteam` enforced via D1 single-reviewer CAS lock)
- **Blind Audit Bundle:** Stripped `blind_audit=true` target brief (`dossier_markdown`, `notes`, `short_gloss`, `linguistic_note`, and `analysis_notes` removed prior to dispatch across 4 zero-egress Red-Team shards `RT1–RT4`).
- **Final Audit Outcome:** **72 / 72** Schema v3.0 records promoted to `agent_verified` (`46` `attestation`, `16` `contextual_evidence`, `2` `hypothesis`, `8` `rejected_lead`); **71 / 71** pre-1931 `2400x1650` WebP proof plates independently rebuilt (`17` in RT1 + `18` in RT2 + `18` in RT3 + `18` in RT4; `CERT-4600-102` 2026 *Merriam-Webster.com* kept external-only with Astro-safe `"hosted_path": null`); **72 / 72** unique HTTPS `source_url` links; **0** cross-shard validation or SHA-256 errors.

---

## 1. Shard-by-Shard Adversarial Remediations

### Batch RT1 (`CERT-4600-101` – `CERT-4600-118`: Baselines & West Riding Rag-Grinding Mills)
- **8 Off-by-One Internet Archive Leaf URL Fixes:** Corrected BookReader 0-indexed `/page/nX/mode/1up` leaf targets on `CERT-4600-101` (*OED1* p. 722 -> `n735`), `CERT-4600-103` (Baines 1822 p. 456 -> `n473`), `CERT-4600-110` (Head 1836 p. 146 -> `n166`), `CERT-4600-111` (Wing Jan. 1837 p. xxii -> `n35`), `CERT-4600-114` (Bischoff 1842 Vol. II p. 176 -> `n192`), `CERT-4600-115` (Dodd 1844 p. 136 -> `n141`), `CERT-4600-116` (Disraeli 1845 *Sybil* Vol. II p. 179 -> `n188`), and `CERT-4600-118` (Jubb 1860 pp. 17–18 -> `n28`).
- **Major Diplomatic & Bibliographic Fixes:**
  - `CERT-4600-103` (Baines 1822, [scan](https://archive.org/details/historydirector00baingoog/page/n473/mode/1up)): Caught a Pass 1 column-boundary splice on p. 456 (`Law Benjamin` and `Parr Benjamin` sit in col. 2 under `Flushing Manfrs.`, not ` Blanket Manfrs.` in col. 1).
  - `CERT-4600-113` (White Nov. 1842, [scan](https://specialcollections.le.ac.uk/digital/collection/p16445coll4/id/66026/)): Replaced a blank cover item (`65827`) with Bramley p. 197, col. 3 (`item 66026`, `"11 Marshall John, shoddy dealer"`), securing a verified **15-year antedating** ahead of OED1's 1857 `Shoddy Dealers`.
  - `CERT-4600-116` (Disraeli May 1845 *Sybil*, [scan](https://archive.org/details/sybilortwonation02disr/page/n188/mode/1up)): Replaced a garbled Pass 1 dialogue paraphrase on Vol. II, p. 179 (sig. `N2r`) with exact 1st-edition letterpress ink (`"toiling in a shoddy-hole to pay the taxes for a gentleman what drinks his port wine"`).
  - `CERT-4600-117` (Mayhew June 1851, [scan](https://archive.org/details/b20415606_002/page/n42/mode/1up)) & `CERT-4600-118` (Jubb July 1860, [scan](https://archive.org/details/historyshoddytr00jubbgoog/page/n28/mode/1up)): Pinpointed Mayhew's original 2-column Weekly Part `No. XXVIII. C` (`June 1851`) and restored Jubb's exact `Howley Mill*` footnote dagger and `c 3` signature.

### Batch RT2 (`CERT-4600-201` – `CERT-4600-218`: Donor Etymology, Regional Glossaries & Negative Controls)
- **Trap A Fascicle & Edition Calibration:** Verified Bosworth-Toller Part IV, Sect. 1 (`Sár–Swíðrian`, pp. 817–960, [scan](https://archive.org/details/anglosaxondictio00bosw/page/n847/mode/1up), `CERT-4600-201`) to its true **1892** Clarendon Press fascicle date (correcting IA's `1848` catalog misdate and `1898` completion slip); verified Savary's *CHAUDERET* (`CERT-4600-213`, [scan](https://archive.org/details/b30450470_0001/page/n465/mode/1up)) to the **1742** Geneva red-and-black title leaf (`n8`, noting 1st Paris ed. 1723).
- **Diplomatic Long-`s`, Ligatures & Signatures:** Restored exact blackletter/antiquarian typography across Way's 1865 *Promptorium Parvulorum* (`SCHODYNGE, or departynge`, sig. `3M1r`, `CERT-4600-202`), Lewis's 1763 `ſhodering hammer` (sig. `G4r–v`, `CERT-4600-212`), Pryce's 1778 Cornish `SHODE` (`CERT-4600-210`), Gresley's 1883 `COAL SHED` (`0x shoddy`, `CERT-4600-211`), and the four `0x shoddy` dictionary controls (Johnson 1755 `CERT-4600-215`, Grose 1790 `CERT-4600-216`, Webster 1828 `CERT-4600-218`, Hunter 1829 `CERT-4600-217`), rebuilding all 18/18 WebP plates.

### Batch RT3 (`CERT-4600-301` – `CERT-4600-318`: U.S. Tariff Transmission & 1861 Civil War Explosion)
- **Masthead vs. Dateline Separation & Exact Column Collations:** Verified issue mastheads, whole numbers, and dispatch datelines across all 18 records, including `CERT-4600-301` (3 Sept. 1836 *Niles' Weekly Register* p. 9, leaf `n8`), `CERT-4600-302` (14 Sept. 1842 *Jeffersonian Republican* printing Sec. 7 of the 30 Aug. 1842 Tariff Act), `CERT-4600-308` (10 Nov. 1861 *NY Times* `"extensively shoddied"`), `CERT-4600-309`..`317` (May 1861 – Jan. 1862 Civil War adjectival series), and `CERT-4600-318` (9 July 1862 *Congressional Globe* printing Rep. Richardson's 7 July House debate on p. 3164, col. 1), rebuilding all 18/18 WebP plates.

### Batch RT4 (`CERT-4600-401` – `CERT-4600-418`: Figurative Prose, Word-Family Derivatives & Trap A–C Shields)
- **Three High-Value First-Edition & Antedating Upgrades:**
  - `CERT-4600-405` (George Eliot, [scan](https://archive.org/details/impressionsofthe00eliorich/page/n206/mode/1up)): Replaced Pass 1's undated 1880s Harper American reprint with William Blackwood & Sons' **May 1879** Edinburgh/London 1st edition (`MDCCCLXXIX`, p. 195, leaf `n206`: *"a syntactical shoddy of the cheapest sort"*).
  - `CERT-4600-410` (`shoddiness`, [scan](https://archive.org/details/per_the-columbia-spy_the-columbia-spy_1861-10-19_1/page/n0/mode/1up)): Upgraded an 1864 witness by three additional years to **19 October 1861** in *The Columbia Spy* (`"flimsy tweed and general shoddiness"`, regularizing 8 June 1861 *Chambers's Journal* `shoddyness`, **-24 years, 2 months** vs. OED1 1886).
  - `CERT-4600-412` (`shoddy-built`, [scan](https://archive.org/details/per_chicago-daily-tribune_the-chicago-daily-tribun_1877-05-13_31/page/n4/mode/1up)): Upgraded an 1886 witness by nine years to **13 May 1877** in *The Chicago Daily Tribune* (p. 5, col. 5).
- **Trap A–C Shield Verification (`CERT-4600-413` – `418`):** Confirmed all 6 false-positive shields (`shodden` 1844, `shod` Jan. 1806 [cat. 1798], `Shudy-Camps` 1808, `'shadow'` OCR 1824, `'should,'` OCR 1820, and April 1875 *Blackwood's* [cat. 1817]) directly on page ink, rebuilding all 18/18 WebP plates.
