# DRAgNEt Pass 2 Blind Red-Team Audit Report: *jive* (`TGT-108`, Case 12000)

**Editorial chronology correction (December 18, 2026).** Stephen Goranson [reported earlier evidence in 2020](https://listserv.linguistlist.org/pipermail/ads-l/2020-October/158325.html). The original *Inter-State Tattler* scans verify the verb on [August 10, 1924, p. 12, col. 2](https://dangerouspress.org/papers/inter-state-tattler/1924-08-10?page=12) (CERT-12000-107) and the noun on [March 27, 1925, p. 4, col. 5](https://dangerouspress.org/papers/inter-state-tattler/1925-03-27?page=4) (CERT-12000-108). These are not new antedatings by DRAgNEt. Fred Shapiro’s reported September 1924 noun and Goranson’s March 13, 1925 lead still need original-scan verification. The source for Merriam-Webster’s 1924 noun date has not been established here.

**Run ID:** `RUN-12000-jive`  
**Target:** `TGT-108` (`jive`, provisional/assigned block `12000`)  
**Audit Date:** December 17, 2026  
**Reviewer:** `gemini-scheduled-redteam` (4 independent zero-egress blind audit batches)  
**Final Status:** `STAGE_B_PACK_READY` (Draft PR eligible)

## 1. Blind Audit Summary

All 53 Pass 1 candidate certificates (`CERT-12000-104`–`106`, `201`–`220`, `301`–`310`, `401`–`420`) and all 25 pre-1931 composite RGB WebP proof plates were independently audited in four disjoint blind batches before unblinding Pass 1's dossier:

- **Primary Attestations (`attestation`, visually verified on pre-1931 scans, `masthead_date_verified: true`):** `13` (`CERT-12000-206`–`209` U.S. Copyright Office *Catalog of Copyright Entries* 1928–1930; `CERT-12000-211`–`219` Rudolph Fisher, *The Walls of Jericho*, 1928 Knopf first edition).
- **Contextual Evidence (`contextual_evidence`):** `26` (verified 1926–1930 discography records downgraded from `attestation` because no printed scan exists, Taylor Gordon 1929 bibliographic record, pre-1931 English/Wolof orthography and semantic context, and post-1930 modern dictionary/glossary baselines).
- **Rival Hypotheses (`hypothesis`):** `6` (Kobès 1923 Wolof `ḌEV`, Wright 1902 *EDD* `JIBE`, *Century Dictionary* 1895 `jibe`, Gold 1964 quoting Burley 1944, Dalby 1972 via Bahamian Dictionary, McWhorter 2005 Language Log refutation).
- **Rejected Leads (`rejected_lead`):** `8` (7 Pass 1 dead ends upheld + `CERT-12000-415` ADS-L 2020 thread newly reclassified to `rejected_lead`).

## 2. Major Trap A–D Corrections Made in Pass 2

1. **Trap A — Louis Armstrong & His Hot Five, *Don't Jive Me* (`CERT-12000-202`):** Recorded June 28, 1928 (OKeh matrix `W400966-C`), **never issued in 1928**, and first released commercially on September 19, 1941 (Columbia 36376, *"Previously unissued"*). `publication_year` corrected from `1928` to `1941` (`post_1930_external_link_only`). Contemporaneous 1928 print attestation is instead secured by Lill Hardin's July 16, 1928 federal copyright deposit (`CERT-12000-206`, `CCE` Music 1928, p. 749, entry `14132`, `E 696270`) and Rudolph Fisher's published 1928 *The Walls of Jericho* verb forms (`CERT-12000-215`–`217`, `219`).
2. **Trap A — Recording vs. Release Year Splits (`CERT-12000-204`, `CERT-12000-205`):** Frankie Jaxon's *Jive Man Blues* (recorded June 11, 1929; issued Vocalion 1539 in 1930) and Clifford Gibson's *Jive Me Blues* (recorded Dec. 10, 1929; issued Victor V-38572 in 1930) were updated to `publication_year: 1930` while preserving `masthead_year: 1929` for studio session dates, aligning with their Jan./Mar. 1930 *CCE* registrations (`CERT-12000-208`, `209`).
3. **Trap B — Physical Ink Fixes on *The Walls of Jericho* (1928) & Kobès (1923):**
   - `CERT-12000-214` (p. 95): Pass 1 dropped an entire printed line (`—— Listen. I'm standin' over there, see? And Pat comes`), producing a garbled splice; restored verbatim from the 1928 Knopf plate.
   - `CERT-12000-210`, `211`, `215`, `216`, `217`: Restored exact printed middle dots (`·`), quotation marks, and dialogue breaks.
   - `CERT-12000-301` (Kobès 1923, p. 78, col. 1): Fixed two ink-level errors against the scan: `détracteur` → printed infinitive **`détracter`**, and `ḌEVKĀT` → **`ḌEVKĂT`** (printed breve over `A`).
   - `CERT-12000-309` (*Century Dictionary* 1895, p. 3232): Restored printed `[Colloq., U. S.]` and `(jīb)`.
4. **Trap D — Dictionary baselines and early newspaper sources:**
   - `CERT-12000-407` & `408` (Merriam-Webster): Confirmed M-W prints `1924` for the noun without any public primary quotation, contradicting both its own *"late 1920s"* note and its 2025 Wordplay feature (`1925`, also uncited; fixed spliced `"1926"` snippet in `408`).
   - `CERT-12000-415` (ADS-L `158335.html`): **Reclassified to `rejected_lead`**. James Landau's Oct. 16, 2020 post is a humorous tangent on *"though"* vs. *"d'oh"*. Stephen Goranson's earlier posts in the thread (`158318`, `158319` Aug. 10, 1924 verb *"doesn't want to jive ole Baltimore"*, `158325`) cite *Inter-State Tattler*. The earlier review did not locate open scans; the editorial correction above links the now-verified issues.
   - `CERT-12000-402` (OED `jive, v.`): Fixed Pass 1 typo `2004` → `2026` (rev. Mar. 2024, mod. Sept. 2026).
   - `CERT-12000-409` (Dictionary.com): Updated year `2012` → `2023` (Random House Unabridged origin block).
   - `CERT-12000-414` (Gold 1964 *A Jazz Lexicon*): Corrected IA OCR `"to taint"` → printed **`"to taunt"`**, and attributed the 1921 Chicago *jibe → jive* claim to Dan Burley (1944).

## 3. Verdict on Rival Etymologies

- **Wolof `ḍev` / `jëw` / `jèw`:** Primary 1923 missionary lexicon ink (`CERT-12000-301`) confirms the form and semantics (*"parler de quelqu'un en son absence… médire, calomnier"*), but zero pre-1931 transatlantic transmission bridge exists in print, and modern creolist scholarship (`CERT-12000-420`, McWhorter 2005) challenges Dalby's (1972) Wolof-substrate model on demographic and comparative Creole grounds.
- **English `gibe` / `jibe`:** Pre-1931 lexicons (`CERT-12000-305`, `307`, `308`, `309`) verify strong semantic adjacency ("taunt, scoff, chaff with malice") and later convergence with U.S. colloquial `jibe` ("agree", `CERT-12000-418`, 1943), while ruling out cant `GYBE` (`306`) and archaic `gyves` (`310`). However, no pre-1931 primary witness documents an intermediate `/b/ > /v/` phonological shift.
