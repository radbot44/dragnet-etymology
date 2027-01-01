# DRAgNEt Pass 2 Blind Primary-Source Red-Team Audit Report — `rigmarole` (`TGT-059`, Block `13800`)

- **Run ID:** `RUN-13800-rigmarole`
- **Target:** `TGT-059` (`rigmarole`, permanent Block `13800`)
- **Proposer Agent:** `gemini-scheduled-proposer`
- **Red-Team Reviewer Agent:** `gemini-scheduled-redteam`
- **Audit Date:** `2026-12-31`
- **Scope:** 31 candidate citations audited blindly in two independent batches (Batch 1: 16 certificates; Batch 2: 15 certificates) prior to unblinding, including visual inspection of all 14 hosted pre-1931 WebP proof plates.

## 1. Blind Audit Summary & Material Corrections

| Category | Count | Key Red-Team Catches |
| :--- | :---: | :--- |
| Total certificates audited blindly | **31** | All 31 promoted to `agent_verified` with zero dropped records |
| Existing R2 WebP plates visually inspected | **14** | 13 verified byte-for-byte via SHA-256; **1 defective plate replaced** |
| Corrective proof plate generated | **1** | `CERT-13800-304` (Skeat 1882): original plate clipped upper half of bold `RIGMAROLE,`; replaced with crisp `2400x1650` RGB WebP (`309,304` B) |
| Critical textual / Trap A–C catches | **3** | `CERT-13800-408` (1916–1917 Garnett printings read `rigmarole`, disproving Gutenberg `#2554` `rigamarole` as a 1914 witness); `CERT-13800-313` (EDD Vol. V imprint `1905` vs. catalog `1898`); `CERT-13800-109` (restored Shakespeare 1594 *Lucrece* line 1745 `a watrie rigoll goes`) |
| `attested_form` & typography corrections | **13** | Corrected predecessor forms (`Ragman`, `ragmen`, `ragman roll`, `Ragemon le bon`, `rag man rolles`, `ragman`, `rageman`), transitional hyphens (`rig-me-role`, `rig-ma-role`), long-s (`dreſs`, `diverſion`, `perſon`, `nonſenſical`, `ſtory`), and `CERT-13800-403` opening quote |
| Schema reclassifications | **2** | `CERT-13800-409` (`hypothesis` -> `contextual_evidence`); `CERT-13800-303` (`attestation` -> `contextual_evidence`) |

## 2. Safeguard Compliance (Commit `6791d87`)

- **POS & Semantic Agreement:** Confirmed `CERT-13800-104` (Oct. 28, 1874 *New-York Daily Tribune*, `"A merry rumpus and rigmarole."`) denotes chaotic theatrical farce/buffoonery rather than OED's bureaucratic-procedure sense; conservatively bounded in `CLM-13800-006` (`partially_supported`), not claimed as a formal OED antedating.
- **Historical Typography & Normalized Absence Probes:** Both negative controls (`CERT-13800-306` Johnson 1755 Vol. 2, `11,654,956` chars; `CERT-13800-108` Grose 1785 1st ed., `367,422` chars) independently re-verified across 4 NFKD + long-s regexes (`0` hits).
- **Affirmative Counterevidence:** Rebuttal of cant `rig` + `roll` (`CLM-13800-005`) rests on affirmative primary ink in `CERT-13800-101` (1757 `Riggmonrowles` retaining medial `-mon-`) and `CERT-13800-402` (1785 Grose cant `RIG`).

## 3. Recovery & Fresh Frozen-Snapshot Claim Review (`2027-01-01`, Commit `675cbf0`)

- **Recovery Context:** The initial `2026-12-31` submission failed importer snapshot checks due to 17 citation fingerprint mismatches, one dependent claim mismatch, and an unlinked replacement plate on `CERT-13800-304`. All 31 normalized citations, all 14 content-addressed scan paths (`public/data/r2-scan-manifests/rigmarole.json`, including the repaired `CERT-13800-304` link), and revision-2 claims (`CLM-13800-001`..`005`, `007`, `008`) were frozen prior to fresh independent review; `CLM-13800-006` (rev 1, `REV-13800-006-01`) was preserved untouched.
- **Fresh Independent Review (`gemini-claim-reviewer-13800-v2`, `dragnet-pass2-frozen-review-675cbf0`):**
  - `CLM-13800-001` (rev 2, snapshot `087c7c8c...`): **Upheld** (`REV-13800-001-01`, `archival,transcription`) prior to `CLM-13800-004`. Verified 1757 `Riggmonrowles` on `CERT-13800-101.webp` (noting strip-01 crop below `LONDON:` and left-margin crop on leaf `n44`).
  - `CLM-13800-002` (rev 2, snapshot `31199531...`): **Upheld** (`REV-13800-002-01`, `archival,transcription`). Verified 1874 *Archaeologia Cantiana* IX print (`CERT-13800-201.webp`) separating c. 1735–36 MS composition from 1874 imprint.
  - `CLM-13800-003` (rev 2, snapshot `8b3d75aa...`): **Upheld** (`REV-13800-003-01`, `archival,structural`, with structured `review_checks.absence` covering 10 literal/NFKD/long-s probe forms across Johnson 1755 Vol. 2 and Grose 1785 1st ed. vs. Grose 1788/1796 plates).
  - `CLM-13800-004` (rev 2, snapshot `c5c594f6...`): **Upheld** (`REV-13800-004-01`, `archival,transcription,linguistic_argument`) after `CLM-13800-001`. Verified all six hosted plates including replacement `CERT-13800-304.webp` (zero clipping on `RIGMAROLE,`).
  - `CLM-13800-005` (rev 2, snapshot `d3eb8397...`): **Upheld** (`REV-13800-005-01`, `archival,linguistic_argument`, with structured `review_checks.counterexample` grounded in affirmative 1757 `Riggmonrowles` ink on `CERT-13800-101`).
  - `CLM-13800-006` (rev 1, snapshot `f2c8627b...`): **Preserved intact** (`REV-13800-006-01`, `uphold`).
  - `CLM-13800-007` (rev 2, snapshot `64a834ef...`): **Upheld** (`REV-13800-007-01`, `archival,transcription`). Verified 1842 Lover `rigmarolish` (`CERT-13800-403.webp`) and 1846 Poe `rigmarolic` (`CERT-13800-404.webp`).
  - `CLM-13800-008` (rev 2, snapshot `2233b6ec...`): **Upheld** (`REV-13800-008-01`, `archival,transcription`). Verified 1916–1917 Garnett printings (`CERT-13800-408`) and Trap A/C controls (`CERT-13800-313`, `CERT-13800-109`).
- **Validators Passed:** `record_claim_review.py --verify-fingerprints`, `validate_claim_history.py HEAD`, `validate-claims.mjs`, and `validate_claims.py` all passed with `8/8` active reviewed claims and `0` stale reviews.

## Editorial corrections before publication · 2027-01-01

The results above describe the [reviewed draft](https://github.com/radbot44/dragnet-etymology/blob/718028b9895392d6d955f93be008792c91b69048/public/claims/rigmarole.json). The revised edition retains those findings here for audit.

- **Foote.** The original plate cut off the imprint and the beginning of three lines. The full [title leaf](https://archive.org/details/bim_eighteenth-century_the-author-a-comedy-of_foote-samuel_1757/page/n0) shows the London imprint and M.DCC.LVII. The full [page 22](https://archive.org/details/bim_eighteenth-century_the-author-a-comedy-of_foote-samuel_1757/page/n44) shows “al- / ways running”. The revised plate and transcription for `CERT-13800-101` restore this context. The spelling *Riggmonrowles* is unchanged.
- **Dictionaries.** The Johnson search covers volume 2. The title page reproduced on `CERT-13800-402` establishes 1785 for the same Grose copy searched in `CERT-13800-108`. The searches establish what the digitized text returned. The date of Grose’s entry for *rig* cannot date its first use in speech.
- **Review history.** Claims 001–005 return to unreviewed status at revision 3 because their materials changed. The draft approvals apply to revision 2 only. Claims 006–008 retain their original reviews. Claim 008 already distinguishes *rigmarole* in the three printings from *rigamarole* in the digital text.

## Source review after publication · 2027-01-01

The revision 3 reviews upheld the bounded searches in claim 003 and requested changes to claims 001, 002, 004 and 005. The earlier description of scan n44 as page 22 is superseded.

- **Foote.** The marginal numbers on [n40](https://archive.org/details/bim_eighteenth-century_the-author-a-comedy-of_foote-samuel_1757/page/n40) through n48 advance on alternate images. The dialogue on n44 is on fol. 22r. The replacement plate identifies the leaf and keeps the London imprint visible.
- **Pegge.** [Skeat’s introduction](https://archive.org/details/archaeologiacant09kent_0/page/n189/mode/1up) dates the glossary. The entry on p. 95 is undated. The replacement plate leaves the next headword clear. Scan n234 opens printed page 95 directly. The archive’s page-number lookup returned p. 85 instead, so claims citing this record were reviewed again against the corrected link. No inference about the edition used by OED Online is required.
- **Halliwell.** The volume II [title leaf](https://archive.org/details/halliwellarchaicandprovincialwords02/page/n6) bears 1847. The entry on pp. 663–664 distinguishes Skelton’s list from the play’s complaint, and [p. 685](https://archive.org/details/halliwellarchaicandprovincialwords02/page/n212) gives two senses of rigmarole. Review of revision 4 prompted comparison of the italic spacing in *ragmon* and *ragman*. Revision 5 of claim 004 introduced a qualified reading. Revision 6 aligns the commentary and evidence description with that reading. The argument does not depend on word division.
- **Slang.** Grose’s date applies to his definition. [Jamieson’s examples](https://archive.org/details/etymologicaldict02jami/page/n76) fall under *M.* and include *hash-me-thram*. The argument about the medial letters is independent of when slang *rig* first circulated.

The claim ledger preserves the earlier objections and binds each new decision to the evidence inspected for that revision.

The [intermediate review ledger](https://github.com/radbot44/dragnet-etymology/blob/2e21bf6cdb5cadf24f052caf10c31130797fb5ed/public/claims/rigmarole.json) preserves the unpublished revision 4 approvals REV-13800-001-03, REV-13800-002-03 and REV-13800-005-03 with their original fingerprints. They apply only to the draft with the page-number URL. The publication ledger retains the objections and records fresh decisions for the direct scan link.
