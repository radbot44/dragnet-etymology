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

// Only plain, local record permalinks are implicit triggers. Explicit prose
// markers can also associate an archive URL with a known ledger reference.
export function referenceSlug(url: Pick<URL, 'origin' | 'pathname' | 'search' | 'hash'>, origin: string): string | undefined {
  if (url.origin !== origin || url.search || url.hash) return;
  const match = /^\/(?:citations\/(cert-\d{3,}-\d{3}[a-z]?)|claims\/(clm-\d{3,}-\d{3}))\/?$/i.exec(url.pathname);
  if (match) return (match[1] ?? match[2]).toLowerCase();
}

// The same deterministic key at build time and in the browser avoids a
// sitewide manifest. A large case splits by sequence, small slips by decade.
export function previewPackKey(slug: string): string {
  const [kind, number, sequence] = slug.split('-');
  if (Number(number) >= 20000) return `slips-${Math.floor(Number(number) / 10)}`;
  return `${kind}-${number}-${Math.floor(parseInt(sequence, 10) / 50)}`;
}
