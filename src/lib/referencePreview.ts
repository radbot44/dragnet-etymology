interface PreviewRecord {
  id: string;
  slug: string;
  permalink: string;
}

export interface PreviewClaim extends PreviewRecord {
  kind: 'claim';
  label: string;
}

export interface PreviewCitation extends PreviewRecord {
  kind: 'citation';
  form: string;
  date: string;
  source: string;
  locus: string;
  quote: string;
  ver: string;
  scan: string | null;
  archiveUrl: string;
}

export type PreviewReference = PreviewClaim | PreviewCitation;

export function formatReference(item: PreviewReference): string {
  return item.kind === 'claim'
    ? `${item.label} — DRAgNEt, ${item.id}. ${item.permalink}`
    : formatCitation(item);
}

// Preserve the complete imprint and the ledger's date precision when copying.
export function formatCitation(item: PreviewCitation): string {
  const publication = [item.source, item.date, item.locus].filter(Boolean).join(', ');
  const stop = /[.?!]$/.test(publication) ? '' : '.';
  return `“${item.form}” in ${publication}${stop} DRAgNEt, ${item.id}. ${item.permalink}`;
}

// Timeline and gallery links often repeat sources from the text. Keep neighbors
// in prose order and append any witnesses that appear only outside the story.
export function readingOrder<T extends { slug: string }>(prose: T[], all: T[]): T[] {
  const ordered = new Map<string, T>();
  for (const item of [...prose, ...all]) {
    if (!ordered.has(item.slug)) ordered.set(item.slug, item);
  }
  return [...ordered.values()];
}
