import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.ts';
import { formats, witnesses } from '../src/lib/slipEvidence.ts';
import { esc, renderWitnesses } from '../src/lib/slipPresentation.ts';
import { relatedSlips } from '../src/lib/relatedSlips.ts';
import { comparisonLabel, selectSlips } from '../src/lib/slipExplorer.ts';
import { checkSlipResearch, validateSlips } from '../scripts/validate-slips.mjs';
import { canonicalJson, sha256Hex, validateClaims } from '../scripts/validate-claims.mjs';
import { validateSite } from '../scripts/validate-site.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/slips/catalog.min.json'), 'utf8'));
const bySlug = slug => catalog.slips.find(row => row.slug === slug);

test('intake binds dated comparisons to the specific entry, witness and independent review', () => {
  const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/slips/packs/pack-20400.json'), 'utf8'));
  const original = pack.entries.find(e => e.slug === 'wrist-watch');
  original.citations[0].source_check = {
    url: original.citations[0].source_url, locator:'p. 2', locator_kind:'page',
    printed_year:1888, excerpt:'now wear wrist watches.',
  };
  assert.match(checkSlipResearch(original, { submission: true }).join(' '), /review_checks.comparison/);
  for (const review of original.claims[0].reviews) {
    review.slip_context_fingerprint_at_review = sha256Hex(canonicalJson([
      original.headword, original.pos, original.sense_gloss, original.prior_art_baselines,
      original.citations, original.claims[0].revision_history.at(-1),
    ]));
    review.review_checks = { comparison: {
      citation: original.claims[0].antedating_baseline.advancing_citation_ref,
      witness_pos: 'noun', baseline_pos: 'noun', witness_sense: 'wristwatch', baseline_sense: 'wristwatch',
      basis: 'The fashion item describes a watch worn on the wrist.',
    } };
  }
  assert.deepEqual(checkSlipResearch(original, { submission: true }), []);
  const rejects = (change, reason) => {
    const e = structuredClone(original);
    const c = e.claims[0];
    change(e, c, c.antedating_baseline, c.reviews.at(-1));
    assert.match(checkSlipResearch(e, { submission: true }).join(' '), reason);
  };
  rejects(e => { delete e.citations[0].source_check; }, /supply source_check/);
  rejects(e => { e.citations[0].masthead_date_verified = 'false'; }, /JSON boolean/);
  rejects(e => { e.prior_art_baselines.mw.baseline_date = 'unindexed'; }, /comparison disagrees/);
  rejects(e => { e.pos = 'adjective'; }, /slip part of speech/);
  rejects(e => { e.prior_art_baselines.mw.url = 'https://www.oed.com/dictionary/wrist-watch_n'; }, /named dictionary/);
  rejects(e => { e.prior_art_baselines.mw.url = 'https://www.merriam-webster.com/dictionary/soundex'; }, /supplied entry/);
  rejects((e,c,b) => { b.attested_date = '1850-01-01'; }, /cited witness/);
  rejects(e => { e.citations[0].publication_year = 1900; }, /publication year/);
  rejects(e => { e.citations[0].verbatim_quote = 'An unrelated passage.'; }, /attested form/);
  rejects((e,c,b) => { b.computed_advance_display = '8 years and 2 months'; }, /calculated advance/);
  rejects((e,c,b) => { b.entry_and_sense = 'wrong sense'; }, /exact entry/);
  rejects((e,c,b) => { b.comparison_kind = 'earliest_in_search_scope'; }, /scope-only/);
  rejects((e,c,b,r) => { r.reviewer_id = c.revision_history.at(-1).author; }, /independent review/);
  rejects((e,c,b,r) => { r.recommendation = 'revise'; }, /independent review/);
  rejects((e,c,b,r) => { r.review_scopes = ['structural']; }, /independent review/);
  rejects((e,c,b,r) => { delete r.prompt_version; }, /independent review/);
  rejects((e,c) => { delete c.revision_history.at(-1).model_version; }, /proposer/);
  rejects(e => { e.sense_gloss = 'A different interpretation.'; }, /context fingerprint/);
  rejects((e,c,b) => {
    c.type = 'attestation';
    b.comparison_kind = 'earliest_in_search_scope';
    b.baseline_date = '1900';
    e.sense_gloss = 'Antedates the dictionary by 12 years.';
  }, /unsubstantiated advance/);
});

test('corrected slips distinguish dated senses from other uses and preserve the newspaper wording', () => {
  assert.equal(bySlug('wrist-watch').mw_yrs, 8);
  assert.equal(bySlug('wrist-watch').oed_yrs, null);
  assert.match(bySlug('outtake').quote, /under these conditions, two of these small intakes/);
  assert.match(bySlug('shin-guard').quote, /^but as /);
  assert.doesNotMatch(bySlug('peace-advocacy').quote, /place\.$/);
  for (const slug of ['egg-cream', 'fuss-budget', 'sound-effect', 'electric-chair', 'ground-rule']) {
    assert.deepEqual(bySlug(slug).comparisons, []);
  }
});

test('catalog comparisons follow the named source and the scope of each active claim', () => {
  const library = bySlug('library-card');
  assert.equal(library.oed_base, null);
  assert.equal(library.oed_yrs, null);
  assert.deepEqual(comparisonLabel(library.comparisons[0]), { source: 'Dictionary.com', span: '84 years earlier' });
  assert.equal(bySlug('enamelware').mw_yrs, 8);
  assert.equal(bySlug('enamelware').oed_yrs, null);
  assert.equal(bySlug('taffy-apple').oed_yrs, 54);
  assert.equal(bySlug('touchback').comparisons[0].group, 'both');
  assert.equal(bySlug('ground-rule').best_yrs, 0);
  assert.deepEqual(bySlug('ground-rule').comparisons, []);
  assert.equal(comparisonLabel(bySlug('double-spaced').comparisons[0]).span, 'About 39 years earlier');
  const [mw, oed] = bySlug('pint-sized').comparisons;
  assert.notEqual(mw.citation_id, oed.citation_id);
  assert.equal(comparisonLabel(oed).span, '1 year earlier');
});

test('explorer filters agree with the catalog totals and include joint and separate dictionary claims', () => {
  const index = catalog.slips.map(s => ({
    slug: s.slug, word: s.hw, text: [s.hw, s.pub, s.quote, s.cert].join(' ').toLowerCase(),
    date: s.date, pos: s.pos, years: s.best_yrs, number: s.n, groups: s.comparisons.map(c => c.group),
  }));
  const find = options => selectSlips(index, { q: '', pos: '', auth: '', minYrs: 0, sort: 'advance', ...options }).map(item => item.slug);
  assert.deepEqual(find({}), catalog.slips.map(s => s.slug));
  assert.equal(find({ auth: 'oed' }).length, catalog.counts.oed_antedatings);
  assert.equal(find({ auth: 'mw' }).length, catalog.counts.mw_antedatings);
  const both = find({ auth: 'both' });
  assert.ok(both.includes('touchback') && both.includes('pint-sized'));
  assert.ok(find({ auth: 'attestation' }).includes('ground-rule'));
  assert.deepEqual(find({ auth: 'attestation', minYrs: 1 }), []);
  assert.deepEqual(find({ q: '  CARD   library ', auth: 'other', pos: 'noun', minYrs: 50 }), ['library-card']);
  assert.deepEqual(find({ q: 'CERT-20216-101 clipper' }), ['sacrifice-fly']);
  assert.equal(find({ sort: 'number' })[0], index.reduce((a, b) => a.number < b.number ? a : b).slug);
});

test('every published slip renders its original quotations and scopes exports to the right witness', () => {
  const entries = new Map();
  const folder = path.join(ROOT, 'public/slips/packs');
  for (const file of fs.readdirSync(folder).filter(f => f.endsWith('.json'))) {
    for (const entry of JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')).entries) {
      if (entry.status === 'published_slip') entries.set(entry.slug, entry);
    }
  }
  for (const row of catalog.slips) {
    const entry = entries.get(row.slug);
    const records = witnesses(entry, row);
    const html = renderWitnesses(entry, row, 'https://dragnet.callahan.here');
    assert.equal(records.length, entry.citations.length);
    assert.equal(records.flatMap(w => w.comparisons).length, row.comparisons.length, row.slug);
    const quotes = [...html.matchAll(/<span data-text="quotation">([\s\S]*?)<\/span>/g)];
    assert.deepEqual(quotes.map(m => m[1].replace(/<\/?mark>/g, '')),
      records.map(w => esc(w.citation.verbatim_quote)), row.slug);
    assert.ok(!html.includes('undefined'), row.slug);
    for (const w of records) {
      const url = 'https://dragnet.callahan.here/slips/' + row.slug + '/' +
        (records.length > 1 ? '#' + w.citation.slug : '');
      const { quotation, submission, bibtex } = formats(entry, w, url);
      assert.equal(quotation, w.citation.verbatim_quote);
      assert.ok(bibtex.includes(w.citation.id));
      assert.ok(html.includes('id="' + w.citation.slug + '"'));
      assert.ok(html.includes(esc(bibtex)), row.slug);
      if (w.citation.record_type !== 'attestation') {
        assert.equal(submission, '');
        continue;
      }
      assert.ok(submission.includes(w.citation.verbatim_quote));
      for (const comparison of row.comparisons) {
        const claim = entry.claims.find(c => c.id === comparison.claim_id);
        assert.equal(submission.includes(claim.id), claim.antedating_baseline.advancing_citation_ref === w.citation.id, row.slug);
      }
      if (!w.comparisons.length) {
        assert.match(submission, /No earlier date established/);
        assert.doesNotMatch(submission, /baseline 1900|antedated by/);
      }
    }
  }
});

test('standalone slips separate senses, historical reviews and contextual evidence', async () => {
  const env = { ASSETS: makeStaticAssetsFetcher(), SITE_ORIGIN: 'https://dragnet.callahan.here' };
  async function getSlip(slug) {
    const response = await worker.fetch(new Request(env.SITE_ORIGIN + '/slips/' + slug + '/'), env, {});
    assert.equal(response.status, 200);
    return response.text();
  }
  const pint = await getSlip('pint-sized');
  const [jars, manager] = pint.split('<section class="slip-witness-detail"').slice(1);
  assert.match(jars, /fruit jars/);
  assert.match(jars, /1 year earlier/);
  assert.doesNotMatch(jars, /CLM-20008-001/);
  assert.match(manager, /leader of the New York Yankees/);
  assert.match(manager, /2 years earlier/);
  assert.doesNotMatch(manager, /CLM-20008-002/);
  const library = await getSlip('library-card');
  assert.match(library, /<mark>library cards<\/mark>/);
  assert.match(library, /“library cards” appeared in print/);
  const ground = await getSlip('ground-rule');
  assert.match(ground, /Documented in 1837/);
  assert.match(ground, /elementary rules of arithmetic/);
  assert.match(ground, /Historical review · superseded/);
  assert.doesNotMatch(ground, /Comparison needs review/);
  assert.doesNotMatch(ground.split('<details class="w-research">')[0], /53 years|1900/);
  const bistro = await getSlip('bistro');
  assert.equal((bistro.match(/data-format="submission"/g) ?? []).length, 1);
  assert.match(bistro, /Contextual evidence/);
  const row = bySlug('sacrifice-fly');
  const related = relatedSlips(row, catalog.slips);
  assert.equal(new Set(related.map(r => r.slug)).size, 3);
  assert.ok(related.every(r => r.slug !== row.slug && /baseball/i.test(r.gloss)));
});

function makeStaticAssetsFetcher() {
  return {
    async fetch(input) {
      const u = new URL(typeof input === 'string' ? input : input.url);
      if (u.pathname === '/previews/slip/') {
        // Exercise the real layout slots without requiring a preceding Astro build.
        const layout = fs.readFileSync(path.join(ROOT, 'src/pages/previews/slip.astro'), 'utf8');
        const base = fs.readFileSync(path.join(ROOT, 'src/layouts/BaseLayout.astro'), 'utf8');
        const head = layout.match(/<Fragment slot="head">([\s\S]+?)<\/Fragment>/)[1];
        const body = layout.match(/<div class="slip-record">[\s\S]+?<\/div>/)[0];
        return new Response(base.replace(/<slot name="head">.*?<\/slot>/, head)
          .replace('<slot />', body).replace('script is:inline', 'script'));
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
