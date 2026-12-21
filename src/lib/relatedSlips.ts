import type { SlipCatalogRow } from './slips';
import { meaning } from './slipEvidence.ts';

// Prefer distinctive words in definitions to incidental mentions in the
// quotations. Publication and period also work for slips without a definition.
const words = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);
function index(rows: SlipCatalogRow[]) {
  const frequency = new Map<string, number>();
  const items = rows.map(row => {
    const subject = words(row.hw + ' ' + meaning(row.gloss));
    for (const term of subject) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    const field = /^In ([a-z]+)[, (]/.exec(row.gloss)?.[1];
    return { row, field, subject, title: words(row.hw), quote: words(row.quote),
      publication: row.pub.split(/[,（(]/)[0].trim().toLowerCase() };
  });
  return { items, frequency };
}

const cache = new WeakMap<SlipCatalogRow[], ReturnType<typeof index>>();

export function relatedSlips(row: SlipCatalogRow, rows: SlipCatalogRow[]) {
  if (!cache.has(rows)) cache.set(rows, index(rows));
  const { items, frequency } = cache.get(rows)!;
  const target = items.find(item => item.row.slug === row.slug)!;
  const terms = [...target.subject].filter(term => (frequency.get(term) ?? 0) < rows.length * .06);
  return items.filter(item => item !== target).map(item => {
    const gap = Math.abs((item.row.year ?? 0) - (row.year ?? 0));
    let score = (item.publication === target.publication ? 2 : 0) + 1 / (1 + gap / 10);
    if (target.field && item.field === target.field) score += 10;
    for (const term of terms) {
      const weight = 1 / Math.sqrt(frequency.get(term) ?? 1);
      if (item.subject.has(term)) score += weight * (item.title.has(term) || target.title.has(term) ? 12 : 7);
      else if (item.quote.has(term)) score += weight;
    }
    return { row: item.row, score };
  }).sort((a,b) => b.score - a.score || a.row.n - b.row.n).slice(0, 3).map(item => item.row);
}
