# Pass 2 Independent Blind Red-Team Audit Report: `sprocket` (`TGT-166` / Case 3800)

**Red-Team Reviewer:** `gemini-redteam-4500` (`!= gemini-proposer-4500`, strict blind separation via `blind_audit=true`)  
**Audit Date:** November 29, 2026  
**Audited Scope:** 72 Schema v3.0 citations (`CERT-3800-101`..`CERT-3800-418`) across four 18-certificate batches (`RT1`..`RT4`) and 72 pre-1931 R2 WebP proof plates (45 newly rebuilt during Pass 2).

## 1. Blind Audit Protocol & Summary Metrics

All four Pass 2 Red-Team batches operated under zero-egress blind separation using the stripped `blind_audit=true` target brief (`dossier_markdown`, `notes`, `short_gloss`, `linguistic_note`, and `analysis_notes` removed prior to inspection):

- **Total Citations Verified & Promoted to `agent_verified`**: `72 / 72` (`35` attestations, `23` contextual evidence, `7` hypotheses, `7` rejected leads).
- **Composite Pre-1931 WebP Proof Plates Rebuilt in Pass 2**: `45 / 72` (`18` in Batch 1, `3` in Batch 2, `18` packaged / `17` rebuilt in Batch 3, `6` in Batch 4).
- **Cross-Shard Duplicate `source_url` Collisions Resolved**: `3 -> 0` (`72 / 72` globally unique HTTPS primary-source deep links).

## 2. Adversarial Catch & Remediation Log

1. **Cross-Shard URL De-Overlaps (`RT2` & `RT3`)**:
   - `CERT-3800-206`: Re-anchored from colliding OED1 `leaf n741` (`p. 702`, owned by `CERT-3800-101`) to [OED1 Vol. IX, Part I, p. 705 (`leaf n744`)](https://archive.org/details/newenglishdicpt109murruoft/page/n744/mode/1up), capturing Kent/Sussex `Sprug (sprog)`, `†Sprund` (paired with `sprot`), and Dutch-loan `†Sprunk`, with rebuilt WebP.
   - `CERT-3800-213`: Re-anchored from colliding Bailey 1730 `leaf n197` (`Coving Cornice`, owned by `CERT-3800-111`) to [Bailey 1730 sig. 7R2r (`leaf n686`)](https://archive.org/details/b30449819/page/n686/mode/1up), proving alphabetical headword omission (`SPRIT-Sail -> To SPROUT`, `0x SPROCKET`), with rebuilt WebP.
   - `CERT-3800-301`: Replaced colliding OED1 `leaf n741` with [Edward H. Knight's *American Mechanical Dictionary*, Vol. III (New York: Hurd and Houghton, 1877 \[cop. 1876\], p. 2292, col. 2, `leaf n422`)](https://archive.org/details/knightsamerican03knight/page/n422/mode/1up), exposing OED1's `2292/1` column mis-citation while rejecting post-1880 Houghton, Mifflin reprints.
2. **Adversarial Antedating Upgrade (`RT4`)**:
   - `CERT-3800-405`: Replaced March 1897 *Outing* (`front sprocket`, postdating OED1's 1893 cycle-ellipsis baseline by 4 years) with [Harry M. Pope's U.S. Patent No. 375,714 (*Velocipede*, filed 28 February 1887; granted 27 December 1887)](https://patents.google.com/patent/US375714A/en), verifying five elliptical cycle `sprocket` tokens (`"driving-sprockets"`, `"the sprocket E"`, `"each side of the sprocket"`) **5 to 6 years earlier** than OED1 `1893`.
3. **Bibliographic, Signature, Pagination & Diplomatic-Ink Fixes (`RT1`–`RT4`)**:
   - `CERT-3800-102` (Parish & Shaw 1888): Corrected frontmatter `List of Authorities p. viii` (1887 EDS issue) to printed `List of Books, [p. xi]` (`leaf n17`).
   - `CERT-3800-103` (Cotton 1920): Restored printed tilde in `workmanshyp̃p` and added `p. 6` footnote `†` + 18 June 1525 audit leaf (`n52`, Fol. 100r) to rebuilt plate.
   - `CERT-3800-106` (Moxon 1693): Corrected `p. 168` to printed `p. 169 [misnumbered for 168]` (`leaf n215`) and `Plate 11` from `leaf n185` to `leaf n191`.
   - `CERT-3800-107` & `109` (Neve 1703 & 1726): Corrected 1703 Sussex Dedication to `sig. A2r` and *Furrings* cross-ref to `p. 146` (`leaf n183`); corrected 1726 *Ashlar* signature to `sig. C2v, col. 1` and fixed microfilm misreading `they ſell them` to printed `they toll them`.
   - `CERT-3800-108`, `111`, `112`, `115`, `116`: Fixed gathering signatures on Harris 1710 (`sig. M1v`), Bailey 1730 (`sig. Ccc1v`), Salmon 1738 (`sig. T1r`), Crabb 1823 (`sig. 3T3v`), and APS [1887] (`p. 119, col. 2`).
   - `CERT-3800-201`, `204`, `205`, `208`, `212`, `216`: Fixed Wright & Wülcker to `line 37`, Kiliaan 1599 to `sig. Kk3r` & `'ſpor-kelle'`, Cotgrave 1611 to `sig. M4v`, Ray 1691 `'Cuſtom,'`, and added `Jan. 16, 1891` fascicle copyright leaf (`n223`) to Century Dictionary `CERT-3800-216.webp`.
   - `CERT-3800-304`, `310`, `318`: Upgraded Blanckley 1750 plate with Paul Fourdrinier's 1750 engraved title cartouche and all seven p. 126 copperplate vignettes; added p. 2 `"what I term a sprocket wheel"` to Nield 1847 `US5,379`; corrected *Building News* `catalog_year: 1864 -> masthead_year: 1889`.
   - `CERT-3800-406`, `409`, `418`: Proved OED1's July 1897 *Outing* `"277/2"` locus is a slip error for `p. 371, cols. 1–2`; built dual *Official Gazette* p. 113 + `US478,436` plate on `CERT-3800-409`; paired C. W. Bardsley's 1901 p. 709 `0x *Sprocket` surname proof on `CERT-3800-418`.
