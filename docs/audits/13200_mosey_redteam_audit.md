# Blind Pass 2 Red-Team Audit Report — Case 13200: *mosey* (`TGT-149`)

- **Run ID**: `RUN-13200-mosey` | **Block**: `13200` | **Case Slug**: `mosey` | **Target**: `TGT-149`
- **Proposer Agent**: `gemini-proposer` (4 disjoint parallel discovery lanes: `c_0fe7624c7a4aa8c4`, `c_ef8c67270dd29cb5`, `c_2cdbb5b9dae0fe82`, `c_81d1c5e1f379c476`)
- **Independent Blind Red-Team Judge**: `Agent 13200-RT` (`c_9f118f755cb67796`, `blind_audit=True` — inspected stripped `blind_pass2_packet.json` and all 22 `2400x1650` RGB WebP letterpress plates + raw scans prior to viewing Pass 1 synthesis prose)
- **Next Pipeline Status**: `STAGE_B_PACK_READY` (`open_draft_pr=True` via Google Drive `dragnet_outbox`)
- **Audit Summary**: **25/25** Schema v3.0 citations audited (`10` `attestation`, `9` `contextual_evidence`, `2` `hypothesis`, `4` `rejected_lead`); **22/22** pre-1931 `2400x1650` RGB WebP proof plates (`<= 5 MB` each; `5.11 MB` combined) rebuilt and verified; **3/3** post-1930 dictionary references (`CERT-13200-405..407`) verified with `scan.hosted_path = null`; **10/10** Blind Pass 2 paleographic & column-locator remediations applied; **7/7** Claim Architecture v1.0 claims (`CLM-13200-001`..`007`) cryptographically stamped `independently_agent_reviewed` (`REV-13200-001-01`..`007-01`) with **0 errors** across `validate_claims.py --verify-fingerprints`, `validate_submission.py`, and `validate-site.mjs`.

---

## 1. Blind Trap A–D Verification Matrix (All 25 Citations)

| Cert ID | Date | Record Type | Verification Level | Blind Trap A–D Verdict & Applied Remediation |
| :--- | :--- | :--- | :--- | :--- |
| `CERT-13200-101` | `1829-12-30` | `attestation` | `agent_verified` | **PASS** — Masthead leaf `n0` verifies `No. 29.—VOL. 1. UNIVERSITY OF VIRGINIA. DEC. 30, 1829.` (correcting IA catalog `Vol 14`); leaf `n10` p. 459 col. 1 verifies `*Mosey. “To move off. Kentucky.` with unclosed opening double quote in physical ink. |
| `CERT-13200-102` | `1840` | `attestation` | `agent_verified` | **PASS (Trap A Calibrated)** — Title page leaf `n8` verifies `FIFTH EDITION. ... 1840.` (overriding IA catalog `1839`; 1st ed. copyright 1837/1838 noted in `edition_note`); pp. 13–14 verify `mosey` / `moseying` vs. `tortle`. |
| `CERT-13200-103` | `1841-08-12` | `attestation` | `agent_verified` | **PASS WITH LOCATOR FIX** — Page 2 col. 1 editorial masthead confirms `AUGUST 12, 1841`; Blind Pass 2 corrected column count from `p. 2, col. 4` to **`p. 2, col. 3`** (of 5) and rebuilt plate banner; physical ink prints `'mosey off'` despite raw OCR `'mosey of'`. |
| `CERT-13200-104` | `1848` | `attestation` | `agent_verified` | **PASS** — Title leaf `n4` verifies `1848`; p. 229 verifies `TO MOSEY. To be off ; to leave ; to sneak away` without postmaster or *vamos* claim. |
| `CERT-13200-105` | `1854` | `attestation` | `agent_verified` | **PASS WITH TRAP A & B FIX** — Dual-panel masthead displays undated T. B. Peterson title leaf `n8` alongside copyright leaf `n9` (`1846` Carey & Hart + `1854` Peterson re-entry), anchoring `publication_year = 1854`; Blind Pass 2 tightened exclamation spacing (`Oliphant! Lanty Olip-h-a-n-t!`). |
| `CERT-13200-106` | `1871` | `attestation` | `agent_verified` | **PASS** — Title leaf `n6` verifies `1871`; p. [21] (`n26`) verifies `The nigger has got to mosey / From the limits o’ Spunky P’int !` |
| `CERT-13200-107` | `1885` | `attestation` | `agent_verified` | **PASS** — Title leaf `n8` verifies 1st U.S. ed. `1885` (1884 copyright on `n9`); p. 308 (`n315`) verifies `So I’ll mosey along now, and smouch a couple of case-knives.` |
| `CERT-13200-108` | `1889` | `attestation` | `agent_verified` | **PASS WITH TRAP B FIX** — Title leaf `n8` verifies `1889`; Blind Pass 2 restored small-cap `MOSEY, TO.—` and explicit bracketed `[...]` ellipsis on p. 374, col. 1. |
| `CERT-13200-109` | `1903-05` | `attestation` | `agent_verified` | **PASS** — Title/copyright leaves `n10`/`n11` verify `Published May, 1903`; p. 124 (`n143`) verifies `“You fellows just mosey along up the trail. [...]”` |
| `CERT-13200-201` | `1921-10-30` | `attestation` | `agent_verified` | **PASS (NET NEW -39Y 1M 24D OED ANTEDATING)** — Front masthead leaf `n0` verifies `SUNDAY, OCTOBER 30, 1921` (`Vol. LXIII, No. 272`); leaf `n20` p. 21 col. 1 verifies `Jack grabbed Betsy Ann and said he'd take a mosey round and see if he couldn't spot a caribou.` |
| `CERT-13200-202` | `1829-12-16` | `contextual_evidence` | `agent_verified` | **PASS WITH TRAP B FIX** — Masthead leaf `n0` verifies `No. 27.—VOL. 1. ... DEC. 16, 1829.`; Blind Pass 2 restored printed double quotes and trailing semicolon (`To admire—“to like much, to be very fond of”—...;`). |
| `CERT-13200-203` | `1912` | `contextual_evidence` | `agent_verified` | **PASS** — Title leaf `n5` verifies `1912`; Vol. II p. 591 (`n34`) opens at `1836 ... So mosey off.—Phila. Public Ledger, Dec. 2.` |
| `CERT-13200-301` | `1842-03-31` | `contextual_evidence` | `agent_verified` | **PASS** — Composite Serial Set plate verifies `27th CONGRESS, 2d Session. Doc. No. 170.` (p. 1), `Medina | Ohio | Moses Wright | Rufus Ferry | June 3, 1829.` (p. 15), and `Medina | Ohio | Uriah H. Peak | Rufus Ferris | July 24, 1829.` (p. 18). |
| `CERT-13200-302` | `1859` | `hypothesis` | `agent_verified` | **PASS** — Title leaf `n6` verifies `SECOND EDITION ... 1859`; p. 281 (`n318`) verifies Ohio postmaster Moses narrative + separate `MOSEY SUGAR`. |
| `CERT-13200-303` | `1860-08` | `contextual_evidence` | `agent_verified` | **PASS** — Issue header leaf `n0` verifies `AUGUST, 1860.` (Vol. VI, No. XXXIV); p. 251 col. 2 (`n122`) verifies dismissal of `"absconding Mr. Moses"`. |
| `CERT-13200-304` | `1834-12` | `contextual_evidence` | `agent_verified` | **PASS WITH TRAP B FIX** — Issue masthead leaf `n0` verifies `Vol. IV. DECEMBER, 1834. No. 6.`; Blind Pass 2 restored printed colon (`answered Johnson :`) on p. 455 (`n42`). |
| `CERT-13200-305` | `1872` | `hypothesis` | `agent_verified` | **PASS WITH LOCATOR FIX** — Title leaf `n6` verifies `1872`; Blind Pass 2 tightened page locator from `pp. 137–138` to **`p. 137`** (`n142`) and rebuilt plate banner. |
| `CERT-13200-306` | `1905` | `contextual_evidence` | `agent_verified` | **PASS (Trap A Calibrated)** — Vol. IV title leaf `n5` verifies `1905` (overriding IA set-level `1898`); p. 167 col. 2 (`n178`) verifies `MOSE, v.` sense 3 (`mausin’ about`, c. 1902 s.Wor.) and `MOSEY, adj.1/2`. |
| `CERT-13200-401` | `1804-08-06` | `rejected_lead` | `agent_verified` | **FALSIFIED (Trap B/C)** — Physical ink prints `Moggy M‘Gilpin,` (turned apostrophe + comma restored) where dirty OCR read `Mcsey`. |
| `CERT-13200-402` | `1826-09-15` | `rejected_lead` | `agent_verified` | **FALSIFIED (Trap B/C + Locator Fix)** — Corrected column locator to **`p. 3, col. 3`** (rebuilt banner) and restored comma on `Dr. Mosely,` where dirty OCR read exact-spelling `DR.. Mosey`. |
| `CERT-13200-403` | `1829-04-09` | `rejected_lead` | `agent_verified` | **FALSIFIED (Trap B/C)** — Physical ink prints `Southbury---John Moseley.` (triple hyphen restored) where dirty OCR read `John Moseey`. |
| `CERT-13200-404` | `1837-04-22` | `rejected_lead` | `agent_verified` | **FALSIFIED (Trap B)** — Physical ink prints `New Orleans, April 14.—Money Market.—` where broken capital `N` hallucinated `MosEy Market`. |
| `CERT-13200-405` | `2026-06` | `contextual_evidence` | `externally_recognized` | **PASS (Rights Gate Compliant)** — Post-1930 OED Online `mosey, v.` reference (`scan.hosted_path = null`). |
| `CERT-13200-406` | `2025-06` | `contextual_evidence` | `externally_recognized` | **PASS (Rights Gate Compliant)** — Post-1930 OED Online `mosey, n.` (1960 baseline) reference (`scan.hosted_path = null`). |
| `CERT-13200-407` | `2026` | `contextual_evidence` | `externally_recognized` | **PASS (Rights Gate Compliant)** — Post-1930 *Green's Dictionary of Slang* `mosey, n.2` (24 Dec. 1960 baseline) reference (`scan.hosted_path = null`). |

---

## 2. Cryptographically Fingerprinted Claim Reviews (`public/claims/mosey.json`)

All seven active claims in `public/claims/mosey.json` were independently reviewed and cryptographically signed via `record_claim_review.py`:
- **`CLM-13200-001`** (`attestation`, `supported`, `REV-13200-001-01`): Upholds Dec. 30, 1829 *Virginia Literary Museum* Vol. 1, No. 29, p. 459, col. 1 open-scan baseline (`*Mosey. “To move off. Kentucky.`).
- **`CLM-13200-002`** (`antedating`, `supported`, `REV-13200-002-01`): Upholds Oct. 30, 1921 *The Daily Colonist* p. 21, col. 1 count-noun antedating (`take a mosey round`, `-39 years, 1 month, and 24 days` vs. Dec. 24, 1960 OED/HDAS/GDoS).
- **`CLM-13200-003`** (`historical_context`, `supported`, `REV-13200-003-01`): Upholds March 31, 1842 *H.R. Doc. No. 170* federal proof of Moses Wright's June 3 & July 24, 1829 Medina, Ohio postmaster turnover while bounding embezzlement vs. non-qualification.
- **`CLM-13200-004`** (`semantic`, `supported`, `REV-13200-004-01`): Upholds three-stage 1829–1903 semantic inversion across 9 primary scans (`CERT-13200-101`..`109`).
- **`CLM-13200-005`** (`rebuttal`, `supported`, `REV-13200-005-01`): Upholds chronological, geographical, and phonological rebuttal of Spanish *vamos* / *vamoose* aphesis.
- **`CLM-13200-006`** (`derivation`, `inconclusive`, `REV-13200-006-01`): Upholds calibrated `inconclusive` verdict between 1829 Moses/Mosey proper-name eponymy and unattested early British Midlands *mose about*.
- **`CLM-13200-007`** (`negative_evidence`, `supported`, `REV-13200-007-01`): Upholds 0-hit pre-1829 *American Stories* negative control and primary-ink falsification of `CERT-13200-401..404`.
