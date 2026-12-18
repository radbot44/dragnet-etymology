# DRAgNEt Pass 2 Blind Red-Team Audit Report: `flabbergast` (Case 11900, TGT-062)

- **Run ID:** `RUN-11900-flabbergast`
- **Target ID:** `TGT-062` (`flabbergast`, Provisional Block `11900`)
- **Pass 1 Proposer:** `gemini-scheduled-proposer` (65 candidate citations)
- **Pass 2 Red-Team Auditor:** `gemini-scheduled-redteam` (4 independent blind subagents)
- **Audit Date:** 2026-12-16
- **Outcome:** `STAGE_B_PACK_READY` (55 `agent_verified` records, 5 `rejected_lead` falsifications, 5 duplicate-edition records retired cleanly; 60 unique records in final ledger; 52 pre-1931 R2 proof plates; 8/8 `independently_agent_reviewed` claims).

## 1. Headline Findings & Antedating Verification
1. **August 1772 Periodical Antedating (`CERT-11900-101`, `CLM-11900-001`):** Blind inspection of *The Town and Country Magazine* (Vol. 4, August 1772, p. 407, col. 1) confirms title-page date `"For AUGUST, 1772"` and physical ink `"flabbergaſted"` in `"Observator"`'s essay `"On New Words"`, pinning the original London periodical source reprinted in *The Annual Register for 1772* (published 1773, p. 191, `CERT-11900-201`) — 1 calendar year ahead of the OED's 1773 imprint baseline.
2. **1784–1785 Fiction & Cant Lexicography (`CERT-11900-103`, `CERT-11900-301`, `CLM-11900-002`):** *Loyola. A Novel.* (1784, p. 151) verifies OED's earliest participial adjective witness, and Francis Grose's *A Classical Dictionary of the Vulgar Tongue* (1785, leaf n84) verifies `FLABAGASTED, confounded`.
3. **1823 Suffolk Correction (`CERT-11900-302`, `CLM-11900-003`):** Edward Moor's *Suffolk Words and Phrases* (1823, p. 127) confirms the 1823 dialect attestation is **Suffolk** (East Anglia), correcting modern `"Sussex"` attributions.
4. **Trap B Paleographic Fix (`CERT-11900-215`):** Anthony Trollope's *The Bertrams* (1859, Vol. II, p. 126) reads double-`b` `"flabbergasted"` in physical ink, correcting the Pass 1 single-`b` transcription.

## 2. Falsified Leads (`rejected_lead`) & Retired Duplicates
- **Falsified (`CERT-11900-316`, Trap B long-s misreading):** Nathan Bailey (1735, leaf n284) under `"To DRI'BBLE"` prints **`to ſlabber`** (*slabber*, 'to drool') with an uncrossed long-s, **not** `flabber`.
- **Falsified (`CERT-11900-319`):** Willem Sewel (1735, leaf n197, p. 176) prints `FLABBY` and `to FLAP`; neither `flappen` nor `geest` appears.
- **Falsified off-leaf/cropped plates (`CERT-11900-104`, `106`, `107`):** Hosted plates captured adjacent leaves or gutter crops (`FLY` in 1811 *Lexicon Balatronicum*; `FLE` in 1823 Egan's *Grose*; p. 80 in 1825 *Sportsman's Slang* — superseded by verified p. 94 in `CERT-11900-206`).
- **Retired Duplicate Editions (5):** `CERT-11900-102` (superseded by `201`), `105` and `205` (superseded by `302`), `202` (superseded by `103`), and `320` (superseded by `304`).

[A Way with Words](https://waywordradio.org/flabbergasted-origin-unknown/) identified the August 1772 magazine issue before this audit. This case verifies the page and the reprint; it does not claim discovery of the magazine witness. The inspected Annual Register copy is the Dublin corrected edition (1773).
