import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from './index.ts';

async function call(name, args, env) {
  const request = new Request('https://example.test/mcp', {
    method: 'POST',
    headers: { Authorization: 'Bearer fixture', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'tools/call', params: { name, arguments: args } }),
  });
  const response = await worker.fetch(request, { DRAGNET_API_KEY: 'fixture', ...env }, {});
  const { result } = await response.json();
  if (result.isError) throw new Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test('scan upload preserves the published plate, its URL and retry semantics', async () => {
  const bytes = Buffer.from('RIFF0000WEBPoriginal');
  const legacyKey = 'scans/test/CERT-100-001.webp';
  const objects = new Map([[legacyKey, {
    size: bytes.length, customMetadata: { sha256: createHash('sha256').update(bytes).digest('hex') },
  }]]);
  let writes = 0;
  const SCANS = {
    head: key => objects.get(key),
    put(key, bytes, metadata) {
      writes++;
      objects.set(key, { size: bytes.length, ...metadata });
    },
  };
  const upload = bytes => call('upload_proof_scan', {
    case_slug: 'test', cert_id: 'CERT-100-001', publication_year: 1900,
    image_base64: bytes.toString('base64'),
  }, { SCANS });
  assert.equal((await upload(bytes)).hosted_path, '/' + legacyKey);
  const corrected = Buffer.from('RIFF0000WEBPcorrected');
  const plate = await upload(corrected);
  assert.equal(plate.hosted_path, '/scans/test/CERT-100-001.' + plate.sha256 + '.webp');
  assert.deepEqual(await upload(corrected), plate);
  assert.equal((await upload(bytes)).hosted_path, '/' + legacyKey);
  assert.equal(writes, 1);
});

function publicationFixture() {
  let recorded = 0;
  let pinnedCommit;
  const run = {
    run_id: 'R100', slug: 'test', target_id: 'T1', block_number: 100, headword: 'test',
    proposer_agent: 'writer', redteam_agent: 'reviewer',
    status: 'STAGE_B_PACK_READY', case_markdown: '---\nledgerSlug: test\nauthorCitation: Last, First\n---\n',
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
          return { target_id: 'T1' };
        },
        all: () => ({ results: [{ id: 'CERT-100-001', record_json: '{}' }] }),
        run: () => ({ meta: { changes: 1 } }),
      };
    },
    batch() { recorded++; run.status = 'PR_OPENED'; },
  };
  return {
    publish: () => call('open_case_pull_request', { run_id: 'R100' }, { DB, GITHUB_PAT: 'fixture' }),
    recorded: () => recorded,
  };
}

test('retry reconciles the existing PR and leaves reviewer edits intact', async t => {
  const fixture = publicationFixture();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.method ?? 'GET', 'GET');
    const path = new URL(url).pathname;
    if (path.endsWith('/files')) return Response.json([{ filename: 'case.md' }]);
    assert.ok(path.endsWith('/pulls'));
    return Response.json([{ head: { repo: { full_name: 'radbot44/dragnet-etymology' } },
      state: 'open', number: 12, html_url: 'https://example.test/12', draft: true }]);
  });
  const first = await fixture.publish();
  assert.equal(first.pr_number, 12);
  assert.deepEqual(first.committed_files, ['case.md']);
  assert.deepEqual(await fixture.publish(), first);
  assert.equal(fixture.recorded(), 1);
});

test('registry read failure stops publication before any GitHub write', async t => {
  const fixture = publicationFixture();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.method ?? 'GET', 'GET');
    const path = new URL(url).pathname;
    if (path.endsWith('/pulls')) return Response.json([]);
    if (path.includes('/git/ref/')) return Response.json({ object: { sha: 'base' } });
    if (path.includes('/git/commits/')) return Response.json({ tree: { sha: 'tree' } });
    assert.ok(path.endsWith('open-questions.json'));
    return Response.json({ message: 'temporary error' }, { status: 503 });
  });
  await assert.rejects(fixture.publish(), /HTTP 503/);
  assert.equal(fixture.recorded(), 0);
});

test('publish resumes the pinned branch after a temporary PR creation failure', async t => {
  const fixture = publicationFixture();
  let branch;
  let attempts = 0;
  let commits = 0;
  const pulls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    const method = init.method ?? 'GET';
    assert.notEqual(method, 'PATCH');
    if (path.endsWith('/pulls') && method === 'GET') return Response.json(pulls);
    if (path.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'base' } });
    if (path.endsWith('/git/commits/base')) return Response.json({ tree: { sha: 'baseTree' } });
    if (path.includes('/contents/')) {
      const data = path.endsWith('open-questions.json') ? { targets: [{ target_id: 'T1' }] } : {};
      return Response.json({ content: Buffer.from(JSON.stringify(data)).toString('base64') });
    }
    if (path.endsWith('/git/blobs') || path.endsWith('/git/trees')) return Response.json({ sha: 'object' });
    if (path.endsWith('/git/commits')) return Response.json({ sha: 'commit' + ++commits });
    if (path.endsWith('/git/refs')) {
      if (branch) return Response.json({ message: 'already exists' }, { status: 422 });
      branch = JSON.parse(init.body).sha;
      return Response.json({ object: { sha: branch } });
    }
    if (path.endsWith('/git/ref/heads/case/100-test')) return Response.json({ object: { sha: branch } });
    if (path.endsWith('/pulls') && method === 'POST') {
      if (++attempts === 1) return Response.json({ message: 'unavailable' }, { status: 503 });
      assert.equal(JSON.parse(init.body).draft, true);
      return Response.json({ html_url: 'https://example.test/13', number: 13, draft: true });
    }
    assert.fail('Unexpected fixture request ' + method + ' ' + path);
  });
  await assert.rejects(fixture.publish(), /HTTP 503/);
  assert.equal(fixture.recorded(), 0);
  const result = await fixture.publish();
  assert.equal(result.pr_number, 13);
  assert.equal(branch, 'commit1');
  assert.equal(fixture.recorded(), 1);
});

test('off-board publish leaves open-questions.json untouched', async t => {
  let pinnedCommit;
  let treeBody;
  const run = {
    run_id: 'RUN-8500-sleazy', slug: 'sleazy', target_id: 'TGT-167', block_number: 8500, headword: 'sleazy',
    proposer_agent: 'writer', redteam_agent: 'reviewer',
    status: 'STAGE_B_PACK_READY', case_markdown: '---\nledgerSlug: sleazy\nauthorCitation: Last, First\n---\n',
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
          return { target_id: 'TGT-167', priority_band: 'OFF_BOARD', status: 'STAGE_B_PACK_READY' };
        },
        all: () => ({ results: [{ id: 'CERT-8500-101', record_json: '{}' }] }),
        run: () => ({ meta: { changes: 1 } }),
      };
    },
    batch() { run.status = 'PR_OPENED'; },
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    if (path.endsWith('/pulls') && method === 'GET') return Response.json([]);
    if (path.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'base' } });
    if (path.endsWith('/git/commits/base')) return Response.json({ tree: { sha: 'baseTree' } });
    if (path.includes('/contents/')) {
      const data = path.endsWith('open-questions.json') ? { targets: [{ target_id: 'TGT-001' }] } : {};
      return Response.json({ content: Buffer.from(JSON.stringify(data)).toString('base64') });
    }
    if (path.endsWith('/git/blobs')) return Response.json({ sha: 'blobsha' });
    if (path.endsWith('/git/trees')) {
      treeBody = JSON.parse(init.body);
      return Response.json({ sha: 'treesha' });
    }
    if (path.endsWith('/git/commits')) return Response.json({ sha: 'commit1' });
    if (path.endsWith('/git/refs')) return Response.json({ object: { sha: 'commit1' } });
    if (path.endsWith('/pulls') && method === 'POST') return Response.json({ html_url: 'https://example.test/59', number: 59, draft: true });
    assert.fail('Unexpected request ' + method + ' ' + path);
  });
  const res = await call('open_case_pull_request', { run_id: 'RUN-8500-sleazy' }, { DB, GITHUB_PAT: 'fixture' });
  assert.equal(res.pr_number, 59);
  assert.ok(!res.committed_files.includes('public/data/open-questions.json'));
  assert.ok(!treeBody.tree.some(entry => entry.path === 'public/data/open-questions.json'));
});

test('upload_proof_scan accepts 5-digit block cert_id (e.g. CERT-10300-107)', async () => {
  const bytes = Buffer.from('RIFF0000WEBPfiveDigitBlock');
  const objects = new Map();
  const SCANS = {
    head: key => objects.get(key),
    put(key, data, metadata) {
      objects.set(key, { size: data.length, ...metadata });
    },
  };
  const plate = await call('upload_proof_scan', {
    case_slug: 'stash',
    cert_id: 'CERT-10300-107',
    publication_year: 1900,
    image_base64: bytes.toString('base64'),
  }, { SCANS });
  assert.equal(plate.hosted_path, '/scans/stash/CERT-10300-107.' + plate.sha256 + '.webp');
  assert.equal(plate.bytes, bytes.length);
});

for (const kind of ['citation','claim']) test(kind + ' editorial PR checks the exact branch and file and retries safely', async t => {
  const batch = kind === 'claim' ? 'claims-test' : 'sample';
  const commit = 'a'.repeat(40);
  const args = { batch, commit, flags: [kind === 'claim' ? 'CLM-1100-006' : 'CERT-1100-101'] };
  const open = () => call('open_' + kind + '_editorial_pull_request', args, { GITHUB_PAT: 'fixture' });
  const prs = [];
  const diff = { commits: [{sha: commit}], files: [{filename: 'public/ledgers/sample.json', status: 'added'}] };
  t.mock.method(globalThis,'fetch',async (url, init) => {
    const route = new URL(url).pathname;
    if (route.includes('/compare/')) return Response.json(diff);
    assert.ok(route.endsWith('/pulls'));
    if (init.method !== 'POST') return Response.json(prs);
    const data = JSON.parse(init.body);
    assert.equal(data.draft, true);
    assert.equal(data.head,'codex/' + kind + '-editorial-' + batch);
    assert.equal(data.base,'main');
    const pr = { state: 'open', html_url: 'https://example.org/pr/23', head: { sha: commit, repo: { full_name: 'radbot44/dragnet-etymology' } } };
    prs.push(pr);
    return Response.json(pr);
  });
  await assert.rejects(open, /matching editorial commit/);
  diff.files[0].filename = 'src/data/' + kind + '-editorial/' + batch + '.json';
  await assert.rejects(call('open_' + kind + '_editorial_pull_request', {
    ...args, flags:[kind === 'claim' ? 'CERT-1100-101' : 'CLM-1100-006'],
  }, { GITHUB_PAT: 'fixture' }), /Invalid editorial draft/);
  assert.equal((await open()).pr_url,'https://example.org/pr/23');
  assert.equal((await open()).pr_url,'https://example.org/pr/23');
  assert.equal(prs.length,1);
});
