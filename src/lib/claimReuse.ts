import { SITE_ACRONYM, SITE_EXPANDED } from '../consts.ts';
import {
  CLAIM_ASSESSMENT_LABELS,
  CLAIM_TYPE_LABELS,
  isDocumentaryClaimType,
} from './claimLabels.ts';
import type { ClaimRecord } from './claims';
import { esc } from './archivalEvidence.ts';
import type { CitationRecord } from './ledgers';

export interface ClaimPublication {
  caseNumber: string;
  targetId: string;
  caseTitle: string;
  author: string;
  authorCitation: string;
  coAuthors?: { name: string; citationName: string; orcid?: string }[];
  pubYear: number;
  pubMonth?: number;
  canonicalUrl: string;
  claimLedgerPath: string;
  parentUrl: string;
}

export function reuseClaim(claim: ClaimRecord, publication: ClaimPublication, primaryWitness?: CitationRecord) {
  const {
    caseNumber,
    targetId,
    caseTitle,
    author,
    authorCitation,
    coAuthors = [],
    pubYear,
    pubMonth = 11,
    canonicalUrl,
    claimLedgerPath,
    parentUrl,
  } = publication;

  const isDocumentary = isDocumentaryClaimType(claim.type);
  const kindLabel = isDocumentary ? 'Documentary finding' : 'Interpretive hypothesis';
  const assessmentLabel = CLAIM_ASSESSMENT_LABELS[claim.assessment];

  const reviewDisclosureText: Record<string, string> = {
    unreviewed: 'unreviewed extraction record (not yet human-reviewed)',
    agent_reviewed: 'AI-agent reviewed only (not yet human-reviewed)',
    independently_agent_reviewed: 'independently AI-audited (not yet human-reviewed)',
    human_reviewed: 'human-reviewed',
  };

  const allAuthorsDisplay = coAuthors.length > 0
    ? `${author} and ${coAuthors.map((c) => c.name).join(', ')}`
    : author;
  const allAuthorsBib = [authorCitation, ...coAuthors.map((c) => c.citationName)].join(' and ');
  const leadSurname = (authorCitation.split(',')[0] || 'author')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const bibKey = `${leadSurname}_${pubYear}_${claim.slug.replace(/[^a-z0-9]/gi, '_')}`;

  const plainScholarlyCitation = `${allAuthorsDisplay} (${pubYear}). "${claim.id}: ${claim.short_label}." In ${caseTitle} (${caseNumber}, ${targetId}). ${SITE_ACRONYM} (${SITE_EXPANDED}). [${kindLabel}; ${CLAIM_TYPE_LABELS[claim.type]}; assessment: ${assessmentLabel.toLowerCase()}; review status: ${reviewDisclosureText[claim.review_status]}]. ${canonicalUrl}`;

  const bibtex = `@misc{${bibKey},
    author       = {${allAuthorsBib}},
    title        = {{${claim.id}: ${claim.short_label} (${claim.headword})}},
    howpublished = {${SITE_ACRONYM} --- ${SITE_EXPANDED}, ${caseNumber} (${targetId})},
    year         = {${pubYear}},
    month        = {${pubMonth}},
    note         = {${kindLabel} (${CLAIM_TYPE_LABELS[claim.type]}); assessment: ${assessmentLabel}; review status: ${reviewDisclosureText[claim.review_status]}},
    url          = {${canonicalUrl}}
  }`;

  const bibDataHref = `data:application/x-bibtex;charset=utf-8,${encodeURIComponent(bibtex + '\n')}`;

  const wikipediaGuidance = isDocumentary && primaryWitness
    ? 'Cite the historical primary publication directly under WP:PRIMARY for straightforward descriptive/chronological statements only; do not cite unrefereed DRAgNEt working-paper synthesis as peer-reviewed secondary consensus.'
    : 'Caution (WP:NOR / WP:RS): Interpretive etymological hypotheses and unrefereed working-paper claims must not be stated in Wikipedia’s voice unless independently published in a peer-reviewed journal or historical dictionary.';

  const wikipediaRef = primaryWitness
    ? `<ref name="${claim.slug}">{{cite news |title=${primaryWitness.attested_form} |work=${primaryWitness.source_publication.split('(')[0].trim()} |date=${primaryWitness.date_display} |page=${primaryWitness.page_and_column || 'n.p.'} |url=${primaryWitness.source_url} |quote=${primaryWitness.verbatim_quote.slice(0, 180).replace(/\|/g, '&#124;')}}}</ref>`
    : `<!-- ${claim.id} (${kindLabel}, ${assessmentLabel}, ${reviewDisclosureText[claim.review_status]}): Verify target venue WP:RS / WP:NOR rules before citing ${canonicalUrl} -->`;

  const certRefs = claim.evidence.map(e => e.ref).filter(id => id.startsWith('CERT-')).join(', ') || 'None (corpus-bound or premise-linked)';
  const adsLDispatch = [
    `Subject: [${claim.headword}] ${claim.id} — ${claim.short_label}`,
    '',
    `Proposition (${claim.id}, ${kindLabel} — ${CLAIM_TYPE_LABELS[claim.type]}):`,
    claim.statement,
    '',
    `Evidentiary status: ${assessmentLabel} | Review status: ${reviewDisclosureText[claim.review_status]}`,
    `Primary ledger witnesses: ${certRefs}`,
    `Boundary (does not establish): ${claim.evidence_boundary.does_not_establish}`,
    `Claim record & scans: ${canonicalUrl}`,
  ].join('\n');

  const formats = [
    ['scholarly', 'Scholarly citation', plainScholarlyCitation, ''],
    ['bib', 'BibTeX', bibtex, ''],
    ['wiki', 'Wikipedia', wikipediaRef, wikipediaGuidance],
    ['adsl', 'ADS-L', adsLDispatch, ''],
  ];
  return `<section class="reuse-drawer" aria-labelledby="reuse-claim-heading">
    <h2 id="reuse-claim-heading">Cite or reuse ${esc(claim.id)}</h2>
    <nav class="actions"><a href="${esc(bibDataHref)}" download="${esc(claim.slug)}.bib">Download .bib</a>
      <a href="${esc(claimLedgerPath)}">Raw JSON</a><a href="${esc(parentUrl)}">Parent record</a></nav>
    <div class="reuse-tabs" role="tablist" aria-label="Citation formats" hidden>
      ${formats.map(([key, name], i) => `<button type="button" class="reuse-tab" role="tab" aria-selected="${!i}"
        id="tab-clm-${key}" aria-controls="panel-clm-${key}" tabindex="${i ? -1 : 0}">${name}</button>`).join('')}
    </div>
    ${formats.map(([key, name, text, guidance]) => `<div class="reuse-panel active" role="tabpanel" tabindex="0"
        id="panel-clm-${key}" aria-labelledby="tab-clm-${key}">
        ${guidance ? `<p>${esc(guidance)}</p>` : ''}
        <pre class="code-box" id="code-clm-${key}">${esc(text)}</pre>
        <button type="button" class="copy-btn" data-copy-from="code-clm-${key}" hidden>Copy ${name}</button>
      </div>`).join('')}
    <span role="status" data-copy-status></span>
  </section>`;
}
