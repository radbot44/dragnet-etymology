# DRAgNEt Pass 2 Blind Adversarial Red-Team Audit Report — Case 9600 (`hep`, `TGT-103`)

- **Target ID**: `TGT-103` (`hep`) | **Run ID**: `RUN-9600-hep`
- **Proposer Agent**: `gemini-proposer-hep` (`9600-A`..`9600-D`)
- **Blind Red-Team Agent**: `gemini-redteam-hep` (`9600-RT1`..`9600-RT4`)
- **Audit Protocol**: Strict prose-, verdict-, and plate-stripped isolation (`9603_hep_blind_redteam_brief.json`); independent raw IIIF/BookReader scan retrieval; 100% rebuild of all `55` pre-1931 `2400x1650` RGB WebP proof plates (`0` SHA-256 overlaps against Pass 1).
- **Overall Tallies**: **`72/72` Promoted to `agent_verified`** (`69` `REMEDIATED_AND_CONFIRMED`, `3` `CONFIRMED`, `0` `REJECTED`, `0` URL collisions).
- **Five-Validator Gate**:
  1. `validate_submission.py`: `PASSED` (`1` case file, `72` citations, `10` claims, `55` pre-1931 scans)
  2. `validate_claims.py --require-all-cases`: `PASSED` (`10` active claims, `10` reviews, `0` stale)
  3. `poll_drive_outbox.reconcile_and_validate_claims`: `PASSED`
  4. `validate-claims.mjs --require-all-cases`: `PASSED`
  5. `validate-site.mjs`: `PASSED`

## 1. High-Impact Blind Red-Team Catches & Remediations

1. **Same-Issue Predicative `"So, it's hep"` Discovery (`9600-RT3`, `CERT-9600-317`)**: Independent `pct:100` inspection of [The Times (Washington, D.C.), February 12, 1899, Part 2, p. 17, col. 7](https://www.loc.gov/resource/sn85054468/1899-02-12/ed-1/?sp=17) restored the full eight-line opening marching stanza (`"Hep! Hep! y' corp'ral's kegs!"`) and uncovered two previously unreported predicative occurrences lower in the column in Song 3 (`"So, it's hep, and be a hero, with yer coffee down t' zero"` and `"So, it's hep an' double-quick, though yer rations makes y' sick"`), printed in the exact same newspaper issue as [p. 13 `"I'm hep that the water's froze"`](https://www.loc.gov/resource/sn85054468/1899-02-12/ed-1/?sp=13) (`CERT-9600-109`).
2. **400%–600% Paleographic Proof of Sub-Diaeresis `<h̤>` (`/x/`) in Senegambian Wolof Lexicons (`9600-RT3`, `CERT-9600-310`..`312`)**: Restored sub-diaeresis `h̤épi` (`1855` [Dakar Spiritan Dictionary](https://archive.org/details/dictionnairesfra00holy/page/n173/mode/1up)) and `h̤épi, h̤ipi` (`1890` [Guy-Grand, p. 501](https://archive.org/details/dictionnairefran00guyg/page/n510/mode/1up)) alongside palatal `tid̤i` (`/ɟ/`), grounded in Guy-Grand's `leaf n7` `ALPHABET VOLOF` (`H̤, h̤ = /x/` vs. `H, h = [h]`), and proved that [Kobès & Abiven (1923, p. III & p. 146)](https://archive.org/details/dictionnairevolo00akob/page/n161/mode/1up) inverted the typographic convention (`*H = [h]` vs. unmarked `H = /x/`) so `HIPI, HÉPI` still encodes `/xippi, xɛppi/`.
3. **Four Broken / Off-by-One Internet Archive BookReader URL Remediations (`9600-RT1`, `9600-RT2`)**:
   - `CERT-9600-111` ([Hobart, *Jim Hickey*, Oct. 1904, p. 15](https://archive.org/details/jimhickeystoryof00hobaiala/page/n20/mode/1up)): Fixed `/page/n23/mode/1up` (`p. 18` due to unindexed tissue leaves) to `/page/n20/mode/1up` (`p. 15`) and set `masthead_year: null`.
   - `CERT-9600-213` ([Cooke, `"Are You Hepp?"`, *New York Clipper*, Feb. 15, 1913, p. 10](https://archive.org/details/per_new-york-clipper_new-york-clipper_1913-02-15_61_1/page/n19/mode/1up)): Fixed `/page/n18/mode/1up` (`p. 9`) to `/page/n19/mode/1up` (`p. 10`).
   - `CERT-9600-214` ([Patrick, `"1913 Tent Show Directory"`, *New York Clipper*, Feb. 15, 1913, p. 11](https://archive.org/details/per_new-york-clipper_new-york-clipper_1913-02-15_61_1/page/n20/mode/1up)): Fixed `/page/n19/mode/1up` (`p. 10`) to `/page/n20/mode/1up` (`p. 11`) and corrected `col. 1 [of 5]` to `col. 1 [of 4]`.
   - `CERT-9600-217` ([Sinclair Lewis, *Babbitt*, Sept. 1922, p. 172](https://archive.org/details/babbitt00lewi_3/page/172/mode/1up)): Fixed `/page/140/mode/1up` (`0x` target) to `/page/172/mode/1up` (`Ch. XIII, Sec. X, p. 172`).
4. **Publication-Date TPQ, Masthead & Cross-Dictionary Interpolation Fixes (`RT1`–`RT4`)**:
   - Calibrated [Jackson & Hellyer (`CERT-9600-215`, `216`)](https://archive.org/details/cu31924026564496/page/n48/mode/1up) from premature `1914-08-01` to `1914-10-03` per signed p. 13 Introduction (`Portland, Oregon, October 3rd, 1914.`) and recovered publisher `W. H. Thornton`.
   - Calibrated [Hotten (`CERT-9600-302`)](https://archive.org/details/slangdictionary01hottgoog/page/n180/mode/1up) from `1864-01-01` (antedating the `1st June, 1864` Preface) to the digitized NYPL copy's `1865` `'Thirteenth Thousand'` title page (`sig. [K5r]`).
   - Bounded A. L. Burt's sine-anno reissue of [Chester's *Get-Rich-Quick Wallingford* (`CERT-9600-117`)](https://archive.org/details/getrichquickwall00chesiala/page/n452/mode/1up) (from Howard E. Altemus's April 1908 plates, `sig. [28_5r]`) to `[Oct. 1909 – Sept. 15, 1921]`.
   - Excised Pass 1's cross-dictionary Jack Lait interpolation from [OED Online `hep, v.` (`CERT-9600-402`)](https://www.oed.com/dictionary/hep_v), corrected [Etymonline (`CERT-9600-106`)](https://www.etymonline.com/word/hep) from Cloudflare script version `2024` to `2026` (`Douglas Harper & Talia Felix`), fixed MARC's hyphenated `New-York Tribune` to printed 1921 unhyphenated [*New York Tribune* (`CERT-9600-415`)](https://www.loc.gov/resource/sn83030214/1921-12-27/ed-1/?sp=10) and `col. 6` -> `col. 7 [of 8]`, fixed OCR `Sam Shramm` to lead-type `Sam Shrumm` on [`CERT-9600-413`](https://www.loc.gov/resource/sn82015483/1888-01-02/ed-1/?sp=3), and excised six fabricated boundary quotation marks across `109`, `207`, `210`, `409`, `411`, and `412`.

## 2. Batch-by-Batch Audit Breakdown

- **Batch 1 (`9600-RT1`, `CERT-9600-101`..`118`)**: `18/18` `REMEDIATED_AND_CONFIRMED`; `10/10` pre-1931 WebPs rebuilt (`109`..`118`).
- **Batch 2 (`9600-RT2`, `CERT-9600-201`..`218`)**: `17` `REMEDIATED_AND_CONFIRMED`, `1` `CONFIRMED` (`218`); `15/15` pre-1931 WebPs rebuilt (`204`..`218`).
- **Batch 3 (`9600-RT3`, `CERT-9600-301`..`318`)**: `18/18` `REMEDIATED_AND_CONFIRMED`; `18/18` pre-1931 WebPs rebuilt (`301`..`318`).
- **Batch 4 (`9600-RT4`, `CERT-9600-401`..`418`)**: `16` `REMEDIATED_AND_CONFIRMED`, `2` `CONFIRMED` (`404`, `405`); `12/12` pre-1931 WebPs rebuilt (`407`..`418`).
