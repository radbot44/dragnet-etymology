import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getAllClaims } from '../lib/claims';
import { getAllCitations } from '../lib/ledgers';
import { getAllPublishedSlipRows } from '../lib/slips';
import { collections, collectionPath } from '../lib/storyCollections';

export const GET: APIRoute = async ({ site }) => {
  const cases = await getCollection('cases');
  const claims = getAllClaims({ includeNonActive: false });
  const citations = getAllCitations();
  const slips = getAllPublishedSlipRows();
  const base = site || new URL('https://dragnet.callahan.here');
  const urls = [
    new URL('/', base).toString(),
    new URL('/articles/', base).toString(),
    new URL('/articles/collections/', base).toString(),
    ...collections.map(c => new URL(collectionPath(c.slug), base).toString()),
    new URL('/slips/', base).toString(),
    new URL('/claims/', base).toString(),
    new URL('/citations/', base).toString(),
    new URL('/open-questions/', base).toString(),
    new URL('/protocols/', base).toString(),
    new URL('/submit/', base).toString(),
    ...cases.map((c) => new URL(`/cases/${c.id}/`, base).toString()),
    ...slips.map((s) => new URL(`/slips/${s.slug}/`, base).toString()),
    ...claims.map((clm) => new URL(`/claims/${clm.slug}/`, base).toString()),
    ...citations.map((c) => new URL(`/citations/${c.slug}/`, base).toString()),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
