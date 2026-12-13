# Pass 2 Independent Blind Red-Team Audit Report — Case 11500 (`riffraff`, `TGT-051`)

- **Run ID**: `RUN-11500-riffraff` (`block_number: 11500`)
- **Target**: `TGT-051` — **`riffraff`** (`slug: "riffraff"`)
- **Pass 1 Proposer**: `gemini-proposer-11500`
- **Pass 2 Blind Reviewer**: `gemini-redteam-11500` (`Proposer != Judge` atomic lock verified)
- **Audit Date**: `2026-12-12`
- **Audit Outcome**: **`STAGE_B_PACK_READY`** (`26/26` citations promoted to `agent_verified` — `21` `attestation`, `4` `contextual_evidence`, `1` quarantined `rejected_lead`; `23/23` pre-1931 `2400x1650` RGB WebP proof plates verified `<= 5 MB`; `3/3` post-1930 digital reference records verified with `scan.hosted_path = null`; `9/9` claims in `public/claims/riffraff.json` stamped `independently_agent_reviewed` via `REV-11500-001-01`..`REV-11500-009-01` with `0` validator errors)

## 1. Blind Audit Execution Protocol (`blind_audit=true` First)

1. **Blind Primary-Scan First Pass**: Prior to reading any Pass 1 `dossier_markdown`, `monograph_markdown`, `notes`, `short_gloss`, `linguistic_note`, or `analysis_notes`, `gemini-redteam-11500` called `get_target_brief(slug_or_id="riffraff", blind_audit=true)` and acquired the exclusive reviewer lock (`AWAITING_AUDIT` -> `AUDITING_REDTEAM`).
2. **Independent Pixel, Title-Leaf, and Live-Dictionary Inspection**:
   - Downloaded and visually inspected all 23 pre-1931 composite 3-panel proof plates (`CERT-11500-001` and `CERT-11500-005` through `CERT-11500-026`), verifying pixel dimensions (`2400x1650`), color space (`RGB` WebP), byte budgets (`129,080` to `547,160` bytes; all well below the `5 MB` cap), and exact 64-character SHA-256 content-addressed R2 keys (`/scans/riffraff/CERT-11500-XXX.<sha256>.webp`).
   - Fetched original Internet Archive title leaves, frontmatter advertisements, printer's devices, and colophon gatherings to audit physical imprint dates independently against Trap A (`CERT-11500-001`, `CERT-11500-006`, `CERT-11500-009`, `CERT-11500-011`, and `CERT-11500-026`).
   - Independently queried and browsed live digital dictionary entries (`CERT-11500-002` *OED Online*, `CERT-11500-003` *Merriam-Webster.com* & *Dictionaries of the Scots Language / SND* `snd00080129`, and `CERT-11500-004` *Green's Dictionary of Slang* `4n4x6qq`) as of December 12, 2026.

## 2. Red-Team Diplomatic & Bibliographic Tightening (4 Remediations)

Blind ocular inspection upheld every chronological claim and baseline calculation in Case 11500 while catching and remediating four minor diplomatic and live-dictionary quotation discrepancies prior to promotion:

1. **`CERT-11500-026` (1600 Richard Greenham, *Second Part of the Workes*, p. 433 — Quarantined 1531 Trap A UMI Microfilm Splice)**:
   - *Blind Finding*: Physical collation of leaf `n0` (St. Asaph Cathedral copy) independently confirmed the `1600` Felix Kyngston / Ralph Jacson London imprint (`"at the ſigne of the Swan. 1600."`, `STC 12315`) inside the UMI reel wrapper mis-cataloged by Internet Archive as `1531` (*Johan Frith unto the christen reader*). On p. 433 (`sig. Ff1r`), line 9 prints `who doubtleſſe knew the truth` (`d-o-u-b-t-l-e-ſ-ſ-e`) and line 12 prints `counted it riffe raffe,` (with printed comma and manuscript caret keyed to the outer iron-gall gloss `+ dirt & doung`), whereas Pass 1's transcript had omitted `t` in `doubleſſe` and dropped the comma after `riffe raffe`.
   - *Action*: Corrected `verbatim_quote` to `doubtleſſe` and `riffe raffe,`, preserved `record_type: "rejected_lead"` (`catalog_year: 1531`, `masthead_year: 1600`), and promoted `verification_level` to `"agent_verified"`.
2. **`CERT-11500-015` (1589 John Rider, *Bibliotheca Scholastica*, cols. 1229–1230)**:
   - *Blind Finding*: At the column-wrap from col. 1229 line 60 (`Riffe-raffe, or con-`) to col. 1230 lines 1–2, Joseph Barnes's Oxford letterpress prints a period after the first numbered Latin gloss (`fuſed. 1 Promiſcue. 3 permiſcue, adu.`), whereas Pass 1 transcribed a comma (`1 Promiſcue,`).
   - *Action*: Restored the printed period in `CERT-11500-015` (`verbatim_quote`, `short_gloss`, `analysis_notes`) and synchronized `src/content/cases/riffraff.md`.
3. **`CERT-11500-011` (1546 Polydore Vergil / Thomas Langley, *An Abridgement*, Bk. VIII, Richard Grafton, `STC 24655`) & `CERT-11500-009` (1526 William Bonde, *Pilgrymage of perfection*, Pynson, `STC 3277`)**:
   - *Blind Finding*: Inspection of leaf `n0` and leaf `n323` of the digitized British Museum copy (`CERT-11500-011`) confirmed Grafton's `RG` graft-on-tun device at the close of Book VIII and the `STC 24655` title-leaf date `"the .xxv. daie of Ianuarie, the yere of OVR LORDE, M.D.XLVI."` (reissuing the April 16, 1546 edition; either issue antedates *OED* Sense †1c `1570` Foxe by 24 calendar years). On `CERT-11500-009` (`fo. viij.r`), documented the `9`-shaped blackletter Tironian `con-` siglum before `maũdemẽt` and verified both `ryffe raffe:` tokens letter-by-letter.
4. **`CERT-11500-003` (*Merriam-Webster Online* & *SND*) and `CERT-11500-004` (*Green's Dictionary of Slang Online*)**:
   - *Blind Finding*: Live December 12, 2026 browsing showed that Pass 1 quoted an older phrasing for *Merriam-Webster* (`CERT-11500-003`) and conflated *OED*'s `raff, n.³` definition phrasing into *Green's Dictionary of Slang* entry `4n4x6qq` (`CERT-11500-004`).
   - *Action*: Tightened `CERT-11500-003` to exact live *Merriam-Webster* `Word History` text (`"Middle English ryffe raffe, from rif and raf every single one, from Anglo-French rif e raf altogether. First Known Use: 15th century, in the meaning defined at sense 1b"`) alongside verbatim *SND* `snd00080129`, and tightened `CERT-11500-004` to exact live *GDoS* `4n4x6qq` text (`"raff n. [SE riff-raff] (UK campus) a vulgar, worthless person"`, `1780–1967`).

## 3. Trap A–D, Pre-1931 Rights Gate & Chronological Verification Matrix

| Cert ID | Year | Attested Form | Record Type | Trap A–D & Rights Gate Audit Findings | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `CERT-11500-001` | 1914 | `Riff-raff, riffraff¹` | `contextual_evidence` | OED1 Vol. VIII Pt. I p. 663 cols. 2–3 verified on `2400x1650` WebP (`1914 <= 1930`). | `agent_verified` |
| `CERT-11500-002` | 2026 | `riff-raff, n.¹ & adj.` (+ cluster) | `contextual_evidence` | Live OED3 (rev. June 2010, mod. Dec. 2026) benchmarks verified; `scan.hosted_path = null`. | `agent_verified` |
| `CERT-11500-003` | 2026 | `riffraff` / `riff-raffery` | `contextual_evidence` | Live MW + SND `snd00080129` verified & tightened verbatim; `scan.hosted_path = null`. | `agent_verified` |
| `CERT-11500-004` | 2026 | `raff, n.` (`1780–1967`) | `contextual_evidence` | Live GDoS `4n4x6qq` verified & tightened verbatim; `scan.hosted_path = null`. | `agent_verified` |
| `CERT-11500-005` | 1889 | `ryf e raf` / `ryf raf` (`10. B omet e.`) | `contextual_evidence` | Bozon *Contes moralisés* §101 p. 122 & fn. 10 (`BL Add. MS 46919`, `c. 1320–1330`) verified; 1889 print year strictly kept (Trap D clean). | `agent_verified` |
| `CERT-11500-006` | 1810 | `rif no raf` | `attestation` | Mannyng *Langtoft's Chronicle* (`1338`; Hearne `1725`) verified on Bagster's `April 21, 1810` red-ink Advertisement leaf `n8` & p. 111 thorn ink. | `agent_verified` |
| `CERT-11500-007` | 1873 | `raf` (`chaf and raf`) | `attestation` | *Palladius On Husbondrie* (`c. 1420`; EETS 1873, p. 31, st. 119, fn. 4 `purgamenta`) verified on plate. | `agent_verified` |
| `CERT-11500-008` | 1876 | `ryffe raffe` | `attestation` | *Gregory's Chronicle* (`BL MS Egerton 1995`, `c. 1475`; Camden Soc. 1876, p. 191 & fn. `a`) verified; confirms Tier-1 English compound baseline. | `agent_verified` |
| `CERT-11500-009` | 1526 | `ryffe raffe` (2x) | `attestation` | Bonde *Pilgrymage of perfection* (Pynson 1526, `STC 3277`, `fo. viij.r`, `sig. B.iiij.r`) verified; fixes OED1's 1531 `fol. 5` conflation. | `agent_verified` |
| `CERT-11500-010` | 1557 | `riffe raffe` | `attestation` | More *Confutacion* Bk. VII (`1533`; 1557 *Workes* p. 686 col. 2, marginal gloss `A lewde company.`) verified; 1557 folio date strictly anchored. | `agent_verified` |
| `CERT-11500-011` | 1546 | `riffe raffe` (`But al this riffe raffe`) | `attestation` | Langley tr. *Polidore Vergile* (Grafton 1546, `STC 24655`, Bk. VIII, leaf `n309`) verified; **24 calendar years** earlier than OED Sense †1c (`1570` Foxe). | `agent_verified` |
| `CERT-11500-012` | 1577 | `rifraffe` | `attestation` | Peacham *Garden of Eloquence* (1577, `STC 19497`, `sig. C.iiij.r`, `¶ Onomatopeia.`) verified; **5 calendar years** earlier than OED3 `†riff-raff, n.²` (`1582`). | `agent_verified` |
| `CERT-11500-013` | 1577 | `riffe raffe` (`riffe raffe and refuſe geere`) | `attestation` | Bullinger tr. H. I. (1577, `STC 4056`, p. 287 col. 2, `sig. Tt.iiij.r`) verified; **31 calendar years** earlier than `?1608` (**35 calendar years** vs. `1612` print) on `riff-raff, adj.` | `agent_verified` |
| `CERT-11500-014` | 1583 | `riffe raffe` (`euerie riffe raffe`) | `attestation` | Charke *Answeare for the Time* (1583, `STC 5008`, `fol. 81r`, `sig. X1r`) verified; **19 calendar years** earlier than OED Sense 1d (`1602` Davies). | `agent_verified` |
| `CERT-11500-015` | 1589 | `Riffe-raffe, or confuſed` | `attestation` | Rider *Bibliotheca Scholastica* (1589, cols. 1229–1230) verified; restored period in `1 Promiſcue. 3 permiſcue, adu.` | `agent_verified` |
| `CERT-11500-016` | 1611 | `rif ny raf` / `ne rifle, ne rafle` / `Rifler` | `contextual_evidence` | Cotgrave *Dictionarie* (1611, `STC 5830`, `R I E — R I G` col. 2) verified across all three entries. | `agent_verified` |
| `CERT-11500-017` | 1699 | `Riff raff` | `attestation` | B. E. *Canting Crew* (1699, `Wing E6`, `R I — R O` col. 1) verified without cant marker `c.` | `agent_verified` |
| `CERT-11500-018` | 1785 | `RAFFS` / `RIFF RAFF` | `attestation` | Grose *Vulgar Tongue* 1st ed. (1785, `ESTC T136345`, leaf `n163`) verified; remediates OED1 Vol. VIII p. 103 typo `1783`. | `agent_verified` |
| `CERT-11500-019` | 1803 | `RAFF` | `attestation` | *Gradus ad Cantabrigiam* (1803, p. 111) verified; `RAG-A-MUFFIN` folk-etymology refuted by `c. 1420` `raf`. | `agent_verified` |
| `CERT-11500-020` | 1835 | `riff-raffery` (noun) | `attestation` | *Blackwood's* Vol. 37 No. 230 (Jan. 1835, p. 99, running head `1835.]`) verified; unrecorded in OED3; kills 1817 Google serial-start ghost. | `agent_verified` |
| `CERT-11500-021` | 1835 | `riff-raffery` (attributive adj.) | `attestation` | Wilson *Noctes Ambrosianae* No. LXX (*Blackwood's*, Jan. 1835, p. 138) verified; fixes SND's `1834` collected-edition date. | `agent_verified` |
| `CERT-11500-022` | 1850 | `riffraffy` | `attestation` | Judd *Richard Edney* (Boston 1850, p. 145, `sig. 13`) verified on 1st-edition letterpress. | `agent_verified` |
| `CERT-11500-023` | 1858 | `Riffraffism` | `attestation` | *The Liberator* (Boston, July 23, 1858, Vol. 28 No. 30, p. 1 col. 1) verified; unrecorded OED3 ideological derivative. | `agent_verified` |
| `CERT-11500-024` | 1905 | `riffle-raffle` | `attestation` | Crockett *The Cherry Ribband* (1905, Ch. XX, p. 131) verified; **72 calendar years** postdating OED3's `1833` obsolescence cutoff. | `agent_verified` |
| `CERT-11500-025` | 1920 | `riff-raffish` | `attestation` | Salaman *Londoners Then and Now* (1920, p. 26) verified; unrecorded OED3 adjective (**89 calendar years** before 2009 Wiktionary quote). | `agent_verified` |
| `CERT-11500-026` | 1600 | `riffe raffe` (`+ dirt & doung`) | `rejected_lead` | Greenham *Second Part of the Workes* (1600, `STC 12315`, p. 433; title leaf `n0` dated `1600` vs. IA catalog `1531`) quarantined under Trap A; fixed `doubtleſſe`. | `agent_verified` |

## 4. Claim-Level Review Summary (`CLM-11500-001`..`CLM-11500-009`)

All nine claims in `public/claims/riffraff.json` were independently audited against the promoted primary ledger `public/ledgers/riffraff.json` and R2 scan manifest `public/data/r2-scan-manifests/riffraff.json`, stamped via `scripts/record_claim_review.py` (`REV-11500-001-01` through `REV-11500-009-01`, `reviewer_id: "gemini-redteam-11500"`, `reviewer_kind: "independent_agent"`, `model_version: "gemini-3.1-pro"`, `review_date: "2026-12-12"`, `recommendation: "uphold"`), and verified clean (`0` errors) across `validate-claims.mjs`, `validate_submission.py`, and `validate-site.mjs`.
