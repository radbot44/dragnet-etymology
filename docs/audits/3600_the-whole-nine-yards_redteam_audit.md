# Case 3600 Independent Blind Red-Team Audit Report — `the whole nine yards` (`TGT-022`)

- **Run ID**: `RUN-3600-the-whole-nine-yards` (`Block 3600`, `TGT-022`: `the whole nine yards`)
- **Proposer Agent (Pass 1)**: `gemini-proposer-3600`
- **Red-Team Reviewer Lock Holder (Pass 2)**: `gemini-redteam-3600` (`proposer_agent != redteam_agent` enforced by D1 Compare-And-Swap lock)
- **Blind Audit Protocol**: Server-enforced `get_target_brief(slug_or_id="TGT-022", blind_audit=true)` executed first across all four independent Red-Team Judge batches (`RT1`: `CERT-3600-101..118`; `RT2`: `CERT-3600-201..218`; `RT3`: `CERT-3600-301..317`; `RT4`: `CERT-3600-401..417`), stripping Pass 1 `dossier_markdown`, `short_gloss`, `linguistic_note`, and `analysis_notes` prior to primary-page verification.

## 1. Audit Summary Metrics

- **Total Certificates Audited**: `70 / 70` promoted from `discovered` to `agent_verified` (`0` unverified records remaining).
- **Final Record-Type Distribution**: `6` `attestation`, `35` `contextual_evidence`, `2` `hypothesis`, `27` `rejected_lead`.
- **Image-Rights & R2 Scan Gate**: `51` pre-1931 composite WebP proof plates hosted in Cloudflare R2 (`/scans/the-whole-nine-yards/CERT-3600-*.webp`, byte range `221,280` to `2,209,810` bytes, all `<= 5 MB`) + `19` post-1930 or paywalled-microfilm external-link records carrying `scan.hosted_path = null` in strict compliance with the 1930 public-domain cutoff.
- **Composite R2 Proof Scans Rebuilt in Pass 2**: **`51 / 51` pre-1931 WebP plates rebuilt and visually inspected** (`12` in `RT1` + `16` in `RT2` + `7` in `RT3` + `16` in `RT4`), ensuring every hosted scan pairs an unclipped masthead/title/copyright header with a full column/page contextual crop and high-resolution target zoom.

## 2. Key Blind Red-Team Corrections, Rights Remediations, Cross-Shard De-Overlaps, and Diplomatic Rescues

| Certificate ID(s) | Batch | Issue Identified in Blind Audit | Red-Team Remediation Applied |
| :--- | :--- | :--- | :--- |
| **`CERT-3600-101` & `CERT-3600-204`** | `RT1` / `RT2` | Cross-shard duplicate on 1850 NY Harper edition of Southey's *Common-Place Book*, plus unbracketed `148` on unnumbered divisional page | Retained 1850 NY Harper ed. (`p. [148]`) on `CERT-3600-101` and differentiated `CERT-3600-204` onto the **1849 1st London Longman ed.** (`p. 209`, `[L]ATINISMS,—yard-and-half-long words`). |
| **`CERT-3600-102` & `CERT-3600-205`** | `RT1` / `RT2` | Cross-shard overlap on Dec. 4, 1850 Pike County, MO *Democratic Banner* + Bowling Green vs. Louisiana, MO imprint note | Anchored primary front-page LoC NDNP scan (`Vol. 6, No. 13, p. 1, cols. 1–3`, imprinted Louisiana, MO; LCCN cataloged Bowling Green, MO) on `CERT-3600-102` and re-scoped `CERT-3600-205` onto Shapiro & Bucci's April 27, 2015 ADS-L historiographical report (`#136840`). |
| **`CERT-3600-103` & `CERT-3600-206`** | `RT1` / `RT2` | Cross-shard overlap on 1859 Sheldon ed. of Spurgeon's *Sermons, Second Series* | Retained 1859 Sheldon NY reprint (`p. 341`) on `CERT-3600-103` and upgraded `CERT-3600-206` to the **1857 1st U.S. Sheldon, Blakeman & Co. edition** (`p. 341`, `-26` yrs vs. Wordorigins.org's 1883 Carter citation). |
| **`CERT-3600-104`, `208` & `209`** | `RT1` / `RT2` | Cross-shard overlap on Feb. 23, 1895 Frank L. Stanton poem | Kept Feb. 23, 1895 `"The Crushed Violet"` (`CERT-3600-104`), differentiated `CERT-3600-208` onto Stanton's Nov. 12, 1895 `"A Flowery Tragedy"`, and replaced `CERT-3600-209` with a newly discovered **Feb. 28, 1895 Northern Indiana *Auburn Courier*** witness (`"six or seven yards of poetry"`, `p. 7, col. 5`). |
| **`CERT-3600-110` & `CERT-3600-111`** | `RT1` | Secondary prior art cited May 17, 1912 *Mount Vernon Signal.* as `"1/5"` (`p. 1, col. 5`), and OCR mangled June 28, 1912 as `in our m xt` | Verified full broadsheet layout on `CERT-3600-110`: `'LIVINGSTON.'` sits in **p. 1, col. 2** (col. 5 holds `'BRODHEAD.'` & `'ELGIN.'`); diplomatically restored `in our next` on `CERT-3600-111`. |
| **`CERT-3600-305`, `306` & `308`** | `RT3` | Corfe Castle (`1819`) was mislabeled `fortification ditch/wall`; *Chicago Sunday Tribune* (`1901`) lacked `Part 2, p. 13`; *Cong. Rec.* (`1990`) had wrong date (`May 24`) | Corrected `CERT-3600-305` to demolished **27-foot masonry wall thickness**; fixed `CERT-3600-306` to **Part 2, p. 13, col. 6**; verified `CERT-3600-308` as **Oct. 25, 1990** (`101st Cong., 2d Sess., Vol. 136, Pt. 23, p. 34555`, Rep. Jim Bunning). |
| **`CERT-3600-310`–`314`** | `RT3` | Post-1930 ADS-L transcript baselines lacks open public-domain masthead scans | Calibrated `record_type` from `attestation` to `contextual_evidence` (`prior_art_baseline`, `masthead_date_verified = false`) so promoted `attestation` records strictly satisfy the Trap A masthead-verification gate. |
| **`CERT-3600-315` & `CERT-3600-317`** | `RT3` | Needed exact author/title on Jan. 1966 USAF *Aerospace Safety* and full-page verification of 1981 Mark Baker *Nam* clipped claim | Verified `'Up Our Way'` by **Capt. John S. Kranz** (`Vol. 22, No. 1, p. 6`) on `CERT-3600-315`; proved 1981 *Nam* (`p. 119`) is a Google Books boolean mirage (`"the whole"` + `"nine months"`), anchoring genuine clipped `the whole nine` at **Oct. 22, 1991** (*Village Voice* / Nelson George) on `CERT-3600-317`. |
| **`CERT-3600-407`** | `RT4` | Pass 1 `source_url` pointed to `isbn_9781296549435` (a **2025 print-on-demand wrapper** of 1905 Luce, violating the 1930 rights gate!) | Purged POD wrapper and rebuilt `CERT-3600-407` from Harvard Widener Library's genuine **1898 4th edition** of Stephen B. Luce's *Text-Book of Seamanship* (`textbookseamans00acadgoog`, `pp. 90, 493`). |

## 3. Automated Validator & CI Clearance

- **Schema v3.0 Citation Ledger (`public/ledgers/the-whole-nine-yards.json`)**: `70` citations, `0` duplicate IDs, `0` workspace/Drive/Zenodo leaks, `51` pre-1931 R2 WebP scans verified in `r2-scan-manifest.json`, `0` post-1930 bundled scans.
- **Schema v1.0 Claim Ledger (`public/claims/the-whole-nine-yards.json`)**: `9` active principal claims (`CLM-3600-001`..`CLM-3600-009`), acyclic inferential DAG, exact SHA-256 `content_fingerprint` digests, `0` decimal-year or raw-score violations.
- **Verdict**: Certified **`STAGE_B_PACK_READY`** by `gemini-redteam-3600` for Draft Pull Request submission.
