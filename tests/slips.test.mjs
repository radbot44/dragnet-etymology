import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.ts';
import { validateSlips } from '../scripts/validate-slips.mjs';
import { validateClaims } from '../scripts/validate-claims.mjs';
import { validateSite } from '../scripts/validate-site.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeStaticAssetsFetcher() {
  return {
    async fetch(input) {
      const u = new URL(typeof input === 'string' ? input : input.url);
      if (u.pathname === '/previews/slip/') {
        // Exercise the real layout slots without requiring a preceding Astro build.
        const layout = fs.readFileSync(path.join(ROOT, 'src/pages/previews/slip.astro'), 'utf8');
        return new Response(layout.replace('script is:inline', 'script'));
      }
      const cleanPath = u.pathname === '/404.html' ? 'public/data/open-questions.json' : `public${u.pathname}`;
      const diskPath = path.join(ROOT, cleanPath);
      if (u.pathname === '/404.html') {
        return new Response('<html><body>404 Not Found</body></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      if (!fs.existsSync(diskPath) || fs.statSync(diskPath).isDirectory()) {
        return new Response('Static asset passthrough: ' + u.pathname, { status: 200 });
      }
      const ext = path.extname(diskPath);
      const ct = ext === '.json' ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8';
      return new Response(fs.readFileSync(diskPath), {
        status: 200,
        headers: { 'Content-Type': ct, ETag: '"fixture-etag-1"' },
      });
    },
  };
}

test('slip packs, virtual claim ledgers, R2 scan manifests, and site build gate pass 100%', () => {
  const slipRes = validateSlips({ rootDir: ROOT, checkCatalog: true });
  assert.equal(slipRes.ok, true, slipRes.errors.join('\n'));
  assert.ok(slipRes.stats.packs >= 1);
  assert.ok(slipRes.stats.publishedSlips >= 15);
  assert.ok(slipRes.stats.stagedCandidates >= 3);
  assert.ok(slipRes.stats.slipHostedScans >= slipRes.stats.publishedSlips);

  const expectedCaseCount = fs
    .readdirSync(path.join(ROOT, 'src', 'content', 'cases'))
    .filter((f) => f.endsWith('.md')).length;

  const claimRes = validateClaims({ rootDir: ROOT, requireAllCases: true });
  assert.equal(claimRes.ok, true, claimRes.errors.join('\n'));
  assert.equal(claimRes.stats.claimLedgers, expectedCaseCount);
  assert.ok(claimRes.stats.claimLedgers >= 90);
  assert.equal(claimRes.stats.slipLedgers, slipRes.stats.publishedSlips);
  assert.ok(claimRes.stats.totalClaims >= 893 + 23);

  const siteRes = validateSite(ROOT);
  assert.equal(siteRes.ok, true, siteRes.errors.join('\n'));
  assert.equal(siteRes.stats.publishedSlips, slipRes.stats.publishedSlips);
});

test('Worker Edge SSR renders /slips/<slug>/, /citations/cert-20xxx/, and /claims/clm-20xxx/ from a shared layout', async () => {
  const ASSETS = makeStaticAssetsFetcher();
  const env = { ASSETS, SITE_ORIGIN: 'https://dragnet.callahan.here' };

  // 1. /slips/sweet-talk/ permalink
  const slipResp = await worker.fetch(new Request('https://dragnet.callahan.here/slips/sweet-talk/'), env, {});
  assert.equal(slipResp.status, 200);
  const slipHtml = await slipResp.text();
  assert.match(slipHtml, /<link rel="canonical" href="https:\/\/dragnet\.callahan\.here\/slips\/sweet-talk\/"/);
  assert.ok(slipHtml.includes('SLIP-20010'));
  assert.ok(slipHtml.includes('href="/citations/cert-20010-101/"'));
  assert.ok(slipHtml.includes('href="/claims/clm-20010-001/"'));
  assert.ok(slipHtml.includes('80 calendar years'));
  assert.ok(slipHtml.includes('The Evening Argus'));
  assert.ok(slipHtml.includes('Box 1 (Word or phrase): sweet talk, noun'));

  // 2. /citations/cert-20009-101/ child citation permalink (O(1) pack-20000 resolution)
  const certResp = await worker.fetch(new Request('https://dragnet.callahan.here/citations/cert-20009-101/'), env, {});
  assert.equal(certResp.status, 200);
  const certHtml = await certResp.text();
  assert.ok(certHtml.includes('househusbands'));
  assert.ok(certHtml.includes('San Andreas Independent'));

  // These pages share the viewer and
  // keep the WebP link usable without JavaScript.
  for (const html of [slipHtml, certHtml]) {
    assert.match(html, /<script type="module" src="\/scan-viewer\.js">/);
    assert.match(html, /<link rel="stylesheet" href="\/scan-viewer\.css"/);
    assert.match(html, /<a class="plate-link" href="(\/scans\/[^"]+\.webp)" aria-haspopup="dialog"[^>]*>\s*<img src="\1"/);
    assert.doesNotMatch(html, /<a href="https?:[^"]+" aria-haspopup="dialog"/);
  }

  // 3. /claims/clm-20000-001/ child claim permalink (O(1) pack-20000 resolution)
  const clmResp = await worker.fetch(new Request('https://dragnet.callahan.here/claims/clm-20000-001/'), env, {});
  assert.equal(clmResp.status, 200);
  const clmHtml = await clmResp.text();
  assert.ok(clmHtml.includes('CLM-20000-001'));
  assert.ok(clmHtml.includes('45 calendar years'));
  assert.ok(clmHtml.includes('REV-20000-001-01'));

  for (const html of [slipHtml, certHtml, clmHtml]) {
    assert.match(html, /<InlineReferencePreview \/>/);
    assert.doesNotMatch(html, /<template id="slip-/);
  }
  assert.match(certHtml, /href="\/claims\/clm-20009-001\/"/);
  assert.match(clmHtml, /id="supporting-evidence"/);
  assert.match(clmHtml, /href="\/citations\/cert-20000-101\/"/);

  // 4. Case citations < 20000 pass straight through to static ASSETS without interception
  const caseCertResp = await worker.fetch(new Request('https://dragnet.callahan.here/citations/cert-10800-107/'), env, {});
  assert.equal(await caseCertResp.text(), 'Static asset passthrough: /citations/cert-10800-107/');

  // 5. Public REST endpoint GET /api/v1/slips?authority=oed&min_years=20
  const apiResp = await worker.fetch(
    new Request('https://dragnet.callahan.here/api/v1/slips?authority=oed&min_years=20'),
    env,
    {}
  );
  assert.equal(apiResp.status, 200);
  const apiJson = await apiResp.json();
  assert.ok(apiJson.matched > 0);
  assert.equal(apiJson.slips.length, Math.min(apiJson.matched, 50));
  for (const [i, slip] of apiJson.slips.entries()) {
    assert.ok(slip.oed_yrs > 0 && slip.best_yrs >= 20, `Unexpected match: ${slip.slug}`);
    if (i > 0) assert.ok(apiJson.slips[i - 1].best_yrs >= slip.best_yrs, 'Largest advances should come first');
  }

  // Look up a known slip by citation, without assuming it leads the growing catalog.
  const knownResp = await worker.fetch(
    new Request('https://dragnet.callahan.here/api/v1/slips?q=CERT-20010-101&authority=oed&min_years=20'),
    env,
    {}
  );
  assert.equal(knownResp.status, 200);
  const known = await knownResp.json();
  assert.equal(known.matched, 1);
  assert.deepEqual(known.slips.map((slip) => slip.slug), ['sweet-talk']);

  // 6. Unknown slip returns 404
  const nfResp = await worker.fetch(new Request('https://dragnet.callahan.here/slips/nonexistent-ghost-word/'), env, {});
  assert.equal(nfResp.status, 404);
});

test('upload_proof_scan accepts block-sharded slips/pack-20000 namespace', async () => {
  const bytes = Buffer.from('RIFF0000WEBPslipPackPlate');
  const objects = new Map();
  const SCANS = {
    head: (k) => objects.get(k),
    put: (k, d, meta) => objects.set(k, { size: d.length, ...meta }),
  };
  const req = new Request('https://dragnet.tch.one/mcp', {
    method: 'POST',
    headers: { Authorization: 'Bearer fixture', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'upload_proof_scan',
        arguments: {
          case_slug: 'slips/pack-20000',
          cert_id: 'CERT-20000-101',
          publication_year: 1881,
          image_base64: bytes.toString('base64'),
        },
      },
    }),
  });
  const resp = await worker.fetch(req, { DRAGNET_API_KEY: 'fixture', SCANS }, {});
  const { result } = await resp.json();
  assert.ok(!result.isError);
  const parsed = JSON.parse(result.content[0].text);
  assert.ok(parsed.hosted_path.startsWith('/scans/slips/pack-20000/CERT-20000-101.'));
  assert.ok(parsed.hosted_path.endsWith('.webp'));
});
