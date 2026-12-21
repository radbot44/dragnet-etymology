import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { prepare, review, pack, inspect } from '../scripts/editorial.mjs';
import { catalog, publishedCopy } from '../src/lib/citationEditorial.mjs';
import { slipCopyPacks } from '../src/lib/slipCopyPacks.ts';
import { maybeHandleSlipEdgeRoute } from '../worker/slips-edge.ts';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const file = 'public/slips/packs/pack-20000.json';
const bistro = read(file).entries.find(e => e.slug === 'bistro');
const [primary, context] = bistro.citations;
const ad = read('public/ledgers/gimmick.json').citations[0];

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slip-editorial-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const at = name => path.join(root, name);
  const write = (name, value) => {
    fs.mkdirSync(path.dirname(at(name)), { recursive: true });
    fs.writeFileSync(at(name), JSON.stringify(value));
  };
  const slip = { pack_id: 'pack-20000', entries: [structuredClone(bistro)] };
  write(file, slip);
  write('public/ledgers/sample.json', { citations: [ad] });
  write('editorial/assignments/mixed.json', [ad.id, primary.id, context.id]);
  return { root, at, write, slip };
}

test('the desk includes every published slip citation, rejects duplicate IDs and excludes nonpublic entries', t => {
  const desk = catalog('.');
  const packs = 'public/slips/packs';
  for (const name of fs.readdirSync(packs).filter(n => n.endsWith('.json'))) {
    for (const e of read(path.join(packs, name)).entries) {
      if (e.status === 'published_slip') {
        for (const c of e.citations) assert.deepEqual(desk.get(c.id), c);
      }
    }
  }
  const { root, write, slip } = fixture(t);
  for (const status of ['staged_candidate', 'withdrawn']) {
    slip.entries[0].status = status;
    write(file, slip);
    assert.throws(() => prepare(root, 'mixed', root), /Unknown citation/);
  }
  write(file, { entries: [{ status: 'published_slip', citations: [ad] }] });
  assert.throws(() => catalog(root), /Duplicate citation/);
});

test('mixed batches keep source digests independent and serve only current copy on slip permalinks', async t => {
  const { root, at, write, slip } = fixture(t);
  prepare(root, 'mixed', root);
  const sources = read(at('sources.json'));
  assert.equal(sources[1].image_url, 'https://dragnet.callahan.here' + primary.scan.hosted_path);
  assert.equal(sources[2].image_url, null);
  assert.ok(sources[2].record_url.endsWith('/citations/' + context.slug + '/'));
  const draft = read(at('proposals.json'));
  draft.writer = 'Fixture writer';
  const [caseRow, lead, second] = draft.proposals;
  caseRow.decision = lead.decision = second.decision = 'edit';
  caseRow.changes = { short_gloss: 'Case only.' };
  lead.changes = { short_gloss: 'A café in France.', linguistic_note: 'The café is a place.' };
  lead.show_note = true;
  second.changes = { short_gloss: 'The earlier use refers to a person.' };
  write('proposals.json', draft);
  review(root, root);
  const reviews = read(at('reviews.json'));
  for (const r of reviews) Object.assign(r, { reviewer: 'Fixture reviewer', verdict: 'approve', findings: 'Fixture findings.' });
  write('reviews.json', reviews);
  const packet = pack(root, root).file;
  const revised = structuredClone(slip);
  revised.entries[0].citations[0].verbatim_quote = 'Revised transcription.';
  write(file, revised);
  assert.throws(() => inspect(root, packet, true), /changed source/);
  write(file, slip);
  assert.equal(inspect(root, packet, true).edits, 3);
  assert.deepEqual(read(at(file)), slip);
  assert.equal(publishedCopy(root).get(ad.id).short_gloss, 'Case only.');
  function overlays() {
    const assets = slipCopyPacks(root);
    return Object.fromEntries(assets.map(({ params, props }) =>
      ['/previews/' + params.kind + '-copy/' + params.pack + '.json', props.copy]));
  }
  let assets = overlays();
  const key = '/previews/citation-copy/pack-20000.json';
  assert.deepEqual(assets[key], {
    [primary.id]: { ...lead.changes, show_note: true },
    [context.id]: { ...second.changes, show_note: false },
  });
  assert.deepEqual(assets['/previews/claim-copy/pack-20000.json'], {});
  const env = { ASSETS: { async fetch(request) {
    const p = new URL(request.url).pathname;
    if (p === '/slips/packs/pack-20000.json') return Response.json(slip);
    if (p === '/previews/slip/') return new Response('<template id="slip-head"></template><template id="slip-content"></template>');
    return assets[p] ? Response.json(assets[p]) : new Response(null, {status: 404});
  } } };
  async function page(c) {
    const url = new URL('https://example.org/citations/' + c.slug + '/');
    const response = await maybeHandleSlipEdgeRoute(new Request(url), url, env, url.origin);
    assert.equal(response.status, 200);
    return response.text();
  }
  const html = await page(primary);
  assert.ok(html.includes('<p class="deck">A café in France.</p>'));
  assert.ok(html.includes('name="description" content="A café in France.'));
  assert.ok(html.includes('The café is a place.') && html.includes('Archival notes'));
  assert.ok(html.includes('/slips/packs/pack-20000.json'));
  assert.ok(!html.includes('Fixture findings.'));
  assert.ok((await page(context)).includes(second.changes.short_gloss));
  // After publication the same correction retires just its own overlay.
  write(file, revised);
  t.mock.method(console, 'warn', () => {});
  assert.equal(inspect(root, packet).exists, true);
  assets = overlays();
  assert.deepEqual(Object.keys(assets[key]), [context.id]);
  assert.ok(!(await page(primary)).includes(lead.changes.short_gloss));
  delete assets[key];
  assert.ok(!(await page(context)).includes(second.changes.short_gloss));
});
