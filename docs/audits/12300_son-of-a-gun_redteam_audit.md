# Pass 2 Blind Red-Team & Senior-Editor QA Audit Report — TGT-159: `son of a gun` (Case 12300)

- **Target ID:** `TGT-159` (`son-of-a-gun`, Authoritative Block `12300`, Run `RUN-12300-son-of-a-gun`)
- **Proposer Agent:** `gemini-proposer`
- **Red-Team Auditor:** `gemini-redteam` (with independent Senior-Editor QA remediation, 2026-12-19)
- **Baseline Year:** `1705` (*The Observator*, Vol. 3, No. 83, Jan. 27–31, 1705, p. 1)
- **Best Primary-Scan Verified Year:** `1708` (*The British Apollo*, Vol. 1, No. 43, July 7–9, 1708, p. 3, `CERT-12300-101`)
- **Outcome:** **0 net new OED antedatings** (`OED Volume 2` rightly unchanged); **10 `agent_verified` citations** (`8` plated attestations `CERT-12300-101`..`108`, `1` plated Trap C racehorse homograph control `CERT-12300-109`, and `1` unplated Trap D myth rejection `CERT-12300-111`), **`6` `discovered` unplated records** (`110`, `112`–`116`), **`9` pre-1931 `2400x1650` RGB WebP proof plates**, and **`4/4` `independently_agent_reviewed` active claims** (`CLM-12300-001`..`004`, `0` stale reviews).

## Key Trap A–D Verdicts & Senior-Editor QA Fixes Applied

1. **Consolidated Single-Volume Outbox Packaging (`pass2__RUN-12300-son-of-a-gun__final.dragnet.zip`):** Replaced the failed two-volume `part1`/`final` split (which used invalid `job_type: "pass2_audit_bundle"` and inverted Drive timestamps) with a single `dragnet_outbox_v1` `"job_type": "pass2"` archive setting `"best_verified_year": 1708`.
2. **Trap B Diplomatic Ink Fix on `CERT-12300-106` (*The Van Buren Press*, July 13, 1875, p. 1):** Corrected four Pass 1 OCR artifacts against Panel C newsprint ink (`"Stubbs told me to cry like a son of a gun, and the Judge would be light on me, and I did." Mr. Stubbs is evidently a great man.`), updated `attested_form` to `"son of a gun"`, removed stale Pass 1 `analysis_notes`, and rebuilt top banner text on `CERT-12300-106.webp`.
3. **Trap B Punctuation & Banner Rebuilds (`CERT-12300-102`, `105`, `107`, `108`):**
   - `CERT-12300-102` (Jan. 22, 1853 *Weekly Placer Herald*, p. 4): Restored exact period + quote (`"a son of a gun." "I am not a soldier,"`), documented NDNP issue-level masthead dating for interior p. 4, and rebuilt top banner (`soldier`).
   - `CERT-12300-105` (Feb. 6, 1874 *Wilmington Journal*, p. 1): Confirmed `"He is a child of the army—a son of a gun."` in crisp ink and rebuilt top banner.
   - `CERT-12300-107` (Mar. 22, 1878 *Arizona Citizen*, p. 1): Confirmed Florence, Pinal County, Arizona masthead (`Vol. VIII, No. 24`) and rebuilt top banner (`Florence, Pinal Co., AZ`).
   - `CERT-12300-108` & `CLM-12300-003`: Confirmed `"that I want"` and `"$25"` in Nov. 22, 1888 *Telegram-Herald* ink; restored `'$25'` in `REV-12300-003-01` findings (fixing shell `$2` expansion `'5'`).
4. **Trap C & Trap D Controls (`CERT-12300-109`, `CERT-12300-111`) & NDNP Frame Offset Audit (`112`, `113`, `115`):** Confirmed `CERT-12300-109` (1893 colt *Son of a Gun*) is isolated as `contextual_evidence` (`CLM-12300-004`) and `CERT-12300-111` (Smyth 1867 *Sailor's Word-Book*) is rejected under Trap D (`159` years post-1708 scan / `162` years post-1705 baseline). Vigrid ALTO XML inspection of `CERT-12300-112`, `113`, and `115` showed NDNP `?sp=` sequence offsets relative to BigQuery printed-page numbers, so all three remain honestly at `verification_level: "discovered"` (`hosted_path: null`).

## Validator Verification (`radbot44/dragnet-etymology` `main`)
- `python3 scripts/validate_claims.py` -> `EXIT 0` (`4/4` active claims `independently_agent_reviewed`, `0` stale)
- `python3 scripts/record_claim_review.py --verify-fingerprints` -> `EXIT 0`
- `python3 scripts/validate_claim_history.py origin/main` -> `EXIT 0`
- `python3 scripts/validate_submission.py --case son-of-a-gun` -> `EXIT 0`
- `node scripts/validate-site.mjs` -> `EXIT 0`

**Editorial qualification:** The previously cited 1690 firearm-directed joke is distinct from the 1705–1708 human-directed witnesses. The early printing dates predate Smyth’s printed report but cannot rule out an earlier practice. The two American military references are uses in context, not evidence of a derivation.
