# Case 8900 Independent Four-Batch Blind Red-Team Audit Report: `tantrum` (`TGT-169`)

- **Target**: `TGT-169` (`headword: "tantrum"`, `case_slug: "tantrum"`, `case_number: "Case 8900"`, OED baseline `1714`)
- **Pass 1 Proposer**: `gemini-proposer-tantrum` (`72` `discovered` records across 4 shards)
- **Pass 2 Blind Reviewer**: `gemini-redteam-tantrum` (`72/72` promoted to `agent_verified` across 4 isolated 18-record blind batches `RT1..RT4`)
- **Fresh Plate Reconstruction**: `65/65` pre-1931 `2400x1650` RGB WebP 3-panel proof plates rebuilt from raw archival scans (`0` SHA-256 overlap with Pass 1; `7` post-1930 external-link controls)
- **Claim-Graph Verification**: `10/10` SHA-256 v1.0 claims (`CLM-8900-001..010`) and `10/10` non-stale independent reviews (`REV-8900-001-01..010-01`) verified with `0` errors.

## High-Impact Blind Red-Team Corrections Caught on Raw Scans

1. **RT1 (`CERT-8900-101..118`)**:
   - `CERT-8900-102` (OED1 1910): Corrected phonetic vowel `(tæ·ntrŏm)` to Murray's turned-`v` with breve `(tæ·ntrʌ̆m)` and restored Clarendon Press's genuine turned-letter compositor error `'An ontburst [sic] or display of petulance'`.
   - `CERT-8900-104` (Wiktionary): Updated revision date from Sept. 15, 2026 to live Dec. 4, 2026 (`/ˈtæn.tɹəm/`) and added obsolete form `tantrem`.
   - `CERT-8900-105` & `106` (Liberman 2008 & 2017): Corrected paragraph loci (`para. 1` -> `para. 2`; `paras. 1–5` -> `paras. 2–3 [full discussion 1–6]`).
   - `CERT-8900-109` (Shadwell 1717 Dublin): Restored omitted two-word catchword `and lead` across the pp. 103–104 page turn.
   - `CERT-8900-111` (Eton Feb. 1, 1750): Purged UTF-8 replacement corruption in `deſerves` and fixed `Dr. K---g` to solid em-rule `Dr. K—g`.
   - `CERT-8900-116` (O'Brien `[1772]` *Cross Purposes*): Purged hallucinated co-bookseller `'T. Cadell, in the Strand'` and restored actual sine-anno 1st-edition imprint `'T. DAVIES, in Ruſſel-Street, Covent-Garden ; and ſold by W. GOLDSMITH, in Pater-noſter-Row'` (`masthead_year: null`).
2. **RT2 (`CERT-8900-201..218`)**:
   - `CERT-8900-203` (Scott June 21, 1819 *Bride of Lammermoor*): Corrected modernized `Ch. VII` to 1819 1st-ed. printed `Ch. VIII` and excised fabricated early closing quote mark, restoring Bucklaw's full sentence.
   - `CERT-8900-208` (Nicholson 1870 *Idylls o' Hame*, p. 29): Remediated false poem title `'Oor Wee Kate', stanza 5` to actual `'The Auldfarant Lassie', stanza 9`.
   - `CERT-8900-210` (Mrs. M. C. Balfour June 1891 *Folk-Lore*, p. 151): Remediated `'Part II'` to actual **Part I** (`'LEGENDS OF THE CARS.'` in Vol. II, No. II).
   - `CERT-8900-211` (Ringwalt June 20, 1914 *LA Times Illustrated Weekly*): Remediated `[p. 11]` to printed continuous folio `p. [598] [issue p. 22], col. 1 [of 4]` and restored hyphenated `'Liz-abeth'`.
   - `CERT-8900-212` (Eldred Dec. 17, 1926 *Evening Star*): Removed spurious OCR-clip brackets (`mak[e]`, `fo[r]`, `o[f]`) verified intact in col. 8 ink.
   - `CERT-8900-214` (Richards April 1920 *Mental Hygiene*): Added sworn April 7, 1920 postal affidavit TPQ (`sort_date: "1920-04-07"`) and fixed imprint to `'Albany, N.Y. & New York'`.
   - `CERT-8900-216` (Thom 1924 *Habit Clinics*): Reset unattested `'May'` month to `"1924-01-01"` (`transmitted Nov. 26, 1923`) and restored p. 33 sentence onset.
3. **RT3 (`CERT-8900-301..318`)**:
   - Restored diplomatic long-`ſ`, capitalization, and unspliced entries on Cotgrave `1611` (`301`), Blount `1656` (`302`, narrowed to `col. 2`), Skinner `1671` (`303`), B. E. `[c. 1699]` (`305`, `s.vv. Tamper–Taplaſh`), Bailey `1721` (`307`), and Johnson `1755` (`308`, `MDCCLV` 1st ed. & unaccented italic `TANTAMOUNT.`).
   - Upgraded `sort_date` from signed internal datelines on Davies (`1632-05-31`, `313`), Baretti (`1760-01-12`, `316`), Moor (`1823-06-02`, `310`), and Mackay (`1877-10-01`, `317`), and proved `4° in 2s` imposition on Shaw `1780` (`318`).
4. **RT4 (`CERT-8900-401..418`)**:
   - Populated descriptive `record_subtype` classifications across all 18 records.
   - `CERT-8900-404` (Irving 1824 *Tales of a Traveller*): Caught Sammelband boundary proving p. 47 (`leaf n218`) belongs to **Part 2** (`title leaf n172`, `copyright Aug. 14, 1824` on `n173`, published **Sept. 7, 1824**), not Part 1.
   - `CERT-8900-408` (*New-York Daily Tribune*, March 1, 1843): Purged unsupported `[Matthew L. Davis]` expansion of `'MANHATTAN.'`.
   - `CERT-8900-411` (Wilson 1664 *The Cheats*): 600% zoom corrected `'Tantram'` / `'Fol.'` to printed italic **`'Tantrum'`** and speaker **`'Jol.'`** (Jolly).
   - `CERT-8900-412` (Wallis 1668) & `415` (Rohault/Clarke 1702): Fixed `'Quire Einſome'` / `'Peg Ropin'` and `Pars III, Cap. VI ('De Metallis')`.
