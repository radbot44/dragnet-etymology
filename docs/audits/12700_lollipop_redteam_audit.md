# Blind Red-Team Pass 2 Audit Report — Case 12700: `lollipop` (`TGT-077`)

> This report records the submitted draft. For subsequent corrections and the current assessment, see the [published case](/cases/lollipop/?view=monograph) and its claim revision histories.

- **Run ID:** `RUN-12700-lollipop` (Provisional Block `12700`)
- **Target:** `TGT-077` (`lollipop`, category `dialect_shift`, baseline `1784`)
- **Pass 1 Proposer Agent:** `carbon-proposer`
- **Pass 2 Blind Red-Team Reviewer:** `carbon-redteam` (3 fresh blind subagent batches inspecting stripped citations and all 31 composite `2400x1650` RGB WebP proof plates with zero access to Pass 1 `dossier.md` or proposer commentary)
- **Audit Completion Date:** `2026-12-19`
- **Final Ledger Tally:** **36 Schema v3.0 `CitationRecord`s** (`19` surviving `attestation`, `16` `contextual_evidence` [11 pre-1931 plates + 5 post-1930 reference links], `1` `rejected_lead`) and **7 `independently_agent_reviewed` Schema v1.0 Claims** (`CLM-12700-001` through `CLM-12700-007`; `REV-12700-001-01` through `REV-12700-007-01`).

## 1. Executive Summary of Blind Red-Team Audit Outcomes

Three independent blind Red-Team subagents audited all 36 candidate records across Traps A (edition/reprint/undated-imprint misdating), B (physical ink vs. dirty OCR and Panel 3 crop completeness), C (proper-noun/homograph controls), and D (folk-etymology/modern-apparatus leakage), supplemented by Document AI Enterprise OCR title-page verification on book imprints:

1. **Upheld Major Antedatings & Commercial Provenance Recoveries:**
   - **`CERT-12700-401` (`1796`, William Thomas Beckford, *Modern Novel Writing*, Vol. II, p. 11, `"a lordly lollypop"` — UPHELD, `CLM-12700-001`):** Physical Vol. II title page verified on leaf `n0` (`LONDON: PRINTED FOR G. G. AND J. ROBINSON. MDCCXCVI.`). Antedates OED3 `lollipop, n.` Sense 2.a (`1830`, *The Yahoo*, `CERT-12700-402`) by **34 years** and *Green's Dictionary of Slang* (`1798`, *Hilaria*, `CERT-12700-453`) by **2 years**.
   - **`CERT-12700-107` (`March 21, 1918`, Wilmington *Every Evening*, p. 10, col. 4, `"your lollypop stick"` — UPHELD with punctuation fix, `CLM-12700-002`):** Physical scan prints `(Copyright, 1918, by the McClure Newspaper Syndicate.)` at column foot and NDNP reel path `1918032101:0617` fixes the exact March 21, 1918 issue date. Antedates OED3 `lollipop stick, n.` (`1921`, *Boston Globe*, `CERT-12700-452`) by **3 years**.
   - **`CERT-12700-103`–`CERT-12700-106` (`Nov. 10, 1903` – `Sept. 16, 1904`, New Haven & Newtown, CT newsprint — UPHELD, `CLM-12700-004`):** Running mastheads verified on all four plates, proving New Haven `"lolly-pop"` parties (`Nov. 10, 1903`) and competing Savin Rock Old Mill giveaways by Hauff (`July 25, 1904`) and Bradley & Smith (`"Lolly Pop" day`, `July 27, 1904`) **four years earlier** than George Smith's popular 1908 coinage story (`CERT-12700-455`).

2. **Trap A Imprint Demotions, Date Corrections & Rejections Caught by Blind Red-Team:**
   - **3 Undated Chapbooks Demoted (`attestation` -> `contextual_evidence`, `masthead_date_verified: false`):**
     - `CERT-12700-201` (`?1780`, W. Lane's `"A New Edition"` of *The Festival of Momus*): Title leaf `n1` prints no calendar year.
     - `CERT-12700-202` (`c. 1795`, Ann Lemoine's *Laugh When You Can*): Title leaf `n2` prints no calendar year.
     - `CERT-12700-205` (`c. 1823`, E. Wallis's *Cuffy the Negro's Doggrel Description of the Progress of Sugar*): Engraved title leaf `n2` prints no calendar year.
   - **2-Year Physical Title-Page Tightening (`1888 -> 1886`) & Promotion (`CERT-12700-304`):** Blind Red-Team inspection of F. T. Elworthy's *The West Somerset Word-Book* title leaf `n2` discovered that the physical English Dialect Society Series C No. 50 imprint explicitly prints **`1886.`** (not the `1888` series-binding date); updated to `1886` and promoted to `attestation` alongside Halliwell `1847` (`CERT-12700-303`, `MDCCCXLVII` verified on leaf `n6`), *Chambers's Journal* `Feb. 2, 1889` (`CERT-12700-208`), and *Boston American* `Aug. 10, 1913` (`CERT-12700-209`).
   - **Dual Trap A + Trap B Falsification (`CERT-12700-407`, `rejected_lead`):** Internet Archive's `"1800"` catalog date for Caxton Publishing Co.'s undated reprint of W. M. Thackeray's *Roundabout Papers* is refuted on leaf `n116` by printed footnote `"Written in July, 1861."` and a 1929 library stamp, while `"Lord Lollypop"` is absent from the cropped page.

3. **Trap B Diplomatic Transcription & Column Fixes Applied:**
   - `CERT-12700-101` (`Jan. 20, 1838`, *The Native American*): Corrected `page_and_column` from `p. 1, col. 4` to `p. 1, col. 6`.
   - `CERT-12700-103` (`Nov. 10, 1903`, *Morning Journal and Courier*): Removed spurious `"to"` absent from physical newsprint (`"was given Miss Florence"`).
   - `CERT-12700-107` (`Mar. 21, 1918`, *Every Evening*): Restored trailing comma `"If you wish,"`.
   - `CERT-12700-201` & `CERT-12700-301`: Preserved eighteenth-century medial long-`s` (`"ſomething"`, `"ſucking"`, `"ſugar-candy"`, `"ſalivated"`, `"purchaſed"`).
   - `CERT-12700-303`, `CERT-12700-304`, `CERT-12700-305`, `CERT-12700-306`, `CERT-12700-402`, `CERT-12700-406`: Restored exact parentheses `(1)`/`(2)`, Glossic middle dots `[laul·ipaup]`, breve `(LĂUL.I)`, em-dashes, and unclipped Panel 3 boundaries (`CERT-12700-307`, `CERT-12700-308`, `CERT-12700-309`).

## 2. Record-by-Record Blind Audit Disposition Table

| Cert ID | Date | Source | Attested Form | Pass 2 Type | Masthead Verified | Blind Red-Team Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `CERT-12700-201` | `?1780` | *The Festival of Momus* (W. Lane) | `lollypops` | `contextual_evidence` | `false` | Demoted (undated W. Lane title page); long-`s` restored |
| `CERT-12700-302` | `1788` | Grose *Vulgar Tongue* 2nd ed. | `LOLLPOOP` (0x) | `contextual_evidence` | `true` | Upheld 1788 negative ceiling (`M.DCC.LXXXVIII` on leaf `n4`) |
| `CERT-12700-202` | `c. 1795` | *Laugh When You Can* (Ann Lemoine) | `lolly pops` | `contextual_evidence` | `false` | Demoted (undated Ann Lemoine chapbook title page) |
| `CERT-12700-301` | `1796` | Grose *Vulgar Tongue* 3rd ed. | `LOLLIPOPS` | `attestation` | `true` | Upheld (`1796` leaf `n7`); long-`s` restored |
| `CERT-12700-401` | `1796` | Beckford *Modern Novel Writing* II:11 | `lollypop` | `attestation` | `true` | Upheld (`MDCCXCVI` leaf `n0`); **-34y vs. OED3 1830** |
| `CERT-12700-204` | `1815` | *Observant Pedestrian Mounted* I:146 | `lolly-pop merchant` | `attestation` | `true` | Upheld (`1815` leaf `n6`, OED3 C.1.a baseline) |
| `CERT-12700-205` | `c. 1823` | *Cuffy... Progress of Sugar* (E. Wallis) | `lollypop` | `contextual_evidence` | `false` | Demoted (undated E. Wallis engraved title page) |
| `CERT-12700-206` | `1829-02-21` | *The Censor* No. 13, p. 199 | `lollipop shop` | `attestation` | `true` | Upheld (`FEB. 21st, 1829` leaf `n0`) |
| `CERT-12700-402` | `1830` | [Watts] *The Yahoo*, p. 67 | `lollypop` | `attestation` | `true` | Upheld (`1830` leaf `n5`, OED3 Sense 2.a baseline) |
| `CERT-12700-403` | `1837` [1834] | Fonblanque *Seven Administrations* III:13 | `lollipop stalls` | `attestation` | `true` | Upheld (`1834.]` header in 1837 Bentley Vol. III) |
| `CERT-12700-101` | `1838-01-20` | *The Native American* (D.C.), p. 1/6 | `lollypop` | `attestation` | `true` | Upheld; column fixed `col. 4 -> col. 6` |
| `CERT-12700-303` | `1847` | Halliwell *Archaic & Provincial* II:527 | `LOLLIPOP` | `attestation` | `true` | Promoted (`MDCCCXLVII` leaf `n6`); `(1)`/`(2)` fixed |
| `CERT-12700-404` | `1851` | H. Coleridge *Essays & Marginalia* II:32 | `lolly-pop` | `attestation` | `true` | Upheld (`1851` leaf `n4`, OED3 C.1.b baseline) |
| `CERT-12700-102` | `1856-06-13` | *The Nevada Journal* (CA), p. 2/4 | `lolly pop` | `attestation` | `true` | Upheld (`June 13` header + `June 11th, 1856` dateline) |
| `CERT-12700-405` | `1860` | J. G. Holland *Miss Gilbert's Career*, p. 220 | `lollypop` | `attestation` | `true` | Upheld (`1860` 1st-ed. title leaf `n11`) |
| `CERT-12700-407` | `1861-07` | Thackeray *Roundabout Papers* (Caxton) | `Lord Lollypop` | `rejected_lead` | `false` | Rejected (IA misdated `1800`; `Written in July, 1861.`) |
| `CERT-12700-308` | `1875` | Smart & Crofton *English Gypsies*, p. 104 | `Lólo` (0x candy) | `contextual_evidence` | `true` | Upheld (`1875` leaf `n5`); Romani negative control |
| `CERT-12700-309` | `1875` | Smart & Crofton *English Gypsies*, p. 122 | `lólo-póbo` ('orange') | `contextual_evidence` | `true` | Upheld (`1875` leaf `n5`); refutes candy-apple myth |
| `CERT-12700-304` | `1886` | Elworthy *West Somerset Word-Book*, p. 444 | `LOLLIPOP` | `attestation` | `true` | Promoted & Trap A tightened **`1888 -> 1886`** (`leaf n2`) |
| `CERT-12700-208` | `1889-02-02` | *Chambers's Journal* Vol. 6 No. 266, p. 76 | `lollipop` | `attestation` | `true` | Promoted (`FEB. 2, 1889` masthead); restored `'If '` |
| `CERT-12700-406` | `1890` | J. Payn *Mystery of Mirbridge*, p. 31 | `lollipop` | `contextual_evidence` | `false` | Upheld contextual gloss (`lollipop or suckabob`) |
| `CERT-12700-305` | `1894` | Heslop *Northumberland Words* II:455 | `LOLLY` ('tongue') | `contextual_evidence` | `true` | Upheld (`1894` leaf `n4`); dialect boundary control |
| `CERT-12700-306` | `1899` | Dickinson & Prevost *Cumberland*, p. 202 | `Lolly` ('tongue') | `contextual_evidence` | `true` | Upheld (`1899` leaf `n6`, citing 1876 *Cumbriana*) |
| `CERT-12700-307` | `1902` | Wright *English Dialect Dict.* III:644 | `LOLLY` (`sb.1`) | `contextual_evidence` | `true` | Upheld (`1902` title leaf); northern ceiling control |
| `CERT-12700-103` | `1903-11-10` | *Morning Journal & Courier* (New Haven) | `lolly-pop` | `attestation` | `true` | Upheld (`NOV. 10, 1903` header); fixed spurious `'to'` |
| `CERT-12700-104` | `1904-07-25` | *Morning Journal & Courier* (New Haven) | `lolly pop` (Hauff) | `attestation` | `true` | Upheld (`JULY 25, 1904` header) |
| `CERT-12700-105` | `1904-07-27` | *Morning Journal & Courier* (New Haven) | `Lolly Pop` (B&S) | `attestation` | `true` | Upheld (`JULY 27, 1904` header, 4y before 1908) |
| `CERT-12700-106` | `1904-09-16` | *The Newtown Bee* (CT), p. 5, col. 3 | `lollypop` (on stick) | `attestation` | `true` | Upheld (`SEPT. 16, 1904` header) |
| `CERT-12700-209` | `1913-08-10` | *Boston American*, p. 2-B | `lolly pops` | `attestation` | `true` | Promoted (`AUG. 10, 1913` header; `"all day suckers"`) |
| `CERT-12700-107` | `1918-03-21` | *Every Evening* (Wilmington, DE), p. 10/4 | `lollypop stick` | `attestation` | `true` | Upheld (`1918` McClure notice); **-3y vs. OED3 1921** |
| `CERT-12700-207` | `1923-12` | *Manufacturing Confectioner* 3(12):6 | `LOLLY POPS` | `contextual_evidence` | `true` | Upheld (`December, 1923` footer) |
| `CERT-12700-451..455` | `2021–2026` | OED3 (`x2`), Green's, Etymonline, CTHistory | Reference baselines | `contextual_evidence` | `false` | Upheld (`scan.hosted_path: null` post-1930 policy) |

## 3. Validator Verification Summary

- `validate_claims.py --root scratch/repo --require-all-cases`: **0 errors** (7/7 active claims `independently_agent_reviewed` by `carbon-redteam`).
- `record_claim_review.py --root scratch/repo --slug lollipop --verify-fingerprints`: **0 errors** (all SHA-256 content and evidence fingerprints match).
- `validate_submission.py`: **0 errors** (`STRUCTURAL_AND_SCHEMA_CHECKS_PASSED`).
- `node scripts/validate-site.mjs`: **0 errors** (isolated R2 manifest shard `public/data/r2-scan-manifests/lollipop.json` verified, shared `r2-scan-manifest.json` untouched `{}`).
