import type { SlipEntry } from './slips';
import type { CitationRecord } from './ledgers';
import type { ClaimRecord } from './claims';
import { formats, type Witness, type SlipSource, witnesses } from './slipEvidence.ts';
import { comparisonLabel } from './slipExplorer.ts';
import { esc, external, quotation, scan } from './archivalEvidence.ts';
export { esc } from './archivalEvidence.ts';

function chronology({ citation, comparisons }: Witness) {
  const year = citation.publication_year ?? citation.date_display;
  if (citation.record_type !== 'attestation') return `<p class="w-context">Contextual evidence · ${esc(year)}</p>`;
  if (!comparisons.length) return `<p class="w-context">Documented in ${esc(year)} <span>No earlier date established</span></p>`;
  return comparisons.map(item => {
    const { source, span } = comparisonLabel(item);
    return `<div class="w-line">
      <span><b>${esc(year)}</b>In print</span>
      <strong>${esc(span)}</strong>
      <span><b>${esc(item.baseline_date)}</b>${esc(source)}</span>
    </div>`;
  }).join('');
}

function review(claim: ClaimRecord) {
  const ab = claim.antedating_baseline;
  const history = [...claim.reviews].reverse().map(r => `<p><b>${esc(r.review_date)} · ${esc(r.reviewer_id)}</b>
    ${r.claim_revision !== claim.revision || r.material_fingerprint_at_review !== claim.content_fingerprint
      ? '<strong>Historical review · superseded</strong>' : ''}
    ${esc(r.model_version)} · ${esc(r.recommendation.replace(/_/g, ' '))} · <code>${esc(r.review_id)}</code><br>${esc(r.findings)}</p>`).join('');
  return `<div class="w-review">
    <a href="/claims/${esc(claim.slug)}/">${esc(claim.id)}</a> · ${esc(claim.assessment.replace(/_/g,' '))} · ${esc(claim.review_status.replace(/_/g, ' '))}
    <p>${esc(claim.statement)}</p>
    ${ab && ab.comparison_kind !== 'earliest_in_search_scope' ? external(ab.source_url_or_ref, ab.authority) : ''}
    <p><b>Evidence supports</b> · ${esc(claim.evidence_boundary.establishes)}</p>
    <p><b>Limitations</b> · ${esc(claim.evidence_boundary.does_not_establish)}</p>
    <p><b>Remaining uncertainty</b> · ${esc(claim.evidence_boundary.remaining_uncertainty)}</p>
    ${history}
    <small>Claim fingerprint (SHA-256) <code>${esc(claim.content_fingerprint)}</code></small>
  </div>`;
}

function interpretation(entry: SlipEntry, w: Witness, printedForm: string) {
  const { citation: c, comparisons, claims } = w;
  if (c.record_type !== 'attestation') return `<p>${esc(c.short_gloss)}</p>`;
  const comparisonsText = comparisons.map(item => {
    const { span, source } = comparisonLabel(item);
    const label = source === 'OED' ? 'the OED' : source;
    return `${esc(span.charAt(0).toLowerCase() + span.slice(1))} than the date listed by ${esc(label)} (${esc(item.baseline_date)})`;
  });
  const limits = [...new Set(claims.map(claim => claim.evidence_boundary.remaining_uncertainty).filter(Boolean))];
  const refs = claims.map(claim => `<a href="/claims/${esc(claim.slug)}/">${esc(claim.id)}</a>`);
  return `<div class="w-reading">
    <div><h3>What the evidence establishes</h3>
      <p>“${esc(printedForm)}” appeared in print by ${esc(c.date_display)}${comparisons.length
        ? ', ' + comparisonsText.join(' and ') : '. This quotation documents a use without establishing an earlier dictionary date'}.</p>
      <div class="w-refs">${refs.join(' ')}</div>
    </div>
    <div><h3>What remains unknown</h3>
      <p>This quotation alone cannot establish who coined “${esc(entry.headword)}” or when it first entered use.</p>
      ${limits.length ? `<details><summary>Limits of the search</summary>${limits.map(text => `<p>${esc(text)}</p>`).join('')}</details>` : ''}
    </div>
  </div>`;
}

function tools(entry: SlipEntry, w: Witness, source: SlipSource, url: string) {
  const { citation: c, claims } = w;
  const { submission, bibtex } = formats(entry, w, url);
  const st = entry.staircase_telemetry;
  const baselines = Object.values(entry.prior_art_baselines ?? {}).map(b =>
    `<li>${external(b.url, b.authority)} · ${esc(b.entry)} (${esc(b.baseline_date)})</li>`).join('');
  const toolbar = `<div class="w-tools" hidden>
    <button type="button" data-format="quotation">Copy quotation</button>
    ${submission ? '<button type="button" data-format="submission">Copy OED / ADS-L slip</button>' : ''}
    <button type="button" data-format="bibtex">Copy BibTeX</button>
    <button type="button" data-share="${esc(url)}">Share ↗</button>
    <span role="status"></span>
  </div>`;
  const details = `<details class="w-research"><summary>Research details &amp; review history</summary>
    <p>${esc(entry.slip_id)} · ${esc(entry.target_id)} · ${esc(c.id)} ·
      <a href="/slips/packs/${esc(source.pack)}.json" target="_blank" rel="noopener noreferrer">Source data (JSON) ↗</a></p>
    ${w.needsReview ? '<p class="w-caution"><b>Comparison needs review.</b> The original notes describe an earlier date, but the structured claim records a documented use only. The comparison is excluded from exports.</p>' : ''}
    <p>${esc(entry.sense_gloss)}</p>
    ${c.linguistic_note ? `<p>${esc(c.linguistic_note)}</p>` : ''}
    ${st && c.id === source.cert && st.pre1931_rungs ? `<p><b>Later appearances</b> · ${esc(st.pre1931_rungs)} pre-1931 examples${st.second_witness_date ? ' · Second example ' + esc(st.second_witness_date) : ''}${st.breakout_year ? ' · Wider use around ' + esc(st.breakout_year) : ''}</p>` : ''}
    ${baselines ? `<h4>References checked for this slip</h4><ul>${baselines}</ul>` : ''}
    <h4>Claims and reviews</h4>${claims.map(review).join('')}
    ${submission ? `<h4>OED / ADS-L quotation slip</h4><pre data-text="submission">${esc(submission)}</pre>` : ''}
    <h4>BibTeX</h4><pre data-text="bibtex">${esc(bibtex)}</pre>
  </details>`;
  return { toolbar, details };
}

// The Worker and the directory drawer use the same markup and export scope.
export function renderWitnesses(entry: SlipEntry, source: SlipSource, origin: string) {
  const records = witnesses(entry, source);
  return records.map(w => {
    const c = w.citation;
    const quote = quotation(c);
    const fragment = records.length > 1 ? '#' + c.slug : '';
    const url = origin + '/slips/' + entry.slug + '/' + fragment;
    const { toolbar, details } = tools(entry, w, source, url);
    return `<section class="slip-witness-detail" id="${esc(c.slug)}" aria-label="${esc(c.attested_form)}, ${esc(c.date_display)}">
      <div class="w-spread">
        <div class="w-copy">
          ${chronology(w)}
          <blockquote>“<span data-text="quotation">${quote.html}</span>”</blockquote>
          <div class="w-source"><strong>${esc(c.date_display)}</strong>
            <cite>${esc(c.source_publication)}</cite> · ${esc(c.page_and_column)}</div>
          <div class="w-refs">${external(c.source_url, 'Original archive')}
            <a href="/citations/${esc(c.slug)}/">${esc(c.id)}</a>
          </div>
        </div>
        ${scan(c)}
        ${toolbar}
      </div>
      ${interpretation(entry, w, quote.form)}
      ${details}
    </section>`;
  }).join('');
}
