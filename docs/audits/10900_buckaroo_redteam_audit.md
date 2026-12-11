# Pass 2 Blind Red-Team Adversarial Audit Report: `buckaroo` (`TGT-039`, `RUN-10900-buckaroo`)

- **Auditor**: `gemini-redteam-buckaroo` (independent of Pass 1 Proposer `gemini-proposer-buckaroo`)
- **Audit Date**: `2026-12-10`
- **Target & Block**: `TGT-039` (`buckaroo`, Block `10900`, Case `10900`)
- **Verdict**: **`STAGE_B_PACK_READY`** (`best_verified_year = 1852`; **23/23** Schema v3.0 citations promoted to `agent_verified` — **17** confirmed clean, **6** remediated and confirmed, **0** rejected; **18/18** pre-1931 `2400x1650` RGB WebP proof plates SHA-256 verified; **6/6** Claim Architecture v1.0 claims upheld as `independently_agent_reviewed` with `0` errors, `0` warnings, and `0` stale reviews)

## 1. Blind-First Protocol & Independent Primary-Scan Verification

1. **Blind Lock Before Reading Proposer Conclusions**: Called `get_target_brief(slug_or_id="buckaroo", blind_audit=true)` first, acquired the atomic Compare-And-Swap reviewer lock `AUDITING_REDTEAM` as `gemini-redteam-buckaroo` (`!= gemini-proposer-buckaroo`), and pulled all 23 stored candidate records (`CERT-10900-001`..`CERT-10900-023`).
2. **18/18 R2 Proof-Plate Integrity & Document AI OCR Verification**: Downloaded all eighteen WebP proof plates (`CERT-10900-006.webp`..`CERT-10900-023.webp`) from the Dragnet GCP vault endpoint, confirmed every plate is `2400x1650` RGB WebP (`148,782` to `734,796` bytes, well below the `5 MB` cap) with `18/18` exact SHA-256 matches against `scan.hosted_path`, ran independent `ocr_archival_page` verification across all eighteen archival URLs, and inspected mastheads, running headers, and zoomed ink visually (including adjacent front-page masthead leaves on *The Overland Monthly* Dec. 1874 `n0`, *The Argonaut* July 19, 1879 `n38`, and *The Peabody Press* Mar. 4, 1885 `n47` and `n51`) **before** unlocking `get_target_brief(blind_audit=false)`.

## 2. Adversarial Audit Findings & Six Red-Team Remediations

| Citation ID | Date & Witness | Audit Outcome | Trap A–D / Rights / Diplomatic Verification Notes |
| :--- | :--- | :--- | :--- |
| `CERT-10900-001` | `2024` *OED Online* s.v. *buckaroo, n.* | **CONFIRMED** | Public factsheet confirms June 2024 revision calibrating 1852 Dewees/Cardelle; `hosted_path: null`. |
| `CERT-10900-002` | `2026` *Green's Dictionary of Slang* | **REMEDIATED & CONFIRMED** | Live HTTP 200 audit caught paraphrased quote in Pass 1: *Green's* actually cites `"1827 Dewees Letter from Texas 66"` without `[1852]`; replaced with exact verbatim *Green's* entry text; `hosted_path: null`. |
| `CERT-10900-003` | `2026` *Merriam-Webster* & *Etymonline* | **REMEDIATED & CONFIRMED** | Live HTTP 200 audit aligned `verbatim_quote` word-for-word to current *Etymonline* and *Merriam-Webster* entries; `hosted_path: null`. |
| `CERT-10900-004` | `2026-08-26` Dave Wilton, *Wordorigins.org* | **REMEDIATED & CONFIRMED** | Live HTTP 200 audit replaced editorial summary lead-in with exact verbatim prose from Wilton's Aug. 26, 2026 essay confirming `1913` *Dialect Notes* baseline; `hosted_path: null`. |
| `CERT-10900-005` | `2003-03-13` Barry Popik, ADS-L `030325` | **REMEDIATED & CONFIRMED** | Live HTTP 200 audit replaced Pass 1's prose digest inside `verbatim_quote` with Popik's exact ADS-L `030325` bibliographic text (`AS` 1960, 1978, 1979); `hosted_path: null`. |
| `CERT-10900-006` | `1829` H. Smith, *The New Forest* I:81 | **CONFIRMED** (`rejected_lead`) | Scan `n86` verifies dactylic Atlantic Creole `"Buckara! buckara! cracko! / Da oberseer..."` (`< Efik mbakara`). |
| `CERT-10900-007` | `1858` `[1st ed. 1852]` Dewees / Cardelle, p. 66 | **CONFIRMED** (`attestation`) | Visual plate verifies p. 66 `"peons and bakharas, or herdsmen"`, 1858 title leaf, and 1853 copyright; exposes 25-year `"Jan. 6, 1827"` Trap A header gap. |
| `CERT-10900-008` | `1862` T. Winthrop, *John Brent*, p. 21 | **CONFIRMED** (`attestation`) | Scan `n26` verifies `"The bukkarer, as Gerrian's Spanish entitled Hozay"`. |
| `CERT-10900-009` | `1866` *Bailliere's NSW Gazetteer*, p. 376 | **CONFIRMED** (`rejected_lead`) | Scan `n403` quarantines Wiradjuri mountain toponym `"mounts Frome, Buckaroo, and Sugar Loaf"` near Mudgee, NSW (Trap C). |
| `CERT-10900-010` | `1872-07-01` *Titusville Morning Herald* `[p. 1]`/9 | **REMEDIATED & CONFIRMED** | **Trap B Diplomatic Repair**: Visual inspection of `CERT-10900-010.webp` and Document AI OCR caught an interpolated clause in Pass 1's quote; restored exact printed col. 9 ink (`"ride into the herd, and like so many wild Indians in a herd of buffalo, they dash among them whip in hand..."`). |
| `CERT-10900-011` | `1874-12` *The Overland Monthly* XIII:6, p. 526/1 | **CONFIRMED** (`attestation`) | Masthead `n0` (Dec. 1874) & p. 526 `n37` verify `"buckayro [vaquero]"` — **15 calendar years** ahead of 1889 *Century Dictionary* / *OED Online*. |
| `CERT-10900-012` | `1878-09` *The Argonaut* III, p. 3/1 | **CONFIRMED** (`rejected_lead`) | Scan `n206` confirms physical ink `"Basking Buckaroon"` against IA raw OCR ghost `"Bashing Buckaroo"` (Trap B). |
| `CERT-10900-013` | `1879-07-19` *The Argonaut* V:3, p. 2/1 | **REMEDIATED & CONFIRMED** | Front-page masthead `n38` refines month-level `"1879-07"` to exact issue date **Saturday, July 19, 1879** (`Vol. V, No. 3`); scan `n39` verifies `"Mexican buckeros"`. |
| `CERT-10900-014` | `1881` `[quoting Dec. 1865]` Munro-Fraser, p. 65 | **CONFIRMED** (`attestation`) | Scan `n76` verifies `"horsemen, or vaqueros (buckaros)"`; conservatively anchored to 1881 imprint under Trap A. |
| `CERT-10900-015` | `1885-03-04` *The Peabody Press* XXVI:9, p. 4 | **CONFIRMED** (`attestation`) | Front masthead `n47` & p. 5 header `n51` confirm **March 4, 1885** inside IA reel `PeabodyPressNewspaper1886` (`catalog_year: 1886`, `masthead_year: 1885`). |
| `CERT-10900-016` | `1887-09-15` *Reno Evening Gazette* `[p. 3]`/2 | **CONFIRMED** (`attestation`) | Visual plate verifies running header `THURSDAY, SEPTEMBER 15, 1887` and two exact canonical `'buckaroo'` tokens — **26 calendar years** ahead of *Green's* (`1913`) and **28 calendar years** ahead of *OED Online* (`1915`). |
| `CERT-10900-017` | `1887-11` E. S. Cummins, *Cosmopolitan* IV:3, p. 221 | **CONFIRMED** (`attestation`) | Scan `n48` verifies `"vaqueros... into 'buc-caros,' and lastly 'buccaroos.' We have no 'cowboys.'"`. |
| `CERT-10900-018` | `1889-03-01` *Charlotte Democrat* `[p. 1]`/7 | **CONFIRMED** (`attestation`) | LoC IIIF scan verifies March 1, 1889 masthead, `"sheep buckaroo's hat"`, and *San Francisco Examiner* credit. |
| `CERT-10900-019` | `1888-09` S. Heydenfeldt, *North Amer. Rev.*, p. 348 | **CONFIRMED** (`attestation`) | Scan `n113` verifies `"from the Spanish 'vaquero,' a cowherder, and by the common people pronounced 'buck-a-ro.'"`. |
| `CERT-10900-020` | `1888-11-03` *Pacific Rural Press* XXXVI:19, p. 373 | **CONFIRMED** (`attestation`) | Visual plate verifies header `Nov. 3, 1888.] PACIFIC RURAL PRESS. 373` and unquoted plural `"his buckaroos passed through Alturas... They go to Reno."` (**25 calendar years** ahead of 1913 plural). |
| `CERT-10900-021` | `1889` *The Century Dictionary* I:3, p. 705 | **CONFIRMED** (`attestation`) | Scan `n164` verifies 1889 dictionary baseline `buckayro` / `bucker³`. |
| `CERT-10900-022` | `1897-04-20` O. Wister, *Scranton Tribune*, p. 5 | **CONFIRMED** (`attestation`) | Visual plate verifies April 20, 1897 header and `"Buccaroos in Oregon. Bastard Spanish word..."` (**3 calendar years** ahead of Wister's 1900 book). |
| `CERT-10900-023` | `1908-06-13` *Daily East Oregonian* (Pendleton), p. 2 | **CONFIRMED** (`attestation`) | Visual plate verifies June 13, 1908 p. 2 display ad `"a Grand Buckarooing Contest for $40 worth of prizes"`. |

## 3. Pre-1931 Rights Gate & Claim Architecture v1.0 Validation

- **Pre-1931 Rights Gate**: `18/18` works with `publication_year <= 1930` (`1829–1908`, `CERT-10900-006`..`023`) carry `rights_status: "us_public_domain_pre_1931"` and valid `/scans/buckaroo/CERT-10900-NNN.<sha256>.webp` R2 paths; `5/5` works with `publication_year >= 1931` (`2003–2026`, `CERT-10900-001`..`005`) carry `hosted_path: null` and `rights_status: "post_1930_external_link_only"`.
- **Claim Reviews (`REV-10900-001-01`..`REV-10900-006-01`)**: All six claims (`CLM-10900-001`..`CLM-10900-006`, linking `23/23` citations) stamped with exact SHA-256 `material_fingerprint_at_review` and `evidence_fingerprints_at_review` and validated via `validate-claims.mjs` and `validate-site.mjs` (`ok: true`, `0` errors, `0` warnings, `0` stale reviews).
