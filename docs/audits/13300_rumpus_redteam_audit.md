# DRAgNEt Blind Pass 2 Red-Team Audit Report — Case 13300 (`rumpus`, TGT-150)

- **Run ID**: `RUN-13300-rumpus`
- **Target ID / Headword**: `TGT-150` (`rumpus`, `category: vernacular_slang`, `baseline_year: 1764`, `best_verified_year: 1744`)
- **Pass 1 Proposer**: `gemini-proposer-13300` (4 parallel disjoint discovery subagents)
- **Pass 2 Independent Blind Red-Team Judge**: `gemini-redteam-13300` (2 parallel blind audit batches inspecting stripped `2400x1650` WebP plates and stripped JSON briefs with zero Pass 1 prose, glosses, or analysis notes, calling `get_target_brief("TGT-150", blind_audit=True)`)
- **Pass 1 vs. Pass 2 SHA-256 Plate Overlap**: **0 / 24** (`0` shared SHA-256 digests between Pass 1 stripped plates and Pass 2 rebuilt proof plates)
- **Final Stage Status**: `STAGE_B_PACK_READY` (`30` `agent_verified` Schema v3.0 citations; `24` pre-1931 `2400x1650` RGB WebP proof plates `<= 1.15 MB`; `6` post-1930 external-link records with `scan.hosted_path = null`; `8/8` active Claim Architecture v1.0 claims `CLM-13300-001..008` stamped `independently_agent_reviewed`)

## 1. Executive Summary of Blind Pass 2 Audit Verdicts

1. **Old-Style 1744/1745 Trap A Boundary Enforced (Zero Spurious OED3 Antedatings)**:
   - Blind inspection of `CERT-13300-105` (title leaf `"LONDON: Printed for the AUTHOR, 1744."` + printed p. `(20)` / leaf 21 `"this Man cou'd make as great a Noiſe and a Rumpus as Swift's Peter, but poor Atterbury was forc'd to make his Speech."`) and `CERT-13300-106` (printed p. `(28)` / leaf 29 `"To the Scriblers on Pope's Death in the News Papers."`) confirmed that Wynter's octavo was printed after Alexander Pope's death on **May 30, 1744**, within Great Britain's Old-Style legal year `1744` (ending March 24, 1744/45). Because ESTC T90561 dates this identical printing `1744[1745]` and OED Online (`CERT-13300-101`) already cites Wynter's p. 20 sentence under `1745` (Merriam-Webster gives the same date without naming a witness, `CERT-13300-103`), the Red-Team judge upheld the **20-year queue-baseline tightening** against Etymonline/OED1 (`1764 -> 1744`) while enforcing **0 net new OED3 antedatings** (leaving `810_oed_submissions_volume_2_wave8_plus.md` untouched).
2. **Pre-1931 Rights Gate Enforcement (2 Post-1930 Dictionary Reprints Unplated)**:
   - **Caught & Remediated on `CERT-13300-307` (Skeat)**: Blind inspection of digital verso leaf 8 of Internet Archive `etymologicaldict00skea` caught `"FIRST EDITION 1879-1882 ... FOURTH EDITION 1910 / IMPRESSION OF 1963"`. Because the digitized physical object is a **1963** Clarendon Press impression (`publication_year: 1963 > 1930`), `CERT-13300-307` was unplated (`scan.hosted_path = null`), its WebP removed from `r2-scan-manifests/rumpus.json`, and its year updated to `1963` (`1963 impression [4th ed. 1910; 1st ed. 1879–1882]`).
   - **Caught & Remediated on `CERT-13300-308` (Weekley)**: Blind inspection of leaves 7–8 of Internet Archive `conciseetymologi00week` caught `"New York: E. P. Dutton & Co., Inc. / Revised Edition / 1952"`. Because the physical scan is the **1952** revised edition (`publication_year: 1952 > 1930`), `CERT-13300-308` was unplated (`scan.hosted_path = null`), its WebP removed from `r2-scan-manifests/rumpus.json`, and its year updated to `1952` (`1952 Revised Edition [1st ed. 1921 / 1924]`).
3. **Wrong-Leaf & Copyright-Year Remediation (`CERT-13300-404`, Lewis & Short)**:
   - Blind inspection of Pass 1's `leaf2032` on `harperslatindict00lewi` revealed a blank flyleaf/endpaper, and verso leaf 10 showed the actual Harper & Brothers copyright date **1879** (the copy’s title leaf 9 is undated). Pass 2 located the genuine headword entry on **digital leaf 1650 (printed p. 1606, col. 1)**: `"rumpus, i, m., a vine branch or runner (syn. tradux), Varr. R. R. 1, 8, 4."`, rebuilt `CERT-13300-404.webp` from leaf 10 (1879 copyright verso) + leaf 1650 (p. 1606 col. 1), and updated `source_url` and `publication_year` (`1879`).
4. **Sixteen Diplomatic Transcription, Pagination, & Imprint Refinements Applied**:
   - `CERT-13300-104` (OED1 1910): Verified phonetic notation `(rʌ·mpəs)` and recorded OED1's interpolated comma in `"without Riot, or Rumpus"` for comparison against `CERT-13300-201`.
   - `CERT-13300-105` & `106` (Wynter 1744): Recorded parenthesized page headers `(20)` and `(28)` and diplomatic unspaced `"HisGhoſt—"`.
   - `CERT-13300-107` (Foote 1764 *Mayor of Garret*): Verified `MDCCLXIV` P. Vaillant imprint, Act II p. 43 sig. `G2`, and exact punctuation `"Oh Major! ſuch a riot and rumpus!"`.
   - `CERT-13300-108` (*Opera Rumpus* 1783): Verified R. Baldwin No. 47 Pater-Noster-Row `MDCCLXXXIII` imprint on leaf 2.
   - `CERT-13300-109` (Godwin 1794 *Caleb Williams*): Verified Vol. III p. 86 long-*s* `"ſquire Foreſter... made the hell of a rumpus"`.
   - `CERT-13300-110` (Robinson 1796 *Angelina*): Verified Vol. I p. 188 `"At the ſteps of the portico my father met me. “So! Miſs Clarendon,” ſaid he, “you have made a fine rumpus in the family!"`.
   - `CERT-13300-201` (Mar. 21, 1768 *Boston-Gazette*): Verified No. 677 masthead on leaf 0, unnumbered p. `[3]` col. 1 on leaf 2, and exact ink `"without Riot or RUMPUS."` (zero comma).
   - `CERT-13300-202` & `203` (1770 *Trial of William Wemms*): Verified bracketed pagination `[ 22 ]` (leaf 32) and `[ 130 ]` (leaf 152) and J. Fleeming `M,DCC,LXX` Boston imprint.
   - `CERT-13300-204` (1821 *Real Life in London*): Verified Jones & Co. 1821 letterpress title leaf (leaf 11) and Vol. I p. 412 (leaf 453).
   - `CERT-13300-205`, `206`, `207` (1825, 1838, 1845 LoC Chronicling America newspapers): Verified `sp=1` mastheads on all three issues and unnumbered page brackets `p. [2], col. 4`, `p. [4], col. 3`, and `p. [2], col. 4`.
   - `CERT-13300-301` (1755 Johnson Vol. II): Noted inner-gutter tight binding with bracketed `[...]` on `"contr[...]"` and `"out [...] ſhape"` on sig. `13C2v`.
   - `CERT-13300-302` & `303` (1785 Grose 1st ed.): Verified unmarked `RUMPUS` flanked by `(cant)` entries on leaf 172 and `CHITTERLINS` on leaf 47.
   - `CERT-13300-304` (1806 Webster): Verified double-prime stress mark `Rum"ple` on p. 262 col. 2.
   - `CERT-13300-305` (1846 Jamieson/Johnstone): Verified p. 550 col. 1 substantive-only `RUMPTION, s.` and `RUMPUS, s.`.
   - `CERT-13300-403` (1610 *Aphorismes... des Iesvites*): Preserved original title-leaf compositor typos `"plublique"` and `"da la ſocieté"` before `"deſliez & rompus"`.

## 2. Complete Table of All 30 Audited Citations (`CERT-13300-101` .. `CERT-13300-404`)

| Cert ID | Type | Year / Date | Source & Location | Pass 2 Plate / Rights Status | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `CERT-13300-101` | `contextual_evidence` | 2011 / Dec. 2025 | OED Online, s.v. *rumpus, n.* (`1745` Wynter baseline) | `hosted_path: null` (post-1930 URL) | `agent_verified` |
| `CERT-13300-102` | `contextual_evidence` | 2011 / June 2026 | OED Online, s.v. *rumpus, v.* (`1839`), *rumption* (`1802`), *rumpus room* (`1930`) | `hosted_path: null` (post-1930 URL) | `agent_verified` |
| `CERT-13300-103` | `contextual_evidence` | 2026 | Merriam-Webster (`1745`) vs. Etymonline (`1764 (Foote)`) | `hosted_path: null` (post-1930 URL) | `agent_verified` |
| `CERT-13300-104` | `contextual_evidence` | 1910 | OED1 Vol. VIII, Pt. I, p. 893, col. 1 (`1764 FOOTE Mayor of G.`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-105` | `attestation` | 1744 [1744/45] | John Wynter, *Les Badinages... Or Wynter's Whims*, p. `(20)` (`"a Noiſe and a Rumpus"`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-106` | `contextual_evidence` | after May 30, 1744 | John Wynter, *Les Badinages*, p. `(28)` (`"On Pope's Death"`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-107` | `attestation` | 1764 [prem. 1763] | Samuel Foote, *The Mayor of Garret* (1st ed.), Act II, p. 43, sig. `G2` | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-108` | `attestation` | 1783 | *The Opera Rumpus; or, The Ladies in the Wrong Box!* (R. Baldwin), title leaf | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-109` | `attestation` | 1794 | William Godwin, *Caleb Williams* (1st ed.), Vol. III, p. 86 | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-110` | `attestation` | 1796 | Mary Robinson, *Angelina; A Novel* (1st ed.), Vol. I, p. 188 | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-201` | `attestation` | Mar. 21, 1768 | *The Boston-Gazette, and Country Journal*, No. 677, p. `[3]`, col. 1 (`"without Riot or RUMPUS."`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-202` | `attestation` | 1770 [Nov. 28, 1770] | *The Trial of William Wemms* (Boston: J. Fleeming), p. `[ 22 ]` (`"made a rumpus"`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-203` | `attestation` | 1770 [Nov.–Dec. 1770] | *The Trial of William Wemms* (Boston: J. Fleeming), p. `[ 130 ]` (`"breeding a rumpus"`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-204` | `attestation` | 1821 | *Real Life in London*, Vol. I (Jones & Co.), p. 412 (`"ripe for a rumpus"`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-205` | `attestation` | Sept. 30, 1825 | *American Watchman and Delaware Advertiser*, Vol. IV, No. 386, p. `[2]`, col. 4 | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-206` | `attestation` | Mar. 3, 1838 | *The Native American* (Washington, D.C.), Vol. I, No. 30, p. `[4]`, col. 3 | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-207` | `attestation` | Jan. 1, 1845 | *The Arkansas Banner* (Little Rock), Vol. II, No. 16, p. `[2]`, col. 4 (`"so din a rumpuss"`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-301` | `contextual_evidence` | Apr. 15, 1755 | Samuel Johnson, *Dictionary* (1st ed.), Vol. II, sig. `13C2v` (`0x rumpus`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-302` | `contextual_evidence` | 1785 | Francis Grose, *Classical Dictionary of the Vulgar Tongue* (1st ed.), leaf 172 (`RUMPUS`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-303` | `contextual_evidence` | 1785 | Francis Grose, *Classical Dictionary of the Vulgar Tongue* (1st ed.), leaf 47 (`CHITTERLINS`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-304` | `contextual_evidence` | 1806 | Noah Webster, *Compendious Dictionary*, p. 262, col. 2 (`0x rumpus`) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-305` | `contextual_evidence` | 1846 [1825 Suppl.] | John Jamieson / John Johnstone, *Scottish Dictionary*, p. 550, col. 1 | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-306` | `contextual_evidence` | 1905 | Joseph Wright, *English Dialect Dictionary*, Vol. V, p. 183, cols. 1–2 | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-307` | `hypothesis` | 1963 [4th ed. 1910] | Walter W. Skeat, *Etymological Dictionary*, p. 527, col. 2 (`rumbullion ~ rumpus`) | `hosted_path: null` (1963 impression unplated) | `agent_verified` |
| `CERT-13300-308` | `hypothesis` | 1952 [1st ed. 1921] | Ernest Weekley, *Concise Etymological Dictionary*, p. 362, col. 2 (Basel `rumpus`) | `hosted_path: null` (1952 rev. ed. unplated) | `agent_verified` |
| `CERT-13300-309` | `hypothesis` | July 31, 2024 | Anatoly Liberman, *Oxford Etymologist* (OUPblog, rejecting `rump`) | `hosted_path: null` (post-1930 URL) | `agent_verified` |
| `CERT-13300-401` | `rejected_lead` | 1764 | Samuel Foote, *The Patron* (1st ed.), Act III, p. 63 (`0x rumpus`, Trap D false baseline) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-402` | `rejected_lead` | 1754 | W. R. Chetwood, *William Owen Gwin Vaughan* (Dublin), title leaf (`0x` in 134,615 words, Trap D) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-403` | `rejected_lead` | 1610 | *Aphorismes... des Iesvites*, title leaf (`"deſliez & rompus"`, Trap C French participle) | `2400x1650` RGB WebP | `agent_verified` |
| `CERT-13300-404` | `rejected_lead` | 1879 | Lewis & Short, *Harpers' Latin Dictionary*, p. 1606, col. 1 (`rumpus` `"vine runner"`, Trap C) | `2400x1650` RGB WebP | `agent_verified` |
