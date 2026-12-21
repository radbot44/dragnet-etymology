import type { CitationRecord } from './ledgers';
import type { ClaimBacklink, ClaimRecord, EvidenceLink } from './claims';
import { SITE_GITHUB_URL } from '../consts.ts';
import { esc, external, quotation, scan } from './archivalEvidence.ts';

type Link = ClaimBacklink | { claim: ClaimRecord; edge: EvidenceLink; isAdvancingBaselineWitness: boolean };
export interface CitationCopy {
  short_gloss?: string;
  linguistic_note?: string;
  show_note: boolean;
}

export function citationDescription(c: CitationRecord, editorial?: CitationCopy) {
  return [editorial?.short_gloss ?? c.short_gloss, c.source_publication, c.date_display].filter(Boolean).join(' — ');
}

interface Options {
  url: string;
  links: Link[];
  slip?: { slug: string; pack: string; id: string };
  story?: boolean;
  excerpt?: number[];
  credit?: string;
  lineage?: { parent?: CitationRecord | null; children: CitationRecord[]; peers: CitationRecord[] };
  editorial?: CitationCopy;
}

const types = {
  attestation: 'Attestation', contextual_evidence: 'Contextual evidence',
  hypothesis: 'Hypothesis', rejected_lead: 'Rejected lead',
};
const headings = {
  attestation: 'What the page shows', contextual_evidence: 'Why this context matters',
  hypothesis: 'The proposed explanation', rejected_lead: 'Why this lead was rejected',
};
function action(key: string, text: string) {
  return `<button type="button" data-copy="${key}" hidden><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v13h2"/></svg>${text}</button>`;
}

function fold(title: string, body: string) {
  return `<details class="fold"><summary>${esc(title)}</summary><div>${body}</div></details>`;
}

function relationships(c: CitationRecord, data: Options['lineage']) {
  const ref = (item: CitationRecord) => `<a href="/citations/${esc(item.slug)}/">${esc(item.id)}</a> (${esc(item.date_display)})`;
  return [
    data?.parent ? 'Reprints ' + ref(data.parent) : esc(c.reprint_of),
    data?.children.length ? 'Reprinted in ' + data.children.map(ref).join(', ') : '',
    c.stemma_cluster_id ? 'Source group ' + esc(c.stemma_cluster_id) : '',
    data?.peers.length ? 'Related records ' + data.peers.map(ref).join(', ') : '',
  ].filter(Boolean).join('<br>');
}

function claimCards(links: Link[]) {
  return links.map(({ claim, edge, isAdvancingBaselineWitness }) => {
    const href = '/claims/' + esc(claim.slug) + '/';
    const status = [claim.type, claim.assessment].map(s => esc(s).replace(/_/g,' '));
    status.push({
      unreviewed: 'Unreviewed', agent_reviewed: 'AI-reviewed',
      independently_agent_reviewed: 'Independent AI audit', human_reviewed: 'Human-reviewed',
    }[claim.review_status]);
    if ('has_stale_reviews' in claim && claim.has_stale_reviews) status.push('Review stale');
    if ('is_cross_family_verified' in claim && claim.is_cross_family_verified) status.push('Reviewed across ' + claim.upholding_model_families.length + ' model families');
    if (claim.external_recognition?.length) status.push('Externally recognized');
    return `<section class="claim">
      <div><span class="eyebrow">${esc(edge.relationship)} · ${esc(edge.directness)} evidence</span><a href="${href}">${esc(claim.id)} →</a></div>
      <h3><a href="${href}">${esc(claim.short_label || claim.statement)}</a></h3>
      ${isAdvancingBaselineWitness ? '<strong>Advancing witness</strong>' : ''}
      <p>${esc(edge.reason)}</p>
      <small>${status.join(' · ')}</small>
      ${fold('Claim and evidence notes', `<p>${esc(claim.statement)}</p>${edge.witness_note ? `<p>${esc(edge.witness_note)}</p>` : ''}`)}
    </section>`;
  }).join('');
}

// Static case ledgers and Worker-served slip packs share this document. Only
// the caller resolves the case graph, editorial copy and links to parent pages.
export function renderCitation(c: CitationRecord, opts: Options) {
  const { url, slip, links, excerpt, credit, editorial } = opts;
  const word = esc(c.headword);
  const caseUrl = '/cases/' + esc(c.case_slug) + '/';
  const slipUrl = slip ? '/slips/' + esc(slip.slug) + '/' : '';
  const ledgerUrl = slip ? '/slips/packs/' + esc(slip.pack) + '.json' : '/ledgers/' + esc(c.case_slug) + '.json';
  const trail = slip ? `<a href="${slipUrl}">← ${word} · ${esc(slip.id)}</a>` :
    `<a href="/citations/?headword=${encodeURIComponent(c.headword)}">← More citations for <em>${word}</em></a>`;
  const gloss = editorial?.short_gloss ?? c.short_gloss;
  const note = editorial?.show_note ? editorial.linguistic_note ?? c.linguistic_note : '';
  // Expand only complete ISO dates. Preserve uncertainty and editorial qualifiers verbatim.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(c.date_display) && Number.isFinite(Date.parse(c.date_display))
    && new Date(c.date_display).toISOString().startsWith(c.date_display)
    ? new Date(c.date_display).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' }) : c.date_display;
  const verified = { agent_verified: 'AI-verified', discovered: 'Discovered', externally_recognized: 'Externally recognized', human_verified: 'Human-verified' }[c.verification_level];
  const review = c.human_verified_by ? `${esc(c.human_verified_by)} · ${esc(c.human_verified_date)}` : 'Awaiting human review';
  const title = `[Human Verification] ${c.id} (${c.attested_form}, ${c.date_display})`;
  const body = `I independently inspected the primary source for ${c.id} (${c.source_url}).\n\n- [ ] Printed date matches ${c.date_display}\n- [ ] Transcription matches the printed page\n- Reviewer name and ORCID: `;
  const verifyUrl = SITE_GITHUB_URL + '/issues/new?' + new URLSearchParams({ title, body });
  const archive = external(c.source_url, 'Original archive');
  const printed = c.masthead_date_verified ? 'Printed date inspected' : 'Printed date check pending';
  const mismatch = c.catalog_year && c.masthead_year && String(c.catalog_year) !== String(c.masthead_year);
  const comparison = mismatch && c.masthead_date_verified
    ? `<div class="compare"><div><span>Catalog year</span>${esc(c.catalog_year)}</div><div aria-hidden="true">→</div><div><span>Printed year</span><b>${esc(c.masthead_year)}</b></div></div>` : '';
  const caption = `<span>${printed}</span> ${archive}`;
  const media = c.scan.hosted_path
    ? scan(c, { crop: excerpt, slipPlate: Boolean(slip), caption })
    : `<div class="external"><div class="eyebrow">${comparison ? 'Dating the source' : 'At the archive'}</div>
        ${comparison}<p>${esc(c.scan.rights_note || 'The scan is available through the source archive.')}</p>
        ${external(c.source_url, 'Open original source')}<small>${esc(c.source_archive)}</small></div>`;
  const citation = [c.source_publication, c.page_and_column, c.date_display].filter(Boolean).join(', ') + '. DRAgNEt, ' + c.id + '. ' + url;
  const rows = [
    ['Headword', `<a href="${slipUrl || caseUrl}">${word}</a>`],
    ['Record type', [types[c.record_type], c.record_subtype?.replace(/_/g,' ')].filter(Boolean).map(esc).join(' · ')],
    ['Publication', esc(c.source_publication)], ['Location', esc(c.page_and_column)],
    ['Archive', external(c.source_url, c.source_archive || 'Open original')],
    ['Date', [esc(c.date_display), printed, c.catalog_year && 'Catalog year ' + esc(c.catalog_year), c.masthead_year && 'Printed year ' + esc(c.masthead_year)].filter(Boolean).join(' · ')],
    ['Verification', [verified, esc(c.verified_by_agent), review, !c.human_verified_by && external(verifyUrl,'Submit human verification')].filter(Boolean).join(' · ')],
    ['Recognition', esc(c.external_recognition)], ['Reprints and related sources', relationships(c, opts.lineage)],
    ['Rights', esc(c.scan.rights_note)], ['Data', `<a href="${ledgerUrl}">Raw ${slip ? 'pack' : 'ledger'} JSON</a>`],
  ];
  const details = '<dl>' + rows.filter(([,v]) => v).map(([k,v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') + '</dl>';
  const notes = [c.short_gloss !== gloss && c.short_gloss, c.linguistic_note !== note && c.linguistic_note, c.analysis_notes]
    .filter(Boolean).map(text => `<p>${esc(text)}</p>`).join('');
  const claims = `<a href="/claims/?case=${encodeURIComponent(c.case_slug)}">All claims for ${word} →</a>`;
  return `<article class="citation-record" data-url="${esc(url)}" data-reference-scope="citation">
    <nav class="crumb">${trail}${action('link','Copy link')}</nav>
    <header><div class="eyebrow">${types[c.record_type]} · ${esc(c.id)}</div>
      <h1><strong class="${c.attested_form.length > 48 ? 'long' : ''}">“<em>${esc(c.attested_form)}</em>”</strong> <span>${esc(date)}</span></h1>
      ${gloss ? `<p class="deck">${esc(gloss)}</p>` : ''}
    </header>
    <div class="spread">
      <div id="scan">${media}</div>
      <section class="transcript" id="transcription">
        <div class="toolbar"><h2>Transcription</h2>${c.verbatim_quote ? action('quote','Copy text') : ''}</div>
        ${c.verbatim_quote ? `<blockquote>${quotation(c).html}</blockquote>` : '<p>No transcription recorded.</p>'}
        <p class="source"><i>${esc(credit || c.source_publication)}</i>${c.page_and_column ? ' · ' + esc(c.page_and_column) : ''}</p>
        <div class="check"><a href="#record-details">${verified} · ${review}</a></div>
        ${c.scan.hosted_path ? comparison : ''}
      </section>
    </div>
    <section class="below">
      ${note ? `<div class="meaning"><h2>${headings[c.record_type]}</h2><p>${esc(note)}</p></div>` : ''}
      <div class="reference" id="record-details">
        ${fold('Source and verification',details)}
        ${notes ? fold('Archival notes',notes) : ''}
        ${fold('Cite this record', `<p class="citation-copy">${esc(citation)}</p>${action('cite','Copy citation')}`)}
      </div>
    </section>
    <section id="claims-using-evidence" class="claims">
      <div class="toolbar"><h2>How this evidence is used (${links.length})</h2>
        ${links.length ? `<a href="/claims/?ref=${encodeURIComponent(c.id)}">Claim index →</a>` : ''}
      </div>
      ${links.length ? `<div class="claims-list">${claimCards(links)}</div>` : '<p>No active claim cites this record directly.</p>'}
    </section>
    <nav class="more">${slip ? `<a href="${slipUrl}">Return to the ${word} slip →</a><a href="/slips/">All slips →</a>` :
      `${opts.story ? `<a href="${caseUrl}">Read the <em>${word}</em> story →</a>` : ''}
      <a href="${caseUrl}?view=monograph">Full monograph →</a>${claims}`}</nav>
    <span role="status" class="copy-status"></span>
  </article>`;
}
