import { articleStories, type Clipping } from './featuredStories.ts';

// Shared archival details use the same 1200px coordinate system as Word Stories.
// A replacement plate needs a new crop, so bind additional details to its asset.
const details: { id: string; asset: string; excerpt: Clipping }[] = [
  { id: 'CERT-20440-001', asset: '5dd9bd10354c878ed8ebb4ae78eed08c410cc4699456f4bc96c287027843c8bb', excerpt: [610,362,578,304] },
  { id: 'CERT-1600-106', asset: '9817ae492e618bf2009b949db921eeb7922b3acaf7623652f210a0a8795141b5', excerpt: [568,478,613,144] },
  { id: 'CERT-1900-105', asset: 'be519b7080d24f9cf685df7858b0c8c1a202f90869faa1d0b8f01c35ceb00c94', excerpt: [568,437,613,303] },
  { id: 'CERT-2800-106', asset: '8a2e3d54aa6a9067a13b75b096ca4f1b1a9d4869c2bad00c390f189a8d2d9339', excerpt: [568,450,613,347] },
  { id: 'CERT-2600-119', asset: 'bfe9462554b52c60255998ccfb5e122ce87cc218e3f1a45a9b73583fd7a28e14', excerpt: [568,354,613,383] },
  { id: 'CERT-5800-107', asset: '9bd9cdf39bed011003ca76ff3aafdfe3303758d5e04e2ba81c65776ff1c8bcf6', excerpt: [569,564,610,140] },
  { id: 'CERT-900-204', asset: 'cf7df1e9a0cd2993be1d6f4e226757c178d38805ff75e36e4647a41d47a41e4b', excerpt: [453,192,657,583] },
  { id: 'CERT-900-102', asset: '8860850f2eb1b31922f40b2d7674b2fa66c17f92920f9d7857f77031652b552f', excerpt: [499,422,489,335] },
];

const stories = new Map(articleStories.map(s => [s.citation, s]));

export function recordClipping(id: string, path?: string | null): { excerpt: Clipping; credit?: string } | undefined {
  const detail = details.find(d => d.id === id && path?.endsWith('.' + d.asset + '.webp'));
  return detail ? { excerpt: detail.excerpt } : stories.get(id);
}

export function recordClippings(citations: Map<string, {scan: {hosted_path: string | null}}>) {
  const result = new Map<string, { excerpt: Clipping; credit?: string }>();
  for (const [id, c] of citations) {
    const clip = recordClipping(id, c.scan.hosted_path);
    if (clip) result.set(id, clip);
  }
  return result;
}
