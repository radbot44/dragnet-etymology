import type { SlipComparison } from './slips';

export function comparisonLabel(item: SlipComparison) {
  const source = item.group === 'oed' ? 'OED' : item.group === 'mw' ? 'Merriam-Webster'
    : item.group === 'both' ? 'OED & Merriam-Webster' : item.authority;
  const span = item.advance_display.startsWith('circa')
    ? `About ${item.years} ${item.years === 1 ? 'year' : 'years'}`
    : item.advance_display.replace('calendar ', '');
  return { source, span: span + ' earlier' };
}

export type SlipView = 'cards' | 'list' | 'table';
export interface SlipIndexItem {
  slug: string;
  word: string;
  date: string;
  number: number;
  pos: string;
  text: string;
  years: number;
  groups: string[];
}

export function selectSlips<T extends SlipIndexItem>(items: T[], query: {
  q: string; auth: string; pos: string; minYrs: number; sort: string;
}) {
  const terms = query.q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = items.filter(s => {
    if (query.pos && s.pos !== query.pos || s.years < query.minYrs) return false;
    const { auth } = query;
    if (auth === 'attestation' && s.groups.length) return false;
    if (auth === 'other' && !s.groups.includes('other')) return false;
    for (const group of ['oed', 'mw']) {
      if ((auth === group || auth === 'both') && !s.groups.includes(group) && !s.groups.includes('both')) return false;
    }
    return terms.every(term => s.text.includes(term));
  });
  return matches.sort((a, b) => {
    if (query.sort === 'word') return a.word.localeCompare(b.word, 'en', { sensitivity: 'base' }) || a.number - b.number;
    if (query.sort === 'number') return a.number - b.number;
    if (query.sort !== 'date' && a.years !== b.years) return b.years - a.years;
    return a.date.localeCompare(b.date) || a.number - b.number;
  });
}
