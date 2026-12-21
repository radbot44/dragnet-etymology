import type { SlipCatalogRow, SlipEntry } from '../src/lib/slips.ts';
import { meaning } from '../src/lib/slipEvidence.ts';
import { esc, renderWitnesses } from '../src/lib/slipPresentation.ts';
import { relatedSlips } from '../src/lib/relatedSlips.ts';
import { comparisonLabel } from '../src/lib/slipExplorer.ts';

function recommendations(current: SlipCatalogRow, rows: SlipCatalogRow[]) {
  const cards = relatedSlips(current, rows).map(row => {
    const comparison = row.comparisons[0];
    const label = comparison ? comparisonLabel(comparison) : null;
    return `<a class="related-slip" href="/slips/${esc(row.slug)}/">
      ${row.scan ? `<div><img loading="lazy" decoding="async" src="${esc(row.scan)}" alt="" /></div>` : ''}
      <strong>${esc(row.hw)}</strong>
      <span>${esc(row.year)} · ${label ? esc(label.span) + ' · ' + esc(label.source) : 'Documented use'}</span>
    </a>`;
  });
  if (!cards.length) return '';
  const choices = rows.filter(r => r.slug !== current.slug).map(r => r.slug);
  return `<section class="related-slips">
    <div><h2>Keep exploring</h2>
      <a class="story-action" data-random-slip="${esc(JSON.stringify(choices))}" href="/slips/${esc(choices[Math.floor(Math.random() * choices.length)])}/">
        Surprise me <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h2c5 0 9 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.6 5-3.5M14 9c1.6-2 3-3 5-3h2m-3-3 3 3-3 3"/>
        </svg>
      </a>
    </div>
    <div class="related-grid">${cards.join('')}</div>
  </section>`;
}

export function renderSlipEntryPage(entry: SlipEntry, row: SlipCatalogRow, rows: SlipCatalogRow[], origin: string) {
  const definition = meaning(entry.sense_gloss);
  const title = row.comparisons.length ? 'Antedating slip' : 'Documented use';
  const intro = `${row.hw} in print · ${row.date_disp} · ${row.pub}`;
  const bodyHtml = `<article class="slip-detail">
    <header>
      <div class="slip-trail"><a href="/slips/">← All slips</a> <span>${esc(entry.slip_id)}</span></div>
      <h1>${esc(row.hw)} <em>${esc(row.pos)}</em></h1>
      ${definition ? `<p>${esc(definition)}</p>` : ''}
    </header>
    ${renderWitnesses(entry, row, origin)}
  </article>
  ${recommendations(row, rows)}`;
  return {
    title: `${row.hw} (${row.date_disp}) — ${title} · ${entry.slip_id} | DRAgNEt`,
    description: [definition, intro].filter(Boolean).join(' '),
    canonicalUrl: `${origin}/slips/${row.slug}/`,
    ogImage: row.scan ? origin + row.scan : null,
    pubDateIso: entry.updated_at,
    keywords: [row.hw, row.form, entry.slip_id, row.cert, title, 'historical lexicography'],
    bodyHtml,
  };
}
