# DRAgNEt Pass 2 Adversarial Red-Team Audit Report — Case 10600: "gumption" (RUN-10600-gumption / TGT-031)

- **Run ID / Block**: `RUN-10600-gumption` / Case `10600`
- **Target ID / Headword**: `TGT-031` / `gumption` (*gumption*, *gumsheon*, *gumtion*, *gawmtion*, *rumgumption*, *rummlegumption*, *gumptionless*, *gumptious*, *rumgumptious*)
- **Proposer Agent**: `gemini-proposer-10600`
- **Red-Team Judge**: `gemini-redteam-10600` (4 independent blind Pass 2 audit shards, `proposer != judge`)
- **Disposition**: `STAGE_B_PACK_READY` (`open_draft_pr: true`; `100%` of `56` Schema v3.0 citations verified at `verification_level: "agent_verified"`; `100%` of `10` v1.0 active claims independently reviewed as `REV-10600-001-01` through `REV-10600-010-01` at `review_status: "independently_agent_reviewed"`)
- **Best Verified Word-Family Antedatings**:
  1. **`gumptious, adj.` (`May 1823` vs. OED `1853`, `-30 years`)**: Independently upheld on both John Badcock's May 1823 *Slang* (`CERT-10600-406`, Pref. p. iii, p. 79, & p. 92, Sense 1 `'knowing, shrewd'`) and Edward Moor's 1823 *Suffolk Words and Phrases* (`CERT-10600-407`, p. 158 `Gumshus or Rumgumshus`, Sense 2 `'quarrelsome, refractory, bumptious'`, `-64 years` vs. SND `1887`), bridged by the August 17, 1844 *Arkansas Intelligencer* (`CERT-10600-410`, `-8 years, 4 months` US press) and Bulwer-Lytton's March 1851 *Blackwood's Edinburgh Magazine* serial printing (`CERT-10600-411`, `-2 years` vs. OED's 1853 book edition).
  2. **`gumptionless, adj.` (`1819` vs. OED `1823`, `-4 years`)**: Independently upheld on [James Rennie], *Saint Patrick: A National Tale of the Fifth Century*, Vol. III (`1819`, p. 46: `"Haud your gumptionless tongue, man"`, `CERT-10600-404`), restoring printed medial `-p-` omitted by SND's `"gumtionless"`.
  3. **Sense 2 (`'pluck, fighting courage, enterprising initiative'`, `Jan. 1836` vs. SND `1868`, `-32 years`)**: Independently upheld on *The North American Quarterly Magazine* (`Jan. 1836`, Vol. VII, No. XXXIII, p. 200: `"the gumption and pluck o' Tom Thistlewood"`, `CERT-10600-211`) and *Milwaukee Daily Sentinel* (`Aug. 13, 1858`, `CERT-10600-213`), following earliest US newspaper diffusion on **September 12, 1788** (*The Daily Advertiser*, NY, `CERT-10600-202`).
  4. **Painter's `Gumtion` (`1803/1828`) & Pre-1719 `Rumgumption` (`1686`)**: Independently upheld George Stuart's June 12, 1686 quarto (`CERT-10600-101`, with printed marginal gloss `"(f) Common-Sense."`), William Hamilton's July 24, 1719 Edinburgh *Familiar Epistles* pamphlet (`CERT-10600-103`), and Julius Caesar Ibbetson's first-person coinage testimony (`1828 [1803]`, p. xii: `"I gave it a ludicrous appellation, Gumtion, which it now universally bears"`, `CERT-10600-306` & recipe `CERT-10600-307`).

## 1. Blind Audit Protocol & Forensic Amendments Across Shards A–D

All four Red-Team shards audited raw archive JPEGs, title pages, colophons, NDNP microfilm sequences, and `2400x1650` WebP proof plates strictly from the stripped blind brief (`blind_audit=true`, omitting `dossier_markdown`, `short_gloss`, `linguistic_note`, and `analysis_notes`) before unblinding Pass 1's candidate dossier:

- **Shard A (`CERT-10600-101`..`113` — `8 UPHELD`, `3 AMENDED`, `2 FALSIFIED` controls confirmed)**:
  - Amended `CERT-10600-105` (April 15, 1731 *Grub-street Journal* No. 67) correcting `"Featires"` -> `"Shapes and Features"` and rebuilt `CERT-10600-105.webp`; amended `CERT-10600-107` (Sept. 27, 1784 *Caledonian Mercury*) restoring terminal period `"In sic a lybell."` and unclipping left column margin; amended `CERT-10600-112` (1804 Whitfield) lineation (`lines 15–22`); confirmed Trap B `CERT-10600-102` (1711 Defoe `"pre- / ſumption"`) and Trap A `CERT-10600-113` (Oct. 1892 *Gentleman's Magazine* indexed as `"1731"`).
- **Shard B (`CERT-10600-201`..`213` — `8 UPHELD`, `4 AMENDED`, `1 FALSIFIED` control upheld + `1` rebuilt)**:
  - Double Trap A/B catch on `CERT-10600-204` (Sept. 10, 1792 *Potowmac Guardian*): physical p. 4 colophon proves Nathaniel Willis printed the issue at **Martinsburg, Virginia** (not cataloged Shepherdstown) and printed 4 asterisks (`R****T`), not 5 (`R*****T`); rebuilt `CERT-10600-204.webp` and `CERT-10600-201.webp` (unclipping left edge on July 14, 1788 `"Major Cumpſton"` `rejected_lead`); verified 1807 2nd-edition pamphlet state on `CERT-10600-205` (*Salmagundi* No. IV); restored literal 1816 foul-case sort `"eonversation"` on `CERT-10600-206` (Pickering).
- **Shard C (`CERT-10600-301`..`314` — `3 UPHELD`, `10 AMENDED` + `1 FALSIFIED` control amended)**:
  - Rebuilt 10 proof plates (`301`, `302`, `304`, `305`, `308`, `309`, `310`, `312`, `313`, `314`) and synchronized exact Internet Archive leaf locators (`/page/n616` on Jamieson 1808 `304`; `/page/n229` on Field 1835 `308`; `/page/n121` p. 65 `"To Make Flanders Varnish"` on Mérimée/Taylor 1839 `309`, removing spurious `"for a quarter of an hour"`; outer `1841` `MDCCCXLI` general title leaf `n4` on Jamieson *Supplement* `310`; `/page/n130` on Feb. 18, 1860 *Notes and Queries* `311`; `/page/n399` on Wedgwood 1872 `312`; `/page/n22` p. 11 with actual flanking entries `Rough... Rumgumshaws... Rungs` on Hutton/Skeat `313`; and `/page/n773` p. 762 framing bottom-col. 2 `GUMPTION, sb.` on Wright 1900 `314`).
- **Shard D (`CERT-10600-401`..`416` — `15 UPHELD`, `1 AMENDED`)**:
  - Upheld all 11 pre-1931 word-family witnesses (`401`..`411`) and 5 post-1930 baselines (`412`..`416`), restoring diplomatic line-break hyphenation `"no-thing"` on p. 185 of John Galt's 1823 *The Entail* (`CERT-10600-405`).

## 2. Cryptographic Claim & Site Validation Summary

- `validate_claims.py`: **PASSED** (`10/10` active claims `CLM-10600-001`..`010`, `10/10` `REV-10600-*-01` `independently_agent_reviewed`, `0` stale reviews).
- `record_claim_review.py --verify-fingerprints`: **PASSED** (`0` material or evidence SHA-256 mismatches across `public/data/r2-scan-manifests/gumption.json`).
- `validate_submission.py` & `validate-site.mjs`: **PASSED** (`0` schema, cross-reference, rights-gate, or workspace-sanitization errors).
