# Pass 2 Blind Red-Team Audit Report — TGT-160: `devil to pay` (Case 12500)

- **Target ID:** `TGT-160` (`devil-to-pay`, Block `12400`)
- **Proposer Agent:** `gemini-proposer`
- **Red-Team Auditor:** `gemini-redteam` (distinct from proposer; blind inspection completed before unblinding Pass 1 dossier)
- **Outcome:** **0 net new OED antedatings survived** — 1703 baseline upheld (`CERT-12500-002`). Sole pre-1703 candidate (`CERT-12500-001`, Wing `[?1700]`) **KILLED under Trap A** (actually printed post-23 Sept. 1729).
- **Next Pipeline Status:** `STAGE_B_PACK_READY` (Draft PR via Drive Outbox)

## Surviving vs. Falsified Verdicts (9 Records)

| CERT ID | Date (Audited) | Pass 1 Type | Pass 2 Type | Pass 2 Status | Audit Summary |
|---|---|---|---|---|---|
| `CERT-12500-001` | 1729 (post-Sept. 23; Wing `[?1700]`) | `attestation` | `rejected_lead` | `agent_verified` | **Trap A KILL**: Undated colophon; `"Sir Thomos C--y"` of Kensington (intestate, £200k) = Sir Thomas Colby (d. 23 Sept. 1729). 29-year catalog misdate. |
| `CERT-12500-002` | 1703 | `attestation` | `attestation` | `agent_verified` | **Baseline upheld**: Title-page imprint verified `London, Printed in the Year, 1703.`. Vigrid offline (HTTP 502) deferred body pp. 124/138 crops. |
| `CERT-12500-003` | 1727 (`MDCCXXVII`) | `contextual_evidence` | `contextual_evidence` | `agent_verified` | Imprint verified in ink. Demonstrates pre-1729 pamphlet-title pattern. |
| `CERT-12500-004` | 1731 | `contextual_evidence` | `contextual_evidence` | `agent_verified` | Frontispiece plate only (`n0`); title page (`n1`) OCR-confirmed, plate swap noted. |
| `CERT-12500-005` | 1867 | `hypothesis` | `rejected_lead` | `agent_verified` | **Trap D KILL**: Running header p. 245 verified. Standalone `DEVIL` gives only gunpowder priming; hull-seam claim is an unattested folk etymology. |
| `CERT-12500-006` | 1939 (MS c. 1427) | `hypothesis` | `contextual_evidence` | `agent_verified` | Post-1930 CDL external link only (`hosted_path: null`). ME *payen* ("satisfy/please") ambiguity prevents antedating claim. |
| `CERT-12500-007` | 1844-04-03 | `contextual_evidence` | `contextual_evidence` | `agent_verified` | **Trap B diplomatic quote correction**: The printed connector is “he would say,” not the wording recorded in the earlier audit. Masthead date verified. |
| `CERT-12500-008` | 1826-07-13 | `attestation` | `contextual_evidence` | `discovered` | BigQuery `american_stories` OCR confirmed; physical LoC scan deferred (HTTP 403/503, Vigrid 502). |
| `CERT-12500-009` | 1834-10-10 | `rejected_lead` | `rejected_lead` | `discovered` | BigQuery OCR confirmed `"TIE DEVIL TO pAY."` printer's-devil folk etymology; LoC scan deferred. |

## Verification Gate Summary

- Zero outbound VM POST/PUT/PATCH calls; zero mutating MCP calls; zero `memory_save` calls.
- Pre-1931 rights gate enforced: 6 public-domain WebP plates in isolated shard `public/data/r2-scan-manifests/devil-to-pay.json`; shared `r2-scan-manifest.json` kept `{}`.
- Post-1930 `CERT-12500-006` set to `scan.hosted_path: null`.

## Editorial correction

Colby’s death on 23 September 1729 is a lower bound for the undated broadside, not its exact date. The 1703 plate verifies the imprint, not the quoted body text. The 1867 phrase entry documents a seam interpretation, not its origin; the headword omission cannot disprove independent seam usage. See the revised Case File for Lemon (1783).

### Follow-up on the proof plates

The 1844 reprint introduces its paraphrase with “he would say,” not “In plain English,” as previously reported. The 1703 body-page plates, 1731 title leaf and 1834 Arkansas Advocate plate resolve those scan gaps. The 1826 Wilmingtonian remains an OCR lead.
