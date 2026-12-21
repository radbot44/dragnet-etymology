import type { ClaimRecord, ClaimType, EvidenceLink } from './claims';
import type { CitationRecord } from './ledgers';
import { EVIDENCE_RELATIONSHIP_LABELS, COMPARISON_KIND_LABELS } from './claimLabels.ts';
import { esc, external, quotation, scan } from './archivalEvidence.ts';

export interface ClaimCopy {
  headline?: string;
  introduction?: string;
  reasoning?: string;
  uncertainty?: string;
  disputed_reading?: string;
  highlights?: { ref: string; caption?: string; label?: string }[];
}
export interface Witness {
  edge: EvidenceLink;
  source: CitationRecord;
  label?: string;
  caption?: string;
  excerpt?: number[];
}

export const sections: Record<ClaimType, [string,string]> = {
  antedating: ['Compare printings', 'Why this date counts'],
  attestation: ['Printed evidence', 'What the text establishes'],
  negative_evidence: ['Search evidence', 'What the search found'],
  semantic: ['Compare meanings', 'How the word was used'],
  historical_context: ['Historical sources', 'Why the context matters'],
  transmission: ['Compare uses', 'How the word may have traveled'],
  derivation: ['Compare sources', 'The proposed origin'],
  rebuttal: ['Check the evidence', 'Testing the explanation'],
  phonological: ['Recorded forms', 'How the sounds compare'],
  source_relationship: ['Compare sources', 'How the sources are related'],
};

export function witnesses(claim: ClaimRecord, citations: Map<string,CitationRecord>, copy?: ClaimCopy,
  clippings?: Map<string,number[]>) {
  const sources: Witness[] = [];
  for (const edge of claim.evidence) {
    const source = citations.get(edge.ref);
    if (source) sources.push({ edge, source, excerpt: clippings?.get(edge.ref) });
  }
  const advancing = claim.antedating_baseline?.advancing_citation_ref;
  const lead = sources.find(w => w.edge.ref === advancing);
  const selected: Witness[] = [];
  function add(item?: Witness) {
    if (item && !selected.some(w => w.source.id === item.source.id)) selected.push(item);
  }
  add(lead);
  if (copy?.highlights) {
    for (const {ref, caption, label} of copy.highlights) {
      const item = sources.find(w => w.source.id === ref);
      if (item) Object.assign(item, { caption, label });
      add(item);
    }
  } else {
    // Never promote context to direct evidence simply because it has a picture.
    const rank = (w: Witness) => {
      const role = w.edge.relationship;
      const preferred = claim.assessment === 'contradicted' ? 'contradicts' : 'supports';
      return (role === preferred ? 0 : role === 'contextualizes' ? 8 : 4) +
        (w.edge.directness === 'direct' ? 0 : 2) + (w.excerpt ? 0 : w.source.scan.hosted_path ? 0.5 : 1);
    };
    const ranked = [...sources].sort((a,b) => rank(a) - rank(b));
    if (!lead) add(ranked[0]);
    if (claim.type === 'transmission' && !lead && selected[0]?.edge.relationship === 'supports') {
      const supporting = sources.filter(w => w.edge.relationship === 'supports' && w.source.sort_date)
        .sort((a,b) => (a.source.sort_date || '').localeCompare(b.source.sort_date || ''));
      if (supporting.length) add(supporting[0]);
    }
    // If available, show a challenge alongside support.
    const challenge = ranked.find(w => ['contradicts','weakens','qualifies'].includes(w.edge.relationship)
      && w.edge.relationship !== selected[0]?.edge.relationship);
    if (selected.length < 2) add(challenge);
    for (const item of ranked) {
      if (selected.length >= 2) break;
      add(item);
    }
    if (!lead && claim.type === 'transmission') selected.sort((a,b) => (a.source.sort_date || '').localeCompare(b.source.sort_date || ''));
  }
  return { sources, selected: selected.slice(0,2) };
}

export function printed(date: string) {
  const d = new Date(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(d.valueOf()) && d.toISOString().startsWith(date)
    ? d.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' }) : date;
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

export function claimPresentation(c: ClaimRecord, primary?: CitationRecord, copy?: ClaimCopy) {
  const boundary = c.evidence_boundary;
  return {
    title: copy?.headline || headline(c, primary),
    intro: copy?.introduction || boundary.establishes,
    open: copy?.uncertainty || c.resolution_criteria[0] || boundary.remaining_uncertainty || boundary.does_not_establish,
  };
}

export function comparison(c: ClaimRecord, selected: Witness[], copy?: ClaimCopy) {
  const ab = c.antedating_baseline;
  const bounds = c.negative_evidence_bounds;
  const column = (label: string, value: string, detail: string) =>
    `<div><small>${esc(label)}</small><strong>${esc(value)}</strong>${detail}</div>`;
  if (bounds) {
    const count = bounds.qualifying_results_count;
    return `<div class="comparison">${column('Search period', bounds.search_period, '')}
      ${column('Qualifying results', count == null ? 'Count unavailable' : String(count), '<a href="#baseline-bounds">Search limits ↓</a>')}</div>`;
  }
  if (ab) {
    const scoped = ab.comparison_kind === 'earliest_in_search_scope';
    const witness = selected.find(w => w.source.id === ab.advancing_citation_ref);
    const label = scoped ? 'Earliest in this search' : 'Dated source';
    const left = column(label, printed(ab.attested_date), witness ?
      `<a href="/citations/${esc(witness.source.slug)}/">${esc(witness.source.attested_form)} →</a>` : '');
    if (scoped) return `<div class="scoped">${left}<a href="#baseline-bounds">Search scope ↓</a></div>`;
    return `<div class="comparison">${left}${column('Reference date', printed(ab.baseline_date),
      external(ab.source_url_or_ref, ab.authority))}</div>
      <div class="advance"><a href="#baseline-bounds">${esc(COMPARISON_KIND_LABELS[ab.comparison_kind])} ↓</a>
      ${c.assessment === 'supported' && c.type === 'antedating' ? `<b>${esc(ab.computed_advance_display)}</b>` : ''}</div>`;
  }
  if (c.assessment === 'contradicted') {
    if (!copy?.disputed_reading || !selected.length || !selected.every(w => w.edge.relationship === 'contradicts'
      && w.source.attested_form === selected[0].source.attested_form)) return '';
    return `<div class="comparison">${column('Disputed reading',copy.disputed_reading,'')}
      ${column('Printed form', selected[0].source.attested_form,'')}</div>`;
  }
  if (selected.length === 2 && ['transmission','semantic','phonological','derivation','source_relationship'].includes(c.type)) {
    return `<div class="comparison">${selected.map(({source, edge, label}) => column(printed(source.date_display), label || source.attested_form,
      `<a href="/citations/${esc(source.slug)}/">${EVIDENCE_RELATIONSHIP_LABELS[edge.relationship]} · ${esc(edge.directness)} →</a>`)).join('')}</div>`;
  }
  return '';
}

export function displayWitnesses(c: ClaimRecord, selected: Witness[], slip: boolean) {
  if (!selected.length) return '';
  const dates = new Set(selected.map(w => w.source.date_display));
  const panels = selected.map(({source,edge,caption,excerpt}, i) => {
    const archive = external(source.source_url, 'Original archive');
    const credit = `<div class="credit"><span><i>${esc(source.source_publication)}</i> · ${esc(source.page_and_column)}</span>
      <a href="/citations/${esc(source.slug)}/">${esc(source.id)} →</a></div>`;
    const art = source.scan.hosted_path
      ? scan(source, {crop: excerpt, slipPlate: slip, caption: `<span>${esc(printed(source.date_display))}</span> ${archive}` })
      : `<div class="transcription"><small>Transcription · ${esc(source.date_display)}</small>
        ${source.verbatim_quote ? `<blockquote>${quotation(source).html}</blockquote>` : '<p>No transcription recorded.</p>'}
        ${archive}</div>`;
    return `<section class="witness" id="witness-${i}" aria-label="${esc(source.id)}">
      ${art}${credit}<p class="caption">${esc(EVIDENCE_RELATIONSHIP_LABELS[edge.relationship])} · ${esc(edge.directness)} evidence${caption ? ' · ' + esc(caption) : ''}</p>
    </section>`;
  });
  const dateLabel = (date: string) => printed(date).replace(/^([A-Z][a-z]{2})[a-z]+ /, '$1 ');
  const buttons = selected.map(({source}, i) => `<button type="button" aria-controls="witness-${i}" aria-pressed="${!i}">${esc(dates.size === selected.length && source.date_display.length <= 16 ? dateLabel(source.date_display) : 'Source ' + (i + 1))}</button>`);
  return `<div class="witnesses"><div class="toolbar"><small>${selected.length > 1 ? sections[c.type][0] : 'Source evidence'}</small>
    ${selected.length > 1 ? `<div class="choices" data-witnesses role="group" aria-label="Featured sources" hidden>${buttons.join('')}</div>` : ''}</div>
    <div class="panels">${panels.join('')}</div></div>`;
}

export function evidenceList(c: ClaimRecord, sources: Witness[]) {
  const roles = [...new Set(sources.map(w => w.edge.relationship))];
  const filter = (key: string, label: string, n: number) => `<button type="button" data-role-filter="${esc(key)}" aria-pressed="${!key}">${label} ${n}</button>`;
  const buttons = roles.map(role => filter(role, EVIDENCE_RELATIONSHIP_LABELS[role], sources.filter(w => w.edge.relationship === role).length));
  const rows = sources.map(({source:s,edge:e}) => {
    const role = EVIDENCE_RELATIONSHIP_LABELS[e.relationship];
    const advance = c.assessment === 'supported' && c.type === 'antedating' && c.antedating_baseline?.advancing_citation_ref === s.id && c.antedating_baseline.comparison_kind !== 'earliest_in_search_scope';
    const path = s.scan.hosted_path;
    return `<details class="evidence-row" data-role="${esc(e.relationship)}">
      <summary><span>${esc(s.date_display)}</span><b>${esc(s.attested_form)}${advance ? '<em>Advancing witness</em>' : ''}</b>
      <span>${role} · ${esc(e.directness)}</span><i>${esc(s.source_publication)}</i></summary>
      <div><p>${esc(e.reason)}</p>${e.witness_note ? `<p>${esc(e.witness_note)}</p>` : ''}
      ${s.verbatim_quote ? `<blockquote>${quotation(s).html}</blockquote>` : '<p>No transcription recorded.</p>'}
      <p class="caption">${esc(s.page_and_column)} · ${esc(s.verification_level.replace(/_/g,' ').replace('agent verified','AI verified'))}${s.case_slug !== c.case_slug ? ' · ' + esc(s.headword) : ''}</p>
      <nav class="actions"><a href="/citations/${esc(s.slug)}/">${esc(s.id)} →</a>
      ${path ? `<a href="${esc(path)}" aria-haspopup="dialog" data-scan-viewer="${esc(path)}">Zoom scan</a>` : ''}
      ${external(s.source_url,'Original archive')}</nav></div></details>`;
  });
  return `<section id="supporting-evidence"><div class="toolbar"><h2>Evidence (${sources.length})</h2>
    ${roles.length > 1 ? `<div class="choices" role="group" aria-label="Filter evidence" data-filters hidden>${filter('','All',sources.length)}${buttons.join('')}</div>` : ''}</div>
    <p class="caption" id="qualifying-evidence">${sources.length ? 'Open a source to read the passage and see how it bears on the claim.' : 'This claim has no direct citation links.'}</p>
    ${rows.join('')}</section>`;
}
