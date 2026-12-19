import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
  const cases = (await getCollection('cases')).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf() || a.id.localeCompare(b.id),
  );
  const base = site || new URL('https://dragnet.callahan.here');

  return new Response(JSON.stringify({
    schemaVersion: 1,
    cases: cases.map(({ id, data }) => ({
      label: data.headword,
      title: data.title,
      url: new URL(`/cases/${id}/`, base).href,
      publishedAt: data.pubDate.toISOString(),
    })),
  }) + '\n', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
