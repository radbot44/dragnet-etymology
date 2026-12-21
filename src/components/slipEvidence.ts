import type { SlipEntry, SlipPack } from '../lib/slips';
import type { CitationRecord } from '../lib/ledgers';
import type { ClaimRecord } from '../lib/claims';

interface EvidenceSource { pack: string; slug: string; cert: string; advances: string[] }
const packCache = new Map<string, Promise<SlipPack>>();

function esc(str: unknown) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fetchPack(packId: string) {
  const cached = packCache.get(packId);
  if (cached) return cached;
  const request = fetch(`/slips/packs/${encodeURIComponent(packId)}.json`)
    .then(response => {
      if (!response.ok) throw new Error('Missing slip pack');
      return response.json() as Promise<SlipPack>;
    })
    .catch(error => {
      packCache.delete(packId);
      throw error;
    });
  packCache.set(packId, request);
  return request;
}

function buildOedSlipText(entry: SlipEntry, primaryCit: CitationRecord, claims: ClaimRecord[]) {
  const baselineLines = claims
    .filter((c) => c.antedating_baseline?.advancing_citation_ref === primaryCit.id)
    .map((c) => {
      const ab = c.antedating_baseline!;
      return `${ab.authority} (${ab.entry_and_sense}, baseline ${ab.baseline_date}): ${ab.computed_advance_display} [${c.id}]`;
    })
    .join('; ') || 'No earlier date established for this quotation';
  return [
    `Box 1 (Word or phrase): ${entry.headword}, ${entry.pos} (attested form: "${primaryCit.attested_form}")`,
    `Box 2 (Date of quotation): ${primaryCit.date_display} (${primaryCit.sort_date})`,
    `Box 3 (Full text of quotation): "${primaryCit.verbatim_quote}"`,
    `Box 4 (Bibliographical details): ${primaryCit.source_publication}, ${primaryCit.date_display}, ${primaryCit.page_and_column}. Archival scan: ${primaryCit.source_url}`,
    `Box 5 (Notes & baseline comparison): ${baselineLines}. ${primaryCit.masthead_date_verified ? 'Printed date verified' : 'Catalog date'} in DRAgNEt (${entry.slip_id} / ${primaryCit.id}; permalink: ${location.origin}/slips/${entry.slug}/).`,
  ].join('\n');
}

function buildBibtex(entry: SlipEntry, primaryCit: CitationRecord) {
  const yr = primaryCit.publication_year || String(primaryCit.sort_date || '').slice(0, 4) || '2026';
  return [
    `@misc{dragnet_slip_${entry.slip_number}_${entry.slug.replace(/-/g, '_')},`,
    `  author = {Callahan, Joshua},`,
    `  title = {{DRAgNEt Antedating Slip ${entry.slip_id}: ${entry.headword} (${primaryCit.date_display})}},`,
    `  year = {2026},`,
    `  note = {Primary witness: ${primaryCit.source_publication}, ${primaryCit.date_display}, ${primaryCit.page_and_column} (${yr}). Verified citation ${primaryCit.id}},`,
    `  url = {${location.origin}/slips/${entry.slug}/}`,
    `}`,
  ].join('\n');
}

function renderDrawerHtml(row: EvidenceSource, entry: SlipEntry) {
  const cits = Array.isArray(entry.citations) ? entry.citations : [];
  const clms = (entry.claims || []).filter((c) => c.lifecycle_status === 'active');
  const primaryCit = cits.find((c) => c.id === row.cert);
  if (!primaryCit) throw new Error('Missing source citation');
  const st = entry.staircase_telemetry || null;
  const oedSlip = buildOedSlipText(entry, primaryCit, clms.filter(c => row.advances.includes(c.id)));
  const bibtex = buildBibtex(entry, primaryCit);

  const claimsHtml = clms
    .map((clm) => {
      const ab = clm.antedating_baseline;
      const rev = (clm.reviews || [])[clm.reviews.length - 1] || null;
      return `
        <div class="slip-claim-box">
          <div class="slip-claim-head">
          ${ab && ab.advancing_citation_ref !== row.cert ? `<a href="/citations/${esc(ab.advancing_citation_ref.toLowerCase())}/">${esc(ab.advancing_citation_ref)}</a>` : ''}
            <a href="/claims/${esc(clm.slug)}/" style="font-family: var(--font-mono); font-weight: 700; font-size: 0.8rem;">${esc(clm.id)}</a>
            <span class="badge badge-ver-agent_verified">${esc(clm.assessment)}</span>
            <span class="badge" style="background: var(--surface-alt); color: var(--ink);">${esc(clm.review_status.replace(/_/g, ' '))}</span>
            ${ab && row.advances.includes(clm.id) ? `<span class="delta-pill">${esc(ab.authority)} · ${esc(ab.baseline_date)} · ${esc(ab.computed_advance_display)}</span>` : ''}
          </div>
          <p style="margin: 0.45rem 0; font-size: 0.92rem;"><strong>${esc(clm.short_label)}</strong></p>
          <p style="margin: 0 0 0.55rem; font-size: 0.87rem; color: var(--ink-muted);">${esc(clm.statement)}</p>
          <div class="slip-boundary-grid">
            <div><strong>Establishes:</strong> ${esc(clm.evidence_boundary?.establishes)}</div>
            <div><strong>Does not establish:</strong> ${esc(clm.evidence_boundary?.does_not_establish)}</div>
            <div><strong>Remaining uncertainty:</strong> ${esc(clm.evidence_boundary?.remaining_uncertainty)}</div>
          </div>
          <div class="slip-fp-strip">
            <span>SHA-256 Claim Digest: <code>${esc(String(clm.content_fingerprint || '').slice(0, 20))}…</code></span>
            ${rev ? `<span>Pass-2 Review: <code>${esc(rev.review_id)}</code> (${esc(rev.recommendation)} by ${esc(rev.reviewer_id)})</span>` : ''}
            ${ab?.source_url_or_ref && /^https?:\/\//i.test(ab.source_url_or_ref) ? `<a href="${esc(ab.source_url_or_ref)}" target="_blank" rel="noopener noreferrer">Check ${esc(ab.authority)} baseline ↗</a>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="slip-drawer">
      <div class="slip-drawer-grid">
        <div class="slip-plate-col">
          <div class="slip-section-kicker">Original scan (<a href="/citations/${esc(primaryCit.slug)}/">${esc(primaryCit.id)}</a>)</div>
          ${
            primaryCit.scan?.hosted_path
              ? `<a href="${esc(primaryCit.scan.hosted_path)}" aria-haspopup="dialog" target="_blank" rel="noopener noreferrer" class="slip-plate-frame" title="Zoom scan">
                  <img src="${esc(primaryCit.scan.hosted_path)}" alt="3-panel archival proof plate for ${esc(entry.headword)} (${esc(primaryCit.date_display)})" loading="lazy" />
                </a>
                <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.45rem; font-size: 0.78rem; color: var(--ink-muted);">
                  <span>Top: Printed masthead/running date · Left: Column highlight · Right: Enlarged quotation</span>
                  <a href="${esc(primaryCit.scan.hosted_path)}" aria-haspopup="dialog" target="_blank" rel="noopener noreferrer">Zoom scan</a>
                </div>`
              : `<div class="slip-plate-missing">External archival witness: <a href="${esc(primaryCit.source_url)}" target="_blank" rel="noopener noreferrer">Open original scan ↗</a></div>`
          }
        </div>

        <div class="slip-meta-col">
          <div class="slip-section-kicker">Quotation &amp; source</div>
          <blockquote class="slip-diplomatic-quote">“${esc(primaryCit.verbatim_quote)}”</blockquote>
          <dl class="slip-dl">
            <dt>Attested Form</dt>
            <dd><strong>${esc(primaryCit.attested_form)}</strong> (<em>${esc(entry.headword)}, ${esc(entry.pos)}</em>)</dd>
            <dt>Publication &amp; Date</dt>
            <dd>${esc(primaryCit.source_publication)} — <strong>${esc(primaryCit.date_display)}</strong> (${esc(primaryCit.page_and_column)})</dd>
            <dt>Masthead Check</dt>
            <dd>${primaryCit.masthead_date_verified ? 'Printed masthead / running-head date verified on scan' : 'Catalog date'}</dd>
            <dt>Primary Archive</dt>
            <dd><a href="${esc(primaryCit.source_url)}" target="_blank" rel="noopener noreferrer">${esc(primaryCit.source_archive || 'Source')} — Open page scan ↗</a></dd>
            ${
              st
                ? `<dt>Later uses</dt>
                   <dd>${st.pre1931_rungs ? `<strong>${esc(st.pre1931_rungs)}</strong> pre-1931 examples` : 'Further examples'}${st.second_witness_date ? ` · second example: <code>${esc(st.second_witness_date)}</code>` : ''}${st.breakout_year ? ` · modern breakout: <code>${esc(st.breakout_year)}</code>` : ''}</dd>`
                : ''
            }
            ${Object.values(entry.prior_art_baselines ?? {}).map(b => {
              const label = esc(b.authority);
              const link = /^https?:\/\//i.test(b.url) ? `<a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>` : label;
              return `<dt>Reference checked</dt><dd>${link} · ${esc(b.entry)} (${esc(b.baseline_date)})</dd>`;
            }).join('')}
          </dl>
          ${primaryCit.linguistic_note ? `<p style="font-size: 0.85rem; color: var(--ink-muted); margin: 0.6rem 0 0;"><strong>Philological note:</strong> ${esc(primaryCit.linguistic_note)}</p>` : ''}

          <div class="slip-action-bar">
            <button type="button" class="filter-button slip-copy-btn" data-copy-payload="${esc(oedSlip)}">
              Copy OED / ADS-L slip
            </button>
            <button type="button" class="filter-button slip-copy-btn" data-copy-payload="${esc(bibtex)}">
              Copy BibTeX
            </button>
            <a href="/slips/${esc(entry.slug)}/" class="filter-button" style="text-decoration: none;">
              Full slip →
            </a>
            <a href="/citations/${esc(primaryCit.slug)}/" class="filter-button" style="text-decoration: none;">
              ${esc(primaryCit.id)}
            </a>
            <a href="/slips/packs/${esc(row.pack)}.json" target="_blank" rel="noopener noreferrer" class="filter-button" style="text-decoration: none;">
              ${esc(row.pack)}.json ↗
            </a>
          </div>
        </div>
      </div>

      <div style="margin-top: 1.1rem; border-top: 1px solid var(--border); padding-top: 0.95rem;">
        <div class="slip-section-kicker" style="margin-bottom: 0.55rem;">Claims &amp; comparisons (${clms.length})</div>
        ${claimsHtml}
      </div>
    </div>
  `;
}

export async function showEvidence(source: EvidenceSource, cell: HTMLTableCellElement) {
  cell.textContent = 'Loading evidence…';
  cell.setAttribute('aria-busy', 'true');
  try {
    const pack = await fetchPack(source.pack);
    if (!cell.isConnected) return;
    const entry = pack.entries.find(e => e.slug === source.slug && e.status === 'published_slip');
    if (!entry) throw new Error('Missing slip');
    cell.innerHTML = renderDrawerHtml(source, entry);
    for (const button of cell.querySelectorAll<HTMLButtonElement>('[data-copy-payload]')) {
      button.addEventListener('click', async () => {
        const payload = button.dataset.copyPayload!;
        const label = button.textContent;
        button.disabled = true;
        try {
          await navigator.clipboard.writeText(payload);
          button.textContent = 'Copied ✓';
          setTimeout(() => { button.textContent = label; }, 1800);
        } catch {
          const field = document.createElement('textarea');
          field.setAttribute('aria-label', 'Select and copy this record');
          field.readOnly = true;
          field.value = payload;
          button.after(field);
          field.select();
          field.addEventListener('blur', () => field.remove(), { once: true });
        } finally {
          button.disabled = false;
        }
      });
    }
  } catch {
    const link = document.createElement('a');
    link.href = `/slips/${source.slug}/`;
    link.textContent = 'Open the full slip →';
    cell.replaceChildren('Unable to load the evidence. ', link);
  } finally {
    cell.removeAttribute('aria-busy');
  }
}
