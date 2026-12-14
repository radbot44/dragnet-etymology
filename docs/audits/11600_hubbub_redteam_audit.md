# DRAgNEt Pass 2 Isolated Blind Adversarial Red-Team Audit Report — Case 11600: `hubbub` (`TGT-046`)

- **Run ID**: `RUN-11600-hubbub` · **Target ID**: `TGT-046` · **Case Slug**: `hubbub`
- **Proposer Agent (Pass 1)**: `gemini-interactive-proposer` (`4` non-overlapping shards `11400-A..D`)
- **Blind Red-Team Auditor (Pass 2)**: `gemini-redteam-11400` (`4` isolated blind batches `11400-RT1..RT4` reading prose- and plate-stripped `11403_hubbub_blind_redteam_brief.json` after physical deletion of all Pass 1 files and Pass 1 WebP scans from `./scratch`)
- **Citation Audit Outcomes (`61 / 61` Audited)**: **`20` `CONFIRMED`**, **`41` `REMEDIATED_AND_CONFIRMED`**, **`0` `REJECTED`**
- **Proof-Plate Rebuild Verification**: **`52 / 52` pre-1931 `2400x1650` RGB WebP proof plates freshly rebuilt from primary archival scans (`0 / 52` SHA-256 overlaps with Pass 1)**; all **`9 / 9` post-1930 records** strictly enforce `scan.hosted_path = null` (`post_1930_external_link_only`).
- **Claim Review Outcomes (`10 / 10` Active Claims)**: `CLM-11600-001` through `CLM-11600-010` cryptographically fingerprinted and upheld via `REV-11600-001-01` through `REV-11600-010-01` (`100.0%` `independently_agent_reviewed`, `0` stale fingerprints).

## 1. Key Forensic & Bibliographic Remediations Caught by Blind Pass 2

1. **Batch `11400-RT1` (`CERT-11600-101..116`: `5 CONFIRMED`, `11 REMEDIATED_AND_CONFIRMED`, `0 REJECTED`)**:
   - **`CERT-11600-108` (Dec. 22, 1555 W. Waterman *Fardle of Facions*)**: Visual blackletter audit confirmed colophon `The .xxii. daye of December. ANNO DOMINI, M. D. LV.` (`leaf n357`), remediated `bealy bounsing` to physical blackletter **`bealy bownsing chiere`** on `sig. G.ii.` recto (`leaf n98`), and corrected the *Chapitre vi* heading from Chap. `iiii` (*'Of Aethiope...'*) to printed **`'Of the Poeni, and thother peoples of Aphrique'`**.
   - **`CERT-11600-109` (July 1520 J. Boemus *Omnium gentium mores*)**: Verified Grimm & Wirsung Augsburg colophon (`leaf n169`), corrected signature on `Fol. XVI`r (`leaf n38`) from `sig. C.iiij.` to printed **`sig. C iij`**, and aligned *Caput Sextum* heading (`'De Poenis & caeteris Aphricae populis'`).
   - **`CERT-11600-110..116` (`1577` Holinshed/Stanyhurst, `1581` Bell, `1596` Norden, `1617` Rich, `1623` Shakespeare First Folio, `1633` Ware/Spenser)**: Verified every title page and target page, removing an unprinted `'Chapter 4'` label on Norden's unchaptered 1596 treatise (`sig. I1v`, `p. 58`) and tightening exact page/column line counts across `1577`, `1581`, `1617`, `1623`, and `1633`.
2. **Batch `11400-RT2` (`CERT-11600-201..216`: `8 CONFIRMED`, `8 REMEDIATED_AND_CONFIRMED`, `0 REJECTED`)**:
   - **`CERT-11600-201` (`1634` W. Wood *New Englands Prospect*)**: Caught and stripped a trailing catchword duplicate `"Hub,"` at the foot of `p. 85` (`sig. M3r`) anticipating `sig. M3v`.
   - **`CERT-11600-208` (`1689` [J. Farewell] *The Irish Hudibras*)**: Caught three physical-ink details: `p. 25` (`sig. E1r`) prints single-hyphenated **`"Hub bub-boo"`** (open space after `Hub`), imprimatur leaf `n1` dates licensing to **`May the 25th. 1689.`** (`sort_date: "1689-05-25"`), and title leaf `n2` prints `"VIRGIL's Aeneids"`.
   - **`CERT-11600-209` (`1707` [J. Michelborne] *Ireland Preserv'd*) & `CERT-11600-215` (`1900` L. C. Pickett *Yule Log*)**: Corrected Michelborne's divisional locus on leaf `n221` from `Part I, Act III, p. 50` to **`Part II, Act II, p. 50`**, and fixed Pickett's unmapped page URL from `/page/19/mode/1up` to **`/page/n27/mode/1up`**.
3. **Batch `11400-RT3` (`CERT-11600-301..315`: `6 CONFIRMED`, `9 REMEDIATED_AND_CONFIRMED`, `0 REJECTED`)**:
   - Caught and remediated **six Internet Archive leaf-offset URLs and gathering signatures** across early dictionaries and statutes: `CERT-11600-303` (`1765` Irish Statutes `10 Hen. VII c. 20` p. 55: `n101` -> **`n102`**, `sig. O2r`), `CERT-11600-306` (`1892` Meyer glossary locus `p. 159` -> **`p. 156`**), `CERT-11600-307` (`1817` O'Reilly `sig. B2r` -> **`sig. C1v`**), `CERT-11600-311` (`1599` Kilianus p. 190: `n212` -> **`n213`**), `CERT-11600-312` (`1671` Skinner *Hurly Burly*: `n288` -> **`n290`**, `sigs. Ccc 1r & Ccc 2r`), `CERT-11600-313` (`1721` Bailey *HUBBUB*: `n437` -> **`n438`**, `sig. Ggg3r`), `CERT-11600-314` (`1755` Johnson 2nd ed. *HU'BBUB*: `n1026` -> **`n1027`**, `sig. 11O2r`), and `CERT-11600-315` (`1808` Jamieson *HUBBILSCHOW*: `n686` -> **`n687`**, `sig. 4H3v`).
4. **Batch `11400-RT4` (`CERT-11600-401..414`: `1 CONFIRMED`, `13 REMEDIATED_AND_CONFIRMED`, `0 REJECTED`)**:
   - Caught and remediated **three Internet Archive leaf-offset URLs** (`CERT-11600-402` `1480` Niger *bubul/cus*: `n326` -> **`n322`**, Book VI Cap. II; `CERT-11600-405` `1599` Geneva Bible *who hath*: `n802` -> **`n803`**, NT `fol. 82v`; `CERT-11600-411` Dec. `1541` Richard Grafton Great Bible *Hobab*: `n133` -> **`n134`**, `Fo. lvii r`), verified the exact **January 16, 1507** Venice Pliny colophon (`anno domini .1507. die .xvi. Ianuarii.`, `CERT-11600-403`), and tightened incunabular foliation on Creussner's `1477` Nuremberg Innocent III (`fol. 4r`, `CERT-11600-401`).

## 2. Five-Gate Repository Validation Summary

- `scripts/validate_claims.py`: `CLAIM_SCHEMA_AND_GRAPH_CHECKS_PASSED` (`10/10` Case 11600 claims, `0` errors, `0` stale)
- `scripts/record_claim_review.py --verify-fingerprints`: `REVIEW_FINGERPRINTS_VERIFIED` (`REV-11600-001-01..010-01` by `gemini-redteam-11400`, `100%` `independently_agent_reviewed`)
- `scripts/validate_submission.py`: `STRUCTURAL_AND_SCHEMA_CHECKS_PASSED` (`61` citations, `52` pre-1931 scans, `0` errors)
- `scripts/validate-site.mjs`: `STRUCTURAL_AND_SCHEMA_CHECKS_PASSED` (`0` errors)
- `10_dragnet_batch_sync_v2_6_3_y10k.py pack-outbox-pass2 --open-draft-pr`: `ok: true`
