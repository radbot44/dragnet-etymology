import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { computeGlobalClaimStats } from '../lib/claims';
import { computeLedgerStats, getAllCitations } from '../lib/ledgers';
import { getSlipCatalog } from '../lib/slips';

export const GET: APIRoute = async ({ site }) => {
  const cases = (await getCollection('cases')).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf() || a.id.localeCompare(b.id),
  );
  const citations = computeLedgerStats(getAllCitations());
  const claims = computeGlobalClaimStats();
  const base = site || new URL('https://dragnet.callahan.here');

  return new Response(JSON.stringify({
    schemaVersion: 1,
    stats: {
      publishedCases: cases.length,
      publishedSlips: getSlipCatalog().counts.published_slips,
      evaluatedCitations: citations.totalEvaluated,
      hostedScans: citations.hostedScans,
      activeClaims: claims.activeClaims,
    },
    latestCases: cases.slice(0, 3).map(({ id, data }) => ({
      label: data.headword,
      title: data.title,
      summary: data.subtitle,
      url: new URL(`/cases/${id}/`, base).href,
      publishedAt: data.pubDate.toISOString(),
    })),
  }) + '\n', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
