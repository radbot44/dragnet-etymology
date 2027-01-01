import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { testD1 } from './test-d1.mjs';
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
      antedating_baseline: { authority:'OED', inspection_mode:'directly_inspected',
        entry_and_sense:'hootenanny, noun', edition_or_revision:'OED Online',
        source_url_or_ref:'https://www.oed.com/dictionary/hootenanny_n' },
      assessment: 'supported',
      review_status: 'unreviewed', reviews: [],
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
atAGlanceStrip:
  - { year: '1906', label: Paddle, detail: Bakery, certId: CERT-7400-109 }
  - { year: '1911', label: Puller, detail: Circus, certId: CERT-7400-111 }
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

function auditFixture(t, migrate = false) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  sql.exec(migrate ? schema.replace('article_markdown TEXT,', '') : schema);
  sql.exec(`INSERT INTO targets(target_id,queue_rank,priority_band,headword,slug,category,etymology_status,
    baseline_year,updated_at,status) VALUES ('TGT-017',1,'OFF_BOARD','hootenanny','hootenanny','test',
    'uncertain',1920,'now','AUDITING_REDTEAM')`);
  sql.prepare(`INSERT INTO runs(run_id,target_id,block_number,slug,headword,status,proposer_agent,redteam_agent,
    started_at,updated_at,case_markdown,claims_json) VALUES ('R7400','TGT-017',7400,'hootenanny','hootenanny',
    'AUDITING_REDTEAM','writer','judge','now','now',?,?)`).run(
    '---\nledgerSlug: hootenanny\nauthorCitation: Callahan, Joshua\n---\nBody cites CERT-7400-111.\n',
    JSON.stringify(sampleClaims)
  );
  if (migrate) sql.exec(readFileSync(new URL('./migrations/0005_run_article_markdown.sql', import.meta.url), 'utf8'));
  for (const c of structuredClone(sampleLedger.citations)) {
    c.source_url = 'https://example.test/' + c.id;
    c.masthead_date_verified = true;
    c.sort_date = c.publication_year + '-01-01';
    c.source_check = {url:c.source_url, locator:c.page_and_column, locator_kind:'page',
      printed_year:c.publication_year, excerpt:c.verbatim_quote};
    sql.prepare(`INSERT INTO citations(id,target_id,case_slug,headword,attested_form,record_type,
      verification_level,sort_date,scan_hosted_path,scan_bytes,scan_sha256,record_json,updated_at)
      VALUES (?,'TGT-017','hootenanny','hootenanny',?,?,?,'1906',?,1024,?,?,'now')`).run(
      c.id, c.attested_form, c.record_type, c.verification_level, c.scan.hosted_path, 'a'.repeat(64), JSON.stringify(c)
    );
  }
  const env = { DB: testD1(sql), GITHUB_PAT: 'fixture' };
  const auth = { run_id: 'R7400', agent_name: 'judge' };
  return {
    sql,
    save: args => callMcp('save_run_artifacts_and_advance', { ...auth, next_status: 'STAGE_B_PACK_READY', ...args }, env),
    publish: args => callMcp('open_case_pull_request', { ...auth, ...args }, env),
  };
}

test('certification rejects invalid stories before changing run state and preserves embargoes', async t => {
  const { sql, save, publish } = auditFixture(t);
  sql.exec("UPDATE targets SET status='EMBARGOED_UNDER_REVIEW'");
  const article = { article_markdown: validArticleMd };
  await assert.rejects(save({ ...article, claims_json: { claims: [] } }), /claimRefs/);
  await assert.rejects(save({ ...article, claims_json: { ...sampleClaims, case_slug: 'other' } }), /claim ledger/);
  await assert.rejects(save({ article_markdown: validArticleMd.replace('2026-12-20', '2026-02-31') }), /pubDate/);
  await assert.rejects(save({ article_markdown: validArticleMd.replace('deck:', 'title:') }), /YAML/);
  await assert.rejects(save({ article_markdown: ' ' }), /nonempty/);
  await assert.rejects(save({ ...article, monograph_markdown:'CERT-7400-111, p. 9999' }), /inspected page/);
  assert.equal(sql.prepare('SELECT status FROM runs').get().status, 'AUDITING_REDTEAM');
  assert.equal(sql.prepare('SELECT article_markdown FROM runs').get().article_markdown, null);
  assert.equal((await save(article)).article_saved, true);
  assert.equal(sql.prepare('SELECT status FROM targets').get().status, 'EMBARGOED_UNDER_REVIEW');
  await assert.rejects(publish(), /EMBARGOED_UNDER_REVIEW/);
});

test('recheck stored story against current D1 evidence before locking a PR', async t => {
  const { sql, save, publish } = auditFixture(t);
  await save({ article_markdown: validArticleMd, claims_json: sampleClaims });
  sql.exec("UPDATE runs SET monograph_markdown='CERT-7400-111, p. 9999'");
  await assert.rejects(publish(), /inspected page/);
  sql.exec("UPDATE runs SET monograph_markdown=NULL");
  sql.exec("UPDATE citations SET scan_hosted_path=NULL WHERE id='CERT-7400-111'");
  await assert.rejects(publish(), /heroCertId/);
  assert.equal(sql.prepare("SELECT count(*) n FROM pipeline_meta WHERE key LIKE 'opening_pr_lock:%'").get().n, 0);
});

for (const deferred of [true, false]) test('case PR includes ' + (deferred ? 'saved story after retry' : 'legacy inline story'), async t => {
  const { sql, save, publish } = auditFixture(t, deferred);
  await save(deferred ? { article_markdown: validArticleMd } : {});
  const stored = sql.prepare('SELECT article_markdown FROM runs').get().article_markdown;
  assert.equal(stored, deferred ? validArticleMd : null);
  let treeBody;
  let rejectOnce = deferred;
  const blobs = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    if (rejectOnce) {
      rejectOnce = false;
      return Response.json({ message: 'busy' }, { status: 503 });
    }
    if (path.endsWith('/pulls') && method === 'GET') return Response.json([]);
    if (path.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'base' } });
    if (path.endsWith('/git/commits/base')) return Response.json({ tree: { sha: 'baseTree' } });
    if (path.includes('/contents/')) {
      const data = path.endsWith('open-questions.json') ? { targets: [{ target_id: 'TGT-017' }] } : {};
      return Response.json({ content: Buffer.from(JSON.stringify(data)).toString('base64') });
    }
    if (path.endsWith('/git/blobs')) {
      const { content, encoding } = JSON.parse(init.body);
      blobs.push(Buffer.from(content, encoding).toString('utf8'));
      return Response.json({ sha: 'blobsha' });
    }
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

  if (deferred) await assert.rejects(publish(), /503/);
  const res = await publish(deferred ? {} : { article_markdown: validArticleMd });
  assert.ok(blobs.includes(validArticleMd));
  assert.equal(res.pr_number, 171);
  assert.ok(treeBody.tree.some((entry) => entry.path === 'src/content/articles/hootenanny.md'));
});

test('certification enforces independence and rejects review labels without verdicts', async t => {
  const { sql, save } = auditFixture(t);
  const claims = structuredClone(sampleClaims);
  claims.claims[0].review_status = 'independently_agent_reviewed';
  await assert.rejects(save({ claims_json: claims }), /uncontested/);
  sql.exec("UPDATE runs SET proposer_agent=' JUDGE '");
  await assert.rejects(save({ allow_same_agent: true }), /independence/);
  assert.equal(sql.prepare('SELECT status FROM runs').get().status, 'AUDITING_REDTEAM');
});
