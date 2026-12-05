# 9706 Independent Blind Red-Team Audit Report — `quiz` (`TGT-114`, Case 9800)

- **Red-Team Auditor**: `gemini-redteam-quiz` (4 isolated blind batches `9700-RT1..RT4` operating strictly from stripped `9703_quiz_blind_redteam_brief.json` with zero access to Pass 1 prose, notes, or WebP plates)
- **Scope**: `72` candidate citations (`CERT-9800-101..418`): `12` post-1930 reference baselines + `60` pre-1931 primary archival scans
- **Outcome**: `72/72` promoted to `agent_verified` (`36` `attestation`, `23` `contextual_evidence`, `3` `hypothesis`, `10` `rejected_lead`); `60/60` pre-1931 `2400x1650` RGB WebP plates rebuilt from scratch (`0/60` SHA-256 collisions with Pass 1); `0` errors across all 5 validators.

## Key Adversarial Corrections Executed Across Batches RT1–RT4

1. **Five Broken / Off-by-N Internet Archive BookReader `source_url` Remediations (`RT4`)**:
   - `CERT-9800-404` (*Anthologia Hibernica*, Dec. 1793, p. 456): Fixed 11-leaf offset (`n518` -> `n507`, `sig. [3M4v]`).
   - `CERT-9800-410` (*American Journal of the Medical Sciences*, Jan. 1866, p. 222): Fixed off-by-one leaf (`n224` -> `n223`, `sig. [14_7v]`) and identified reviewer `[Ruschenberger, W. S. W.]` (`"W. S. W. R."`).
   - `CERT-9800-412` (*The Nondescript*, Nov. 18, 1813, p. 6): Fixed off-by-one leaf (`n470` -> `n469`, `sig. [B3v]`), purged ghost author `[Thurtle, Dearia]` -> `[Devis, —]`, and upgraded `sort_date` to `1813-11-18`.
   - `CERT-9800-414` (*Albany Medical College Catalogue*, April 19, 1899): Fixed off-by-one leaf (`n53` -> `n52`, `[p. 43]`) and upgraded `sort_date` to `1899-04-19`.
   - `CERT-9800-417` (*General Stud Book*, Vol. III, 1839, p. l): Fixed off-by-one leaf (`n52` -> `n51`, `sig. [e1v]`).
2. **Pagination, Gathering-Signature & Facsimile Audits (`RT1` & `RT3`)**:
   - `CERT-9800-313` (Smart 1836 *Walker Remodelled*): Overturned Pass 1 `"unpaginated"` claim by recovering printed `p. 507` (`sig. [2K6r]`) at foot of col. 1 and restoring omitted `Quiz'-zing` subentry and manicule.
   - `CERT-9800-304` (Grose 1785 *Vulgar Tongue*): Authenticated S. Hooper `M DCC LXXXV` first-edition letterpress (`sig. [T3r]`) against Hotten's c. 1868–1869 Chiswick facsimile.
   - `CERT-9800-112` (*Sequel to Munchausen*, 1792): Upgraded `sort_date` to `1792-11-01` via Hogarth's Act frontispiece imprint (`sig. [P5v]–[P6r]`).
   - `CERT-9800-113` (*Sporting Magazine*, Nov. 1793): Corrected headline to `"Advice to all Honest Bucks and Bloods"`, engraved title numeral to `MDCCXCIIII.`, and starred pagination to `p. 104*`.
   - `CERT-9800-114` (*Northanger Abbey*, 1818): Corrected octavo miscalculation `[E8v]` to 12mo-in-12s `sig. [E12r]–[E12v]`.
   - `CERT-9800-115` (*Gradus ad Cantabrigiam*, 1803): Removed unsubstantiated `[Dickinson, Robert]` attribution and upgraded `sort_date` via Nov. 12, 1802 Dedication (`sig. [H6v]`).
   - `CERT-9800-117` (*Yankey in London*, Sept. 23, 1809): Corrected `Letter XXIII` -> `Letter XXX` and upgraded `sort_date` to `1809-09-23` from District of NY copyright deposit (`sig. [I2v]`).
3. **Cross-Column, Cross-Rule & Dispatch-Date Fixes (`RT2` & `RT4`)**:
   - `CERT-9800-205` (*Elizabeth-Town Gazette*, Feb. 8, 1820): Corrected Washington letter dateline from `Jan. 28` to `Jan. 25`.
   - `CERT-9800-216` (*Chronicle-Argonaut*, Nov. 1, 1890): Excised unrelated sentence spliced across a centered horizontal column rule.
   - `CERT-9800-415` (*Elizabeth-Town Gazette*, Aug. 3, 1819): Corrected cross-column advertiser misreading (`James Moore` -> `Moses Chandler`, dated `June 28, 1819`).
