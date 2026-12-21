import { SITE_GITHUB_URL } from '../consts.ts';
import type { ClaimRecord, HydratedClaimRecord } from './claims';
import type { CitationRecord } from './ledgers';
import { CLAIM_ASSESSMENT_LABELS, CLAIM_TYPE_METADATA, EVIDENCE_RELATIONSHIP_LABELS, COMPARISON_KIND_LABELS } from './claimLabels.ts';
import { esc, external } from './archivalEvidence.ts';
import { printed, comparison, displayWitnesses, evidenceList, sections, witnesses, type ClaimCopy } from './claimEvidence.ts';
import { reuseClaim, type ClaimPublication } from './claimReuse.ts';

interface Options {
  publication: ClaimPublication;
  citations: Map<string, CitationRecord>;
  claims: Map<string, ClaimRecord>;
  incoming: ClaimRecord[];
  story?: boolean;
  slip?: boolean;
  copy?: ClaimCopy;
  clippings?: Map<string, number[]>;
}

const reviewLabel = {
  unreviewed: 'Unreviewed', agent_reviewed: 'AI review',
  independently_agent_reviewed: 'Independent AI review', human_reviewed: 'Human review',
};

function link(c: ClaimRecord) {
  return `<a href="/claims/${esc(c.slug)}/">${esc(c.id)} →</a>`;
}
const paras = (lines: string[]) => [...new Set(lines.filter(Boolean))].map(t => `<p>${esc(t)}</p>`).join('');
const fold = (id: string, label: string, html: string) =>
  `<details class="fold" id="${id}"><summary>${label}</summary><div>${html}</div></details>`;

function bounds(c: ClaimRecord) {
  const ab = c.antedating_baseline;
  const ne = c.negative_evidence_bounds;
  return (ab ? `<h3>${esc(COMPARISON_KIND_LABELS[ab.comparison_kind])}</h3>
    <p>${external(ab.source_url_or_ref,ab.authority)} · ${esc(ab.entry_and_sense)} · ${esc(ab.edition_or_revision)}</p>
    <p>${esc(ab.attested_date)} (${esc(ab.attested_date_precision)}) · ${esc(ab.baseline_date)} (${esc(ab.baseline_date_precision)})</p>
    <p>${ab.comparison_kind === 'earliest_in_search_scope' ? 'Limited to the search described in this record.' : esc(ab.computed_advance_display)}
    <a href="/citations/${esc(ab.advancing_citation_ref.toLowerCase())}/">${esc(ab.advancing_citation_ref)}</a></p>
    <p>${ab.inspection_mode === 'directly_inspected' ? 'Reference inspected directly' : 'Reference inherited from prior research'} · ${esc(ab.checked_date)}</p>` : '')
    + (ne ? `<h3>Search coverage</h3><p>${esc(ne.corpus_identity)} · ${esc(ne.search_period)} · Searched ${esc(ne.search_date)}</p>
    <p>Terms · ${ne.query_terms.map(esc).join(', ')}</p>
    ${paras([ne.search_method, ne.corpus_coverage || '', ...ne.known_limitations])}
    <p>Qualifying results · ${esc(ne.qualifying_results_count ?? 'Count unavailable')}</p>` : '');
}

function history(c: ClaimRecord | HydratedClaimRecord, url: string) {
  const issue = SITE_GITHUB_URL + '/issues/new?' + new URLSearchParams({
    title: '[Claim Review] ' + c.id + ' (' + c.headword + ')',
    body: [url, 'Content fingerprint ' + c.content_fingerprint,
      'Reviewer name and ORCID', 'Primary sources inspected', 'Findings and recommended changes'].join('\n\n'),
  });
  const reviews = c.reviews.map(r => `<section><h3>${esc(r.review_id)} · ${esc(r.recommendation.replace(/_/g,' '))}</h3>
    <p>${[r.review_date, r.reviewer_id, r.reviewer_kind.replace(/_/g,' '), r.model_version, 'Revision ' + r.claim_revision].filter(Boolean).map(esc).join(' · ')}</p>
    ${'is_stale' in r && r.is_stale ? `<strong>Stale review</strong>${paras(r.stale_reasons)}` :
      r.claim_revision !== c.revision || r.material_fingerprint_at_review !== c.content_fingerprint ? '<strong>Historical review · superseded</strong>' : ''}
    ${paras([r.findings,...r.objections])}
    <p>Scope · ${r.review_scopes.map(s => esc(s.replace(/_/g,' '))).join(', ')}</p>
    <p>Inspected · ${r.inspected_evidence_refs.map(id => `<a href="/${id.startsWith('CLM-') ? 'claims' : 'citations'}/${esc(id.toLowerCase())}/">${esc(id)}</a>`).join(', ')}</p>
    <p>Reviewed fingerprint · <code>${esc(r.material_fingerprint_at_review)}</code></p></section>`).join('');
  return `<p>${reviewLabel[c.review_status]} · Revision ${c.revision}</p>
    ${'is_cross_family_verified' in c && c.is_cross_family_verified ? `<p>Upheld across model families · ${c.upholding_model_families.map(esc).join(', ')}</p>` : ''}
    <p>Content fingerprint (SHA-256) · <code>${esc(c.content_fingerprint)}</code></p>
    ${external(issue, 'Submit a review or counterevidence')}
    ${reviews || '<p>No reviews recorded.</p>'}
    ${c.external_recognition.map(r => `<h3>External recognition</h3><p>${esc(r.recognizer)} · ${external(r.url_or_ref,r.publication)} · ${esc(r.date)}</p><p>${esc(r.exact_scope)}</p>`).join('')}
    <h3>Revision history</h3>${c.revision_history.map(r => `<p>Revision ${r.revision} · ${esc(r.date)} · ${esc(r.author)}<br>${esc(r.summary)}<br><code>${esc(r.content_fingerprint)}</code></p>`).join('')}`;
}

function connections(c: ClaimRecord, opts: Options) {
  const cards: string[] = [];
  function add(other: ClaimRecord, incoming: boolean) {
    const edges = (incoming ? other : c).evidence.filter(e => e.ref === (incoming ? c : other).id);
    for (const edge of edges) {
      const label = EVIDENCE_RELATIONSHIP_LABELS[edge.relationship];
      const direction = incoming ? (edge.relationship === 'depends_on' ? 'Builds on this claim' : 'This claim ' + label.toLowerCase()) : label;
      cards.push(`<section class="related"><small>${direction} · ${esc(edge.directness)}</small>
        <h3><a href="/claims/${esc(other.slug)}/">${esc(other.short_label)} →</a></h3>
        <p class="caption">${esc(other.id)} · ${CLAIM_ASSESSMENT_LABELS[other.assessment]} · ${reviewLabel[other.review_status]}${other.lifecycle_status !== 'active' ? ' · ' + esc(other.lifecycle_status) : ''}</p>
        ${fold('edge-' + cards.length, 'Reason for the link', paras([edge.reason, edge.witness_note || '', other.statement]))}</section>`);
    }
  }
  for (const ref of new Set(c.evidence.map(e => e.ref).filter(ref => ref.startsWith('CLM-')))) {
    const premise = opts.claims.get(ref);
    if (premise) add(premise,false);
    else cards.push(`<a href="/claims/${esc(ref.toLowerCase())}/">${esc(ref)}</a>`);
  }
  for (const other of new Set(opts.incoming)) add(other,true);
  return cards.length ? `<section id="related-claims"><h2>Connected claims</h2>${cards.join('')}</section>` : '';
}

// Long catalog labels stay in the scholarly record. These fallback questions
// describe the type of inquiry without inferring an answer from its verdict.
function headline(c: ClaimRecord, primary?: CitationRecord) {
  if (c.short_label.length <= 78 && !/\b(?:CLM|CERT)-\d/.test(c.short_label)) return c.short_label;
  const word = '\u201c' + c.headword + '\u201d';
  const ab = c.antedating_baseline;
  if (c.assessment === 'supported' && ab && ab.advancing_citation_ref === primary?.id
    && primary.record_type === 'attestation' && primary.attested_form.length < 46 && ab.comparison_kind !== 'earliest_in_search_scope') {
    return `\u201c${primary.attested_form}\u201d in print by ${printed(ab.attested_date)}`;
  }
  switch (c.type) {
    case 'antedating': return `How early is ${word} documented?`;
    case 'attestation': return `Where does ${word} appear in print?`;
    case 'transmission': return `How might ${word} have spread?`;
    case 'semantic': return `What did ${word} mean here?`;
    case 'phonological': return `What can the sound of ${word} tell us?`;
    case 'derivation': return `Where might ${word} have come from?`;
    case 'negative_evidence': return `What did the search for ${word} find?`;
    case 'source_relationship': return `How are these sources for ${word} connected?`;
    case 'historical_context': return `What was happening when people used ${word}?`;
    case 'rebuttal': return `Does this explanation of ${word} hold up?`;
  }
}

export function renderClaim(c: ClaimRecord | HydratedClaimRecord, opts: Options) {
  const { publication: p, slip } = opts;
  const copy = c.lifecycle_status === 'active' ? opts.copy : undefined;
  const {sources, selected} = witnesses(c, opts.citations, copy, opts.clippings);
  const primary = selected[0]?.source;
  const boundary = c.evidence_boundary;
  const type = CLAIM_TYPE_METADATA[c.type];
  const status = c.assessment === 'contradicted'
    ? copy?.disputed_reading ? 'Contradicted · ' + copy.disputed_reading : 'Disputed reading or proposal'
    : CLAIM_ASSESSMENT_LABELS[c.assessment];
  const title = copy?.headline || headline(c,primary);
  const prose = (text: string) => esc(text).replace(/\b(CLM|CERT)-\d+-\d+[a-z]?\b/gi, ref => {
    const target = opts.citations.get(ref) || opts.claims.get(ref);
    if (!target || target.id === c.id) return ref;
    return `<a href="/${ref.startsWith('CLM') ? 'claims' : 'citations'}/${esc(target.slug)}/">${ref}</a>`;
  });
  const intro = copy?.introduction || boundary.establishes;
  const why = copy?.reasoning || (boundary.establishes !== intro ? boundary.establishes : c.rationale);
  const explanation = why !== intro ? why : c.evidence.find(e => e.reason !== intro)?.reason || c.statement;
  const unresolved = c.resolution_criteria.length > 0;
  const open = copy?.uncertainty || (unresolved ? c.resolution_criteria[0] : boundary.remaining_uncertainty || boundary.does_not_establish);
  const back = slip ? p.parentUrl : '/claims/?case=' + encodeURIComponent(c.case_slug);
  const revisions = [...c.supersedes, c.superseded_by].flatMap(id => id && opts.claims.has(id) ? [link(opts.claims.get(id)!)] : []);
  const claimStatus = [
    c.lifecycle_status !== 'active' && 'Archived claim · ' + c.lifecycle_status,
    'has_stale_reviews' in c && c.has_stale_reviews && 'This record includes a superseded review',
    'fingerprint_matches_stored' in c && !c.fingerprint_matches_stored && 'Content fingerprint mismatch',
  ].filter(Boolean).map(esc).join(' · ');
  const research = fold('rationale','Full statement and reasoning', `<small>${esc(c.id)} · ${type.category} · ${type.label} · ${CLAIM_ASSESSMENT_LABELS[c.assessment]}</small>
    <p>${[p.caseNumber,p.targetId,c.case_section,c.target_lexeme,c.is_principal && 'Principal claim'].filter(Boolean).map(esc).join(' · ')}</p>
    <h3>${esc(c.short_label)}</h3><p>${esc(c.statement)}</p><h3>Rationale</h3><p>${esc(c.rationale)}</p>
    <a href="${esc(p.claimLedgerPath)}">Raw ${slip ? 'slip pack' : 'claim ledger'} JSON</a>`)
    + fold('boundary','Evidence limits and open questions', `<h3>What the evidence establishes</h3>${paras([boundary.establishes])}
      <h3>What remains unproven</h3>${paras([boundary.does_not_establish,boundary.remaining_uncertainty])}
      <div id="limitations">${paras(c.limitations)}${unresolved ? '<h3>What would settle it?</h3>' + paras(c.resolution_criteria) : ''}</div>`)
    + (c.antedating_baseline || c.negative_evidence_bounds ? fold('baseline-bounds','Reference dates and search scope',bounds(c)) : '')
    + fold('review-history','Reviews, revisions and fingerprints',history(c,p.canonicalUrl))
    + fold('reuse-claim','Cite or reuse this claim',reuseClaim(c,p,primary));
  const bodyHtml = `<article class="claim-record" data-reference-scope="claim" data-url="${esc(p.canonicalUrl)}">
    <nav class="crumb"><a href="${esc(back)}">← ${slip ? 'Slip' : 'Claims'} for <em>${esc(c.headword)}</em></a><span>${esc(c.id)}</span>
      <button type="button" data-copy-link hidden>Copy link</button><span role="status" class="copy-status"></span></nav>
    ${claimStatus ? `<p class="notice">${claimStatus} <a href="#review-history">Check history ↓</a></p>` : ''}
    ${revisions.length ? `<p>Related revisions · ${revisions.join(' · ')}</p>` : ''}
    <div class="opening"><header><div class="eyeline"><small>${type.shortLabel}</small>
      <span class="state" data-assessment="${esc(c.assessment)}">${esc(status)}</span></div>
      <h1 class="${title.length > 80 ? 'long' : ''}">${esc(title)}</h1>
      ${intro !== title ? `<p class="intro">${prose(intro)}</p>` : ''}
      ${comparison(c,selected,copy)}
      <nav class="actions"><a href="#supporting-evidence">Evidence (${sources.length}) ↓</a>
      <a href="#review-history">${reviewLabel[c.review_status]} ↓</a><a href="#reuse-claim">Cite ↓</a></nav>
    </header>${displayWitnesses(c,selected,Boolean(slip))}</div>
    <div class="reason"><section><h2>${sections[c.type][1]}</h2>
      <p>${prose(explanation)}</p></section>
      <section><h2>${unresolved ? 'What would settle it?' : 'Where the evidence stops'}</h2><p>${prose(open)}</p></section></div>
    <div class="spread">${evidenceList(c,sources)}<aside>${connections(c,opts)}
      <nav><h2>Research record</h2><a href="#rationale">Full statement ↓</a><a href="#boundary">Evidence limits ↓</a>
      <a href="#review-history">Review history ↓</a><a href="#reuse-claim">Cite or reuse ↓</a></nav></aside></div>
    <section class="research">${research}</section>
    <nav class="more">${slip ? `<a href="${esc(p.parentUrl)}">Return to the slip →</a><a href="/slips/">All slips →</a>` :
      `${opts.story ? `<a href="${esc(p.parentUrl)}">Read the <em>${esc(c.headword)}</em> story →</a>` : ''}
       <a href="${esc(p.parentUrl)}?view=monograph">Full monograph →</a>
       <a href="/citations/?headword=${encodeURIComponent(c.headword)}">Citations →</a><a href="${esc(back)}">All claims for ${esc(c.headword)} →</a>`}</nav>
  </article>`;
  return { bodyHtml, title, description: intro, image: selected.find(w => w.source.scan.hosted_path)?.source.scan.hosted_path };
}
