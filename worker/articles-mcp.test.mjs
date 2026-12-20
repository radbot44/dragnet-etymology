import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.ts';

async function callMcp(name, args, env) {
  const request = new Request('https://dragnet.tch.one/mcp', {
    method: 'POST',
    headers: { Authorization: 'Bearer fixture', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'tools/call', params: { name, arguments: args } }),
  });
  const response = await worker.fetch(request, { DRAGNET_API_KEY: 'fixture', ...env }, {});
  const { result } = await response.json();
  if (result.isError) throw new Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}

const sampleLedger = {
  schema_version: '3.0',
  ledger_id: 'hootenanny',
  case_number: 'Case 7400',
  target_id: 'TGT-017',
  headword: 'hootenanny',
  prior_art_baselines: { oed: '1906' },
  citations: [
    {
      id: 'CERT-7400-109',
      record_type: 'attestation',
      verification_level: 'agent_verified',
      attested_form: 'hootenanny',
      date_display: 'July 25, 1906',
      publication_year: 1906,
      source_publication: 'Sim Greene',
      page_and_column: 'p. 42',
      short_gloss: 'Oven paddle',
      verbatim_quote: 'the hootenanny',
      scan: { hosted_path: '/scans/hootenanny/CERT-7400-109.webp' },
    },
    {
      id: 'CERT-7400-111',
      record_type: 'attestation',
      verification_level: 'agent_verified',
      attested_form: 'hootenany',
      date_display: 'April 15, 1911',
      publication_year: 1911,
      source_publication: 'The Billboard',
      page_and_column: 'p. 25, col. 2',
      short_gloss: 'Circus stake-puller',
      verbatim_quote: 'the mechanical hootenany',
      scan: { hosted_path: '/scans/hootenanny/CERT-7400-111.webp' },
    },
    {
      id: 'CERT-7400-112',
      record_type: 'attestation',
      verification_level: 'agent_verified',
      attested_form: 'Hoot Nannie',
      date_display: 'September 3, 1911',
      publication_year: 1911,
      source_publication: 'Bisbee Daily Review',
      page_and_column: 'p. 3',
      short_gloss: 'Model T jalopy',
      verbatim_quote: 'his Hoot Nannie',
      scan: { hosted_path: '/scans/hootenanny/CERT-7400-112.webp' },
    },
    {
      id: 'CERT-7400-406',
      record_type: 'contextual_evidence',
      verification_level: 'agent_verified',
      attested_form: 'Hootnanny',
      date_display: 'August 17, 1940',
      publication_year: 1940,
      source_publication: 'Henderson Daily Dispatch',
      page_and_column: 'p. 4',
      short_gloss: 'Post-1930 link-only sawhorse rig',
      verbatim_quote: 'built a Hootnanny',
      scan: { hosted_path: null },
    },
  ],
};

const sampleClaims = {
  schema_version: '1.0',
  case_slug: 'hootenanny',
  claims: [
    {
      id: 'CLM-7400-001',
      short_label: '1911 Circus Stake-Puller Antedating',
      type: 'antedating',
      assessment: 'supported',
      review_status: 'independently_agent_reviewed',
      lifecycle_status: 'active',
      is_principal: true,
      statement: 'Advances unnamed gadget sense to April 15, 1911.',
    },
  ],
};

const validArticleMd = `---
title: 'Before It Was a Folk Sing-Along, a Hootenanny Was a Bread Shovel'
deck: 'Americans used hootenanny for wooden oven paddles, circus stake-pullers, and rattling Fords.'
caseSlug: 'hootenanny'
headword: 'hootenanny'
pubDate: '2026-12-20'
updatedDate: '2026-12-20'
author: 'Joshua Callahan'
authorCitation: 'Callahan, Joshua'
readingMinutes: 4
heroCertId: 'CERT-7400-111'
featuredCertIds:
  - 'CERT-7400-109'
  - 'CERT-7400-112'
claimRefs:
  - 'CLM-7400-001'
---
In [July 1906 in Sim Greene](/citations/cert-7400-109/), bakers used a wooden paddle, followed by [an April 15, 1911 issue of The Billboard](/citations/cert-7400-111/) and [a September 1911 Bisbee Daily Review report](/citations/cert-7400-112/).
`;

test('get_article_brief returns closed-world editorial brief from ASSETS and exposes OpenAPI routes', async () => {
  const ASSETS = {
    async fetch(req) {
      const p = new URL(req.url).pathname;
      if (p === '/ledgers/hootenanny.json') return Response.json(sampleLedger);
      if (p === '/claims/hootenanny.json') return Response.json(sampleClaims);
      return new Response('Not Found', { status: 404 });
    },
  };
  const brief = await callMcp('get_article_brief', { case_slug: 'hootenanny' }, { ASSETS });
  assert.equal(brief.case_slug, 'hootenanny');
  assert.equal(brief.counts.total_verified, 4);
  assert.equal(brief.counts.plated_scans_verified, 3);
  assert.equal(brief.counts.active_claims, 1);
  assert.equal(brief.verified_attestations[1].inline_link, '/citations/cert-7400-111/');

  const specResp = await worker.fetch(
    new Request('https://dragnet.tch.one/api/v1/openapi.json'),
    { SITE_ORIGIN: 'https://dragnet.callahan.here', DRAGNET_API_KEY: 'fixture' },
    {}
  );
  const spec = await specResp.json();
  assert.ok(spec.paths['/articles/{caseSlug}/brief']);
  assert.ok(spec.paths['/articles/publish']);
});

test('publish_articles blocks raw CERT-*/CLM-* leaks and non-plated heroCertId before any GitHub write', async (t) => {
  let writes = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') writes++;
    const path = new URL(url).pathname;
    if (path.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'base123' } });
    if (path.endsWith('/git/commits/base123')) return Response.json({ tree: { sha: 'tree123' } });
    if (path.endsWith('/contents/src/content/cases/hootenanny.md')) return Response.json({ sha: 'c1' });
    if (path.endsWith('/contents/public/ledgers/hootenanny.json')) {
      return Response.json({ content: Buffer.from(JSON.stringify(sampleLedger)).toString('base64') });
    }
    if (path.endsWith('/contents/public/claims/hootenanny.json')) {
      return Response.json({ content: Buffer.from(JSON.stringify(sampleClaims)).toString('base64') });
    }
    return new Response('Not Found', { status: 404 });
  });

  const leakyMd = validArticleMd + '\nLeaked raw code CERT-7400-111 and CLM-7400-001 in prose.\n';
  await assert.rejects(
    callMcp('publish_articles', { case_slug: 'hootenanny', article_markdown: leakyMd }, { GITHUB_PAT: 'pat' }),
    /raw citation ID 'CERT-7400-111'/
  );

  const unplatedHeroMd = validArticleMd.replace("heroCertId: 'CERT-7400-111'", "heroCertId: 'CERT-7400-406'");
  await assert.rejects(
    callMcp('publish_articles', { case_slug: 'hootenanny', article_markdown: unplatedHeroMd }, { GITHUB_PAT: 'pat' }),
    /must have a hosted pre-1931 R2 scan/
  );

  assert.equal(writes, 0);
});

test('publish_articles supports both PR creation (mode="pr") and direct commit (mode="commit")', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname;
    calls.push(`${method} ${path}`);
    if (path.endsWith('/git/ref/heads/main') && method === 'GET') {
      return Response.json({ object: { sha: 'base123' } });
    }
    if (path.endsWith('/git/commits/base123')) return Response.json({ tree: { sha: 'tree123' } });
    if (path.endsWith('/contents/src/content/cases/hootenanny.md')) return Response.json({ sha: 'c1' });
    if (path.endsWith('/contents/public/ledgers/hootenanny.json')) {
      return Response.json({ content: Buffer.from(JSON.stringify(sampleLedger)).toString('base64') });
    }
    if (path.endsWith('/contents/public/claims/hootenanny.json')) {
      return Response.json({ content: Buffer.from(JSON.stringify(sampleClaims)).toString('base64') });
    }
    if (path.endsWith('/git/blobs') && method === 'POST') return Response.json({ sha: 'blob999' });
    if (path.endsWith('/git/trees') && method === 'POST') return Response.json({ sha: 'tree999' });
    if (path.endsWith('/git/commits') && method === 'POST') return Response.json({ sha: 'abcdef1234567890' });
    if (path.endsWith('/git/refs') && method === 'POST') return Response.json({ object: { sha: 'abcdef1234567890' } });
    if (path.endsWith('/pulls') && method === 'POST') {
      return Response.json({ html_url: 'https://github.com/radbot44/dragnet-etymology/pull/170', number: 170, draft: false });
    }
    if (path.endsWith('/git/refs/heads/main') && method === 'PATCH') {
      return Response.json({ object: { sha: 'abcdef1234567890' } });
    }
    assert.fail(`Unexpected fetch: ${method} ${path}`);
  });

  const prRes = await callMcp(
    'publish_articles',
    { case_slug: 'hootenanny', article_markdown: validArticleMd, mode: 'pr' },
    { GITHUB_PAT: 'pat' }
  );
  assert.equal(prRes.mode, 'pr');
  assert.equal(prRes.pr_number, 170);
  assert.deepEqual(prRes.committed_files, ['src/content/articles/hootenanny.md']);

  const commitRes = await callMcp(
    'publish_articles',
    { case_slug: 'hootenanny', article_markdown: validArticleMd, mode: 'commit' },
    { GITHUB_PAT: 'pat', SITE_ORIGIN: 'https://dragnet.callahan.here' }
  );
  assert.equal(commitRes.mode, 'commit');
  assert.equal(commitRes.commit_sha, 'abcdef1234567890');
  assert.deepEqual(commitRes.live_urls, ['https://dragnet.callahan.here/cases/hootenanny/']);
});

test('open_case_pull_request bundles optional article_markdown into the Case PR tree', async (t) => {
  let pinnedCommit;
  let treeBody;
  const run = {
    run_id: 'RUN-7400-hootenanny',
    slug: 'hootenanny',
    target_id: 'TGT-017',
    block_number: 7400,
    headword: 'hootenanny',
    status: 'STAGE_B_PACK_READY',
    case_markdown: '---\nledgerSlug: hootenanny\nauthorCitation: Callahan, Joshua\n---\nBody cites CERT-7400-111.\n',
    claims_json: JSON.stringify(sampleClaims),
  };
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          if (sql.includes('ON CONFLICT(key) DO NOTHING')) pinnedCommit ??= args[1];
          return this;
        },
        first() {
          if (sql.includes('FROM runs')) return run;
          if (sql.includes('FROM pipeline_meta')) return { value: pinnedCommit };
          return { target_id: 'TGT-017', priority_band: 'OFF_BOARD', status: 'STAGE_B_PACK_READY' };
        },
        all: () => ({
          results: sampleLedger.citations.map((c) => ({
            id: c.id,
            scan_hosted_path: c.scan?.hosted_path || null,
            scan_bytes: c.scan?.hosted_path ? 1024 : null,
            scan_sha256: c.scan?.hosted_path ? 'a'.repeat(64) : null,
            record_json: JSON.stringify(c),
          })),
        }),
        run: () => ({ meta: { changes: 1 } }),
      };
    },
    batch() {
      run.status = 'PR_OPENED';
    },
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    if (path.endsWith('/pulls') && method === 'GET') return Response.json([]);
    if (path.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'base' } });
    if (path.endsWith('/git/commits/base')) return Response.json({ tree: { sha: 'baseTree' } });
    if (path.includes('/contents/')) {
      const data = path.endsWith('open-questions.json') ? { targets: [{ target_id: 'TGT-017' }] } : {};
      return Response.json({ content: Buffer.from(JSON.stringify(data)).toString('base64') });
    }
    if (path.endsWith('/git/blobs')) return Response.json({ sha: 'blobsha' });
    if (path.endsWith('/git/trees')) {
      treeBody = JSON.parse(init.body);
      return Response.json({ sha: 'treesha' });
    }
    if (path.endsWith('/git/commits')) return Response.json({ sha: 'commit1' });
    if (path.endsWith('/git/refs')) return Response.json({ object: { sha: 'commit1' } });
    if (path.endsWith('/pulls') && method === 'POST') {
      return Response.json({ html_url: 'https://example.test/171', number: 171, draft: true });
    }
    assert.fail('Unexpected request ' + method + ' ' + path);
  });

  const res = await callMcp(
    'open_case_pull_request',
    { run_id: 'RUN-7400-hootenanny', article_markdown: validArticleMd },
    { DB, GITHUB_PAT: 'fixture' }
  );
  assert.equal(res.pr_number, 171);
  assert.ok(treeBody.tree.some((entry) => entry.path === 'src/content/articles/hootenanny.md'));
});
