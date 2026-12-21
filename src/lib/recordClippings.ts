import { articleStories, type Clipping } from './featuredStories.ts';

// Shared archival details use the same 1200px coordinate system as Word Stories.
// A replacement plate needs a new crop, so bind additional details to its asset.
const details: { id: string; asset: string; excerpt: Clipping }[] = [
  { id: 'CERT-900-204', asset: 'cf7df1e9a0cd2993be1d6f4e226757c178d38805ff75e36e4647a41d47a41e4b', excerpt: [453,192,657,583] },
  { id: 'CERT-900-102', asset: '8860850f2eb1b31922f40b2d7674b2fa66c17f92920f9d7857f77031652b552f', excerpt: [499,422,489,335] },
];

export function recordClippings(citations: Map<string, {scan: {hosted_path: string | null}}>) {
  const result = new Map<string, { excerpt: Clipping; credit?: string }>(articleStories.map(s => [s.citation, s]));
  for (const { id, asset, excerpt } of details) {
    if (citations.get(id)?.scan.hosted_path?.endsWith('.' + asset + '.webp')) result.set(id, { excerpt });
  }
  return result;
}
