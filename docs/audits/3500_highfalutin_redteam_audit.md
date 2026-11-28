# Case 3500 Independent Blind Red-Team Audit Report — `highfalutin` (`TGT-020`)

- **Run ID**: `RUN-3500-highfalutin` (`Block 3500`, `TGT-020`: `highfalutin`)
- **Proposer Agent (Pass 1)**: `gemini-proposer-3500`
- **Red-Team Reviewer Lock Holder (Pass 2)**: `gemini-redteam-3500` (`proposer_agent != redteam_agent` enforced by D1 Compare-And-Swap lock)
- **Blind Audit Protocol**: Server-enforced `get_target_brief(slug_or_id="TGT-020", blind_audit=true)` executed first across all three 18-certificate Red-Team batches (`RT1`: `CERT-3500-101..116, 201..211`; `RT2B`: `CERT-3500-212..216, 301..306, 308..314`; `RT3`: `CERT-3500-315..316, 401..416`), stripping Pass 1 `dossier_markdown`, `short_gloss`, `linguistic_note`, and `analysis_notes` before any Pass 1 prose inspection.

## 1. Audit Summary Metrics

- **Total Certificates Audited**: `54 / 54` promoted from `discovered` to `agent_verified` (`0` unverified records remaining).
- **Final Record-Type Distribution**: `23` `attestation`, `19` `contextual_evidence`, `1` `hypothesis`, `11` `rejected_lead`.
- **Image-Rights & R2 Scan Gate**: `52` pre-1931 composite WebP proof plates hosted in Cloudflare R2 (`/scans/highfalutin/CERT-3500-*.webp`, all `<= 5 MB`) + `2` post-1930 external-link citations (`CERT-3500-409` Liberman 2010; `CERT-3500-412` Liberman/Miller 2023) carrying `scan.hosted_path = null` in strict compliance with the 1930 public-domain cutoff.
- **Composite R2 Proof Scans Rebuilt in Pass 2**: **`34` of `52` WebP plates rebuilt** (`6` in `RT1` + `18` in `RT2B` + `10` in `RT3`) to eliminate tight crops, add dated copyright versos or publisher title leaves, and pair multi-witness controls on high-legibility composite plates.

## 2. Key Blind Red-Team Corrections, Imprint Calibrations, and Diplomatic Rescues

| Certificate | Pass 1 Issue Detected Under Blind Inspection | Pass 2 Red-Team Remediation Applied |
| :--- | :--- | :--- |
| `CERT-3500-206` (`1836` *United States Songster*, p. 216) | Internet Archive scan `unitedstatessong00cinc` pairs `1836` J. A. James & Co. Ohio copyright verso (`leaf n3`) with U. P. James's `'No. 167 Walnut Street'` stereotype title imprint (`leaf n2`, occupied c. 1847–1889 per [publisher directory](https://19thcenturyjuvenileseries.com/publishers/james.html)). | Calibrated `date_display`, `source_publication`, and `analysis_notes` to distinguish the 1836 copyright plate from the 167 Walnut St. stereotype impression; rebuilt 3-panel WebP (`2000x927`) and preserved credit to [OED3's Sept. 2014 etymology note](https://www.oed.com/dictionary/highfalutin_adj). |
| `CERT-3500-208` (`Dec. 30, 1837` *Spirit of the Times*, p. 368) | Pass 1 normalized printed `'Capt. Pendyerit'` to `'Capt. Pennywit'` and softened punctuation in Pete Whetstone's *Little Rock* brass-band quote. | Restored exact printed ink `'Pendyerit [sc. Pennywit]'` and exact em-dashes; rebuilt unclipped proof scan (`1800x1603`). |
| `CERT-3500-210` (`May 18, 1839` *Spirit of the Times*, p. 123) | Internal letter dateline prints `'May 5, 1838'` (a compositor year-slip inside the May 18, 1839 Vol. IX, No. 11 issue). | Explicitly documented the internal `'1838'` dateline typo against the verified `May 18, 1839` masthead (`Trap A/C` safeguard) so no false `'1838'` claim can be inferred. |
| `CERT-3500-302` (`1855 [c. 1854]` T. Addison Richards, `'Rather highfaluted'`) | Pass 1 cited Leavitt & Allen's undated `379 Broadway` reissue (*American Scenery, Illustrated*, published `1856–1862` per [Leavitt & Allen directory](https://19thcenturyjuvenileseries.com/publishers/leavittallen.html)) as `[1854]`. | Replaced primary witness with Cornell's dated **1855** first issue ([`cu31924022037745`](https://archive.org/details/cu31924022037745/page/n44/mode/1up), *The Romance of American Landscape*, `'No. 27 Dey-Street'`, copyright `1854`, p. 37) and updated `publication_year` to `1855` (`sort_date: 1855-01-01`). |
| `CERT-3500-312` (`Feb. 6, 1875` *Tichborne Trial* Vol. I, `'more "falutin"'`) | Pass 1 recorded page `'p. lxxxv'` and omitted an internal line of the satirical verse. | Verified printed Arabic header **`103`** ([leaf `n112`](https://archive.org/details/trialatbarofsirr12orto/page/n112/mode/1up)), restored exact 4-line diplomatic text (`'With more "falutin" and brandy tears'`), and paired Minnie Gilmore (`1886`, p. 66). |
| `CERT-3500-314` (`1889` Farmer / `1893` Farmer & Henley) | Pass 1 gave `p. 296` for Farmer's *Americanisms—Old & New* (`1889`). | Corrected to printed **`p. 297`** ([leaf `n322`](https://archive.org/details/americanismsoldn00farmuoft/page/n322/mode/1up)) and paired Farmer & Henley Vol. III (`1893`, p. 308, [`HIGHFALUTE, verb.`](https://archive.org/details/slangitsanalogue03farmuoft/page/n314/mode/1up)) as the true dictionary verb baseline (confirming *OED Online* has no `highfalute, v.` entry). |
| `CERT-3500-315` (`1901 [fasc. Oct. 1898]` Murray *NED* Vol. V) | Pass 1 cited `p. 279` and omitted fascicle date. | Corrected to **`p. 280`**, col. 2 ([leaf `n301`](https://archive.org/details/newenglishdict05murrmiss/page/n301/mode/1up)) and documented original fascicle issue **October 1898** (*Heel–Hod*). |
| `CERT-3500-403` (`1905` *Dialect Notes* Vol. III, Part I) | Bound Vol. III covers `1905–1912` (`catalog_year: 1912`), risking a serial-volume date slip. | Verified Part I cover/running header (`1905`) for pp. 58 and 103, restored exact IPA (`Eləm Springz`, `reləmz`, `filəmz`, `ʊmbərelə`), and rebuilt 3-panel WebP. |
| `CERT-3500-407`, `410`, `413`, `414`, `416` | Minor page-citation or cropped-line slips (`Sewel p. 254` vs. `255`; clipped `'speedily evolved.'` in Barrère & Leland p. 461; missing Gould 1889 & Duane 1810 title panels). | Patched all page citations and diplomatic transcripts letter-for-letter against ink and uploaded rebuilt multi-panel WebP proof plates. |

## 3. Structural & Schema QA Gate Results

- `python3 scripts/validate_submission.py`: **PASSED (`0` errors)**
- `python3 scripts/validate_claims.py --require-all-cases`: **PASSED (`0` errors; all 9 claims SHA-256 fingerprinted)**
- `node scripts/validate-site.mjs`: **PASSED (`0` errors)**
- `node scripts/validate-claims.mjs`: **PASSED (`0` errors)**
- **Recommendation**: Advance `RUN-3500-highfalutin` to `STAGE_B_PACK_READY` and open Draft GitHub Pull Request on `radbot44/dragnet-etymology`.
