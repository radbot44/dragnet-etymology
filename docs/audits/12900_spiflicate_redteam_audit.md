# Blind Pass 2 Red-Team Paleography & Masthead Audit Report — Case 12900 (`TGT-125`: *spiflicate*)

> Historical Pass 2 record. This report preserves that review as performed. For current conclusions and corrected locators, see the [edited case](../../src/content/cases/spiflicate.md): the 1837 sense remains a candidate, the 1854 reading is not exclusive, and the 1749 and 1823 image locators are n613 and n168 respectively.

- **Target**: `TGT-125` (`spiflicate`, provisional block `13100`)
- **Pass 1 Discovery Architecture**: 4 parallel disjoint subagent lanes (Lane A: Periodicals & BigQuery; Lane B: 18th-c. Cant & Literary Archives; Lane C: Orthographic/OCR Variants & Phonetic Skeletons; Lane D: Dictionary Baselines, Myths & Trap A–D Controls), merged into a 23-citation Pass 1 candidate dossier.
- **Pass 2 Blind Red-Team Judge**: `gemini-redteam` (inspected stripped citation metadata and raw archival page images independently BEFORE any Pass 1 narrative commentary).
- **Pre-1931 Proof Plates Verified**: `19 / 19` (`2400x1650` RGB WebP, `<= 5 MB`, `5,835,092` total bytes across 19 plates).
- **Post-1930 External Reference Baselines**: `4 / 4` (`CERT-12900-403` through `CERT-12900-406`, `scan.hosted_path = null`).
- **Active Claims Reviewed**: `7 / 7` (`CLM-12900-001` through `CLM-12900-007`, `100%` `independently_agent_reviewed` with verified three-layer SHA-256 fingerprints).

## 1. Summary of Concrete Trap A–D Defects Caught and Remediated in Pass 2

1. **Trap B Silent Normalization on `CERT-12900-204` (*The Liberator*, Dec. 21, 1860)**: Pass 1 normalized two comic dialectal spellings in the claimed quote (`"star spangled banner"` and `"starry amplitoods"`). Blind Pass 2 physical-ink inspection caught and restored the exact newsprint spoonerism `"the spar stangled banner"` and single-`r` `"stary amplitoods of onmittigated spiflication"`, and verified the December 21, 1860 front-page date line below the masthead banner.
2. **Trap B Margin & Resolution Fixes (`CERT-12900-108`, `CERT-12900-109`, `CERT-12900-201`, `CERT-12900-204`, `CERT-12900-302`)**: Blind Pass 2 caught a left-edge crop clip on May 17, 1845 *Holly Springs Gazette* (`CERT-12900-108`, widened leftward to `x=780` so `deduce`, `nourishin'!`, and `can!` appear intact), replaced blurry LOC `pct:` thumbnails with full-resolution pixel crops on `CERT-12900-109` and `CERT-12900-204`, and verified widened right/bottom margins on `CERT-12900-201` (preserving `—Fall River Patriot.`) and `CERT-12900-302` (preserving `SPIFFED..SPIFLICATE`).
3. **Trap A Undated Imprint & Leaf Pointer Fixes (`CERT-12900-301`, `CERT-12900-303`, `CERT-12900-304`)**:
   - `CERT-12900-301` (B. E. Gent., *Canting Crew*, c. 1699): Corrected body leaf from `n162` (`ST`) to `n160` (`SP`: `Spider's-web` -> `Spill`) and set `masthead_date_verified: false` because the physical title leaf carries no printed year (`[1699]` is Wing/EEBO catalog dating).
   - `CERT-12900-303` (Hotten 1864 *Slang Dictionary*): Corrected body leaf from `n275` (p. 242) to `n274` (p. 241).
   - `CERT-12900-304` (O. Henry, *The Four Million*): Rejected undated A. L. Burt reprint scans in favor of McClure's `MCMVII` (`1907`) Third Impression scan (`fourmillionthe00henrrich`), verifying both `MCMVII` on the title leaf and `Copyright, 1906, by McClure, Phillips & Co. / Published April, 1906 / Third Impression` on the copyright verso (`p. [114]`).
4. **Trap A Printed Folio Calibrations (`CERT-12900-107`, `CERT-12900-203`, `CERT-12900-302`)**: Corrected printed page numbers to match the physical scanned editions: p. `141` on Haliburton 1838 (`CERT-12900-107`), p. `262` on Dickens 1839 (`CERT-12900-203`), and p. `223` on Hotten 1860 (`CERT-12900-302`), and explicitly disclosed Sixth Edition (`1796`) on Pasquin (`CERT-12900-104`) and Eighth Edition (`1818`) on Moore (`CERT-12900-105`).
5. **Trap C Falsifications & Sense Boundaries (`CERT-12900-201`, `CERT-12900-202`, `CERT-12900-302`, `CERT-12900-401`, `CERT-12900-402`)**:
   - Upheld `CERT-12900-401` (*Tom Jones* 1749) as `rejected_lead` (falsified baseline attribution).
   - Upheld `CERT-12900-402` (June 28, 1854 *Daily Evening Star*) as `rejected_lead` for the `'drunk'` sense (90-degree heatwave exhaustion).
   - Documented the reprint credit (`—Fall River Patriot.`) and contextual intoxication inference boundary on `CERT-12900-201` (`CLM-12900-002`) and the thieves'-cant `'betrayal'` sense boundary on `CERT-12900-202` (`CLM-12900-003`).

## 2. Surviving vs. Falsified Citations Ledger

- **Promoted `attestation` (`14`, all `agent_verified` & `masthead_date_verified: true`)**: `CERT-12900-101` (Dec. 1749), `CERT-12900-102` (1785), `CERT-12900-103` (1788), `CERT-12900-104` (1796), `CERT-12900-105` (1818), `CERT-12900-106` (1827), `CERT-12900-107` (1838), `CERT-12900-108` (May 17, 1845), `CERT-12900-109` (Oct. 31, 1882), `CERT-12900-201` (June 27, 1837 — **net new 68y 9m OED & 16y 26d GDoS antedating**), `CERT-12900-202` (1823 — **16y OED antedating of `spiflication, n.`**), `CERT-12900-203` (1839), `CERT-12900-204` (Dec. 21, 1860), `CERT-12900-304` (1907 [cop. Apr. 1906]).
- **Promoted `contextual_evidence` (`6`: `2` pre-1931 `agent_verified` + `4` post-1930 `externally_recognized`)**: `CERT-12900-301` (c. 1699 negative cant control), `CERT-12900-302` (1860 Hotten lemma-separation control), `CERT-12900-403`..`406` (OED & GDoS baselines).
- **Promoted `hypothesis` (`1`, `agent_verified`)**: `CERT-12900-303` (1864 Hotten `stifle`/`suffocate` conjecture).
- **Falsified / Reclassified `rejected_lead` (`2`, `agent_verified`)**: `CERT-12900-401` (1749 Fielding *Tom Jones* misattribution), `CERT-12900-402` (June 28, 1854 *Daily Evening Star* heatwave dialogue misclassified as `'drunk'` in GDoS).
