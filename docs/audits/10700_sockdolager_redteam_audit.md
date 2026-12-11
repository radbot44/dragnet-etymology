# Pass 2 Blind Adversarial Red-Team Audit Report: *sockdolager* (`TGT-035`, `RUN-10700-sockdolager`, `Case 10700`)

- **Reviewer Identity**: `gemini-redteam-sockdolager` (strictly distinct from Pass 1 `proposer_agent = "gemini-proposer-sockdolager"`, atomic `AUDITING_REDTEAM` lock acquired prior to inspection; `allow_same_agent` never used)
- **Audit Date**: `2026-12-10`
- **Execution Order**: Strict blind primary-source audit executed first (`get_target_brief(slug_or_id="sockdolager", blind_audit=true)`) across all 19 primary URLs, archive metadata endpoints, title/copyright leaves, and 15 rendered `2400x1650` RGB WebP proof plates before reading Pass 1 prose (`blind_audit=false`).
- **Citation Audit Tally (`19` Total Records -> `19/19` `agent_verified`)**:
  - **`CONFIRMED`**: **`13`** (`CERT-10700-001`, `002`, `005`, `006`, `007`, `008`, `009`, `010`, `011`, `012`, `013`, `015`, and `018` confirmed as `record_type="rejected_lead"`)
  - **`REMEDIATED_AND_CONFIRMED`**: **`6`** (`CERT-10700-003`, `004`, `014`, `016`, `017`, `019`)
  - **`REJECTED`** (newly invalidated Pass 1 attestations): **`0`** (`CERT-10700-018` maintained as `rejected_lead`)
- **Best Verified Open-Scan Headword Year**: `1830` (January 6, 1830, `CERT-10700-004`, matching OED Sense 1 open-scan baseline while crediting subscription-gated 1813/1824/1828 newspaper leads logged in Vigrid, antedating voiced-velar `sogdolloger` by `2 calendar years` to `1835` in `CERT-10700-007`, and recovering November 18, 1843 primary-ink `"Watt's Doxologer"` in `CERT-10700-010`).

## 1. Blind Primary-Source Remediation Log (`6` Remediated Citations)

1. **`CERT-10700-017` (Trap A Physical Title-Leaf Imprint Year + Trap B Superscript Restoration — Wright's *EDD* Vol. V)**:
   - **Finding**: Visual inspection of physical title leaf `n6` of Internet Archive `englishdialectdi05wrig` proved that Volume V (`R–S`) carries the printed imprint **`1905`** (`HENRY FROWDE / OXFORD, LONDON, EDINBURGH / NEW YORK, TORONTO / 1905`), whereas Pass 1 had recorded `1904` (from external fascicle-completion dates) and missed IA's multi-volume set `catalog_year = 1898`. In addition, physical letterpress on p. 605, col. 1 (`leaf n616`) prints superscript `Glo.¹` (flattened to `Glo.1` in Pass 1).
   - **Remediation**: Updated `publication_year` and `masthead_year` from `1904` to `1905`, set `catalog_year = 1898`, restored `Glo.¹` in `verbatim_quote`, and synchronized all references across `dossier_markdown`, `monograph_markdown`, `case_markdown`, and `claims_json`.
2. **`CERT-10700-016` (Trap A Multi-Volume Set `catalog_year` + Trap B Phonetic Stress Marks — Wright's *EDD* Vol. II)**:
   - **Finding**: Visual inspection of the zoomed proof plate (`p. 14`, col. 2, `leaf n25`) showed Wright's phonetic transcription prints raised middle-dot stress marks in both variants—**`[da·lək, do·lək.]`**—alongside tight county abbreviations `w.Yks.²` and `w.Yks.`, whereas Pass 1 had transcribed `[dalək, do'lək.]` and `w. Yks.`. IA item metadata also records set-start `date = 1898` against the physical `1900` Vol. II title leaf (`leaf n6`).
   - **Remediation**: Restored exact `[da·lək, do·lək.]` and `w.Yks.²` / `w.Yks.` in `verbatim_quote` (and prose), and recorded `catalog_year = 1898`, `masthead_year = 1900`.
3. **`CERT-10700-014` (Trap A Internal `1869` Title Leaf & Wrapper Address + Trap B Em-Dash — *Our American Cousin*)**:
   - **Finding**: Front-matter collation of `ouramericancousi20tayl` (`leaves n1–n3`) revealed an internal recto title leaf on `leaf n2` reading **`OUR AMERICAN COUSIN / A Drama, in 3 Acts. / BY TOM TAYLOR. / PRINTED, BUT NOT PUBLISHED. / 1869.`** (`masthead_year = 1869`, previously `null`), cased inside a pre-1931 Samuel French wrapper (`leaf n1`) printed **`SAMUEL FRENCH, 25 West 45th Street, New York City`** (advertising *Mrs. Wiggs of the Cabbage Patch*, *The Four-Flusher*, and *Pals First*, correcting Pass 1's erroneous `"28-30 West 38th St."` note), with library pencil `[1920]` on `leaf n3` matching `publication_year = 1920`. Page 37 (`leaf n38`) also prints an em-dash (`old gal—you sockdologizing old man-trap.`) rather than Pass 1's hyphen (`old gal-you`).
   - **Remediation**: Set `masthead_year = 1869` alongside `publication_year = 1920` (`catalog_year = 1920`), corrected the wrapper imprint address in `source_publication`, `page_and_column`, and `analysis_notes`, and restored `old gal—you` in `verbatim_quote`.
4. **`CERT-10700-019` (Trap B Live Post-1930 Webpage Verbatim Alignment — *Online Etymology Dictionary*)**:
   - **Finding**: Direct HTTP GET audit of `https://www.etymonline.com/word/sockdolager` (`© 2001–2026`) showed that Pass 1's trailing parenthetical `(compare sockdologizing, 1858)` no longer appears on the live 2026 entry, which instead continues: `on a notion of "finality." The meaning "something exceptional" is attested from 1838.`
   - **Remediation**: Updated `verbatim_quote` to match the live December 10, 2026 webpage text verbatim.
5. **`CERT-10700-003` (Trap A Digital Publication Year Calibration — Merriam-Webster *Wordplay*)**:
   - **Finding**: Direct JSON-LD inspection of `merriam-webster.com/wordplay/flummadiddle-bodacious-19th-century-americanisms` showed `"datePublished": "2023-07-04"` (`"dateModified": "2026-02-05"`), whereas Pass 1 had assigned `publication_year = 2024` by conflating it with Taylor-Blake's August 23, 2024 ADS-L post.
   - **Remediation**: Calibrated `publication_year` and `catalog_year` from `2024` to `2023` and documented both the July 4, 2023 publication and February 5, 2026 revision dates.
6. **`CERT-10700-004` (Trap B Letterpress Em-Dash — Dunglison's *Virginia Literary Museum*, Jan. 6, 1830)**:
   - **Finding**: Zoomed plate inspection on p. 479, col. 1 (`leaf n14`) showed flush em-dash `"A decisive blow"—one` rather than Pass 1's hyphen-space `"A decisive blow"- one`. Physical issue masthead on p. 465 (`leaf n0`) confirmed `No. 30.—VOL. I. UNIVERSITY OF VIRGINIA. JANUARY 6, 1830.` (exposing IA's corrupted `Vol 14` catalog metadata).
   - **Remediation**: Restored `"A decisive blow"—one` in `verbatim_quote`.

## 2. Full 19-Citation Audit & Pre-1931 Rights-Gate Matrix

| Citation ID | Record Type | Pub. Year | Sort Date | Attested Form | R2 WebP SHA-256 Prefix & Rights Gate | Red-Team Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `CERT-10700-001` | `contextual_evidence` | `2024` | `1813-08-04` | `Evangelicus Sockdolager` | `hosted_path: null` (`post_1930_external_link_only`) | `CONFIRMED` |
| `CERT-10700-002` | `contextual_evidence` | `2026` | `1824-10-16` | `sockdolagers` | `hosted_path: null` (`post_1930_external_link_only`) | `CONFIRMED` |
| `CERT-10700-003` | `contextual_evidence` | `2023` | `1828-09-29` | `sockdologer` | `hosted_path: null` (`post_1930_external_link_only`) | `REMEDIATED_AND_CONFIRMED` |
| `CERT-10700-004` | `attestation` | `1830` | `1830-01-06` | `Sockdologer` | `d21123dd2fdb…` (`2400x1650`, `182,514 B`, pre-1931) | `REMEDIATED_AND_CONFIRMED` |
| `CERT-10700-005` | `attestation` | `1834` | `1834-03-13` | `socdolager` | `1e6270216367…` (`2400x1650`, `448,724 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-006` | `attestation` | `1834` | `1834-01-01` | `sockdologers` | `15fe28bfb416…` (`2400x1650`, `354,398 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-007` | `attestation` | `1835` | `1835-01-01` | `sogdolloger` | `51a0f0a73fee…` (`2400x1650`, `403,832 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-008` | `attestation` | `1838` | `1838-01-01` | `sogdollager` | `511d2a90a9f1…` (`2400x1650`, `501,872 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-009` | `attestation` | `1840` | `1840-01-01` | `slockdolager` | `01ebd7ec0835…` (`2400x1650`, `338,974 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-010` | `contextual_evidence` | `1843` | `1843-11-18` | `Doxologer` | `eee39d344d30…` (`2400x1650`, `575,128 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-011` | `attestation` | `1848` | `1848-01-01` | `SOCDOLAGER` | `c6539e068b34…` (`2400x1650`, `289,208 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-012` | `attestation` | `1849` | `1849-01-01` | `sockdollager-hook` | `3e8a3f638037…` (`2400x1650`, `115,154 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-013` | `attestation` | `1853` | `1853-11-01` | `Sockdologer` | `ed4f1f2f3b41…` (`2400x1650`, `269,460 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-014` | `attestation` | `1920` | `1920-01-01` | `sockdologizing` | `2a0d29970524…` (`2400x1650`, `268,746 B`, pre-1931) | `REMEDIATED_AND_CONFIRMED` |
| `CERT-10700-015` | `hypothesis` | `1893` | `1893-03-01` | `socdollager < doxologer < doxology` | `4404b18090d1…` (`2400x1650`, `250,478 B`, pre-1931) | `CONFIRMED` |
| `CERT-10700-016` | `contextual_evidence` | `1900` | `1900-01-01` | `DALLACK / dollock [0x dolloger / dologer]` | `53f225254c9b…` (`2400x1650`, `327,374 B`, pre-1931) | `REMEDIATED_AND_CONFIRMED` |
| `CERT-10700-017` | `contextual_evidence` | `1905` | `1905-01-01` | `SOCK -> SOCKAGE -> SOCKET [0x sockdolager]` | `13a95ccf5acb…` (`2400x1650`, `279,676 B`, pre-1931) | `REMEDIATED_AND_CONFIRMED` |
| `CERT-10700-018` | `rejected_lead` | `1887` | `1887-07-06` | `Dalager Bros` | `e42a0cb3c851…` (`2400x1650`, `481,598 B`, pre-1931) | `CONFIRMED` (`rejected_lead`) |
| `CERT-10700-019` | `contextual_evidence` | `2026` | `2026-01-01` | `sockdolager` | `hosted_path: null` (`post_1930_external_link_only`) | `REMEDIATED_AND_CONFIRMED` |

## 3. Claim-Level Evidence & Non-Stale Review Verification (`CLM-10700-001`..`CLM-10700-006`)

All 6 active claims in `claims_json` were validated directly against `scripts/validate-claims.mjs` and `scripts/validate-site.mjs` (`0` structural errors, `0` cycle errors, `0` stale reviews):

- `CLM-10700-001` (`attestation`, `supported`, principal) -> `REV-10700-001-01` (`uphold`, `independently_agent_reviewed`)
- `CLM-10700-002` (`antedating`, `supported`, principal, `2 calendar years`: `1835` vs. `1837`) -> `REV-10700-002-01` (`uphold`, `independently_agent_reviewed`)
- `CLM-10700-003` (`semantic`, `supported`) -> `REV-10700-003-01` (`uphold`, `independently_agent_reviewed`)
- `CLM-10700-004` (`attestation`, `supported`, principal, `1843` `"Watt's Doxologer"` & `1853` `"sing the Sockdologer"`) -> `REV-10700-004-01` (`uphold`, `independently_agent_reviewed`)
- `CLM-10700-005` (`derivation`, `partially_supported`, principal, depends on `CLM-10700-004` & `CLM-10700-006`) -> `REV-10700-005-01` (`uphold`, `independently_agent_reviewed`)
- `CLM-10700-006` (`negative_evidence`, `supported`, `qualifying_results_count: 0` across Wright's *EDD* Vols. II & V + Trap C quarantine of `CERT-10700-018`) -> `REV-10700-006-01` (`uphold`, `independently_agent_reviewed`)
