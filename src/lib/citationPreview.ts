export interface PreviewCitation {
  id: string;
  slug: string;
  form: string;
  date: string;
  source: string;
  locus: string;
  permalink: string;
  quote: string;
  ver: string;
  scan: string | null;
  archiveUrl: string;
}

// Preserve the complete imprint and the ledger's date precision when copying.
export function formatCitation(item: PreviewCitation): string {
  const publication = [item.source, item.date, item.locus].filter(Boolean).join(', ');
  const stop = /[.?!]$/.test(publication) ? '' : '.';
  return `“${item.form}” in ${publication}${stop} DRAgNEt, ${item.id}. ${item.permalink}`;
}

// Timeline and gallery links often repeat sources from the text. Keep neighbors
// in prose order and append any witnesses that appear only outside the story.
export function readingOrder(prose: PreviewCitation[], all: PreviewCitation[]): PreviewCitation[] {
  const ordered = new Map<string, PreviewCitation>();
  for (const item of [...prose, ...all]) {
    if (!ordered.has(item.slug)) ordered.set(item.slug, item);
  }
  return [...ordered.values()];
}
