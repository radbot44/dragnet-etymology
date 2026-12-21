import assert from 'node:assert/strict';
import test from 'node:test';
import { researchCatalog } from '../src/lib/researchCatalog.ts';
import { previewPackKey } from '../src/lib/referencePreview.ts';
import { pageWindow, searchIndex, readFilters } from '../src/lib/researchSearch.ts';
import { results, pager, preview } from '../src/lib/researchViews.ts';
import { quotation } from '../src/lib/archivalEvidence.ts';
import { getPublishedSlipEntries } from '../src/lib/slips.ts';
import { getAllCitations } from '../src/lib/ledgers.ts';
import { getAllClaims } from '../src/lib/claims.ts';

const { rows, packs } = researchCatalog();
const find = (id) => packs.get(previewPackKey(id.toLowerCase()))[id];
const claims = searchIndex(rows.claims);
const citations = searchIndex(rows.citations);
const read = (q) => readFilters(new URLSearchParams(q));

test('indexes contain every published case and slip record exactly once, with reciprocal direct links', () => {
  const slips = getPublishedSlipEntries();
  const sources = [...getAllCitations(), ...slips.flatMap((s) => s.citations)];
  const propositions = [
    ...getAllClaims({ includeNonActive: false }),
    ...slips.flatMap((s) => s.claims).filter((c) => c.lifecycle_status === 'active'),
  ];
  for (const [records, expected] of [
    [rows.citations, sources],
    [rows.claims, propositions],
  ]) {
    assert.equal(records.length, expected.length);
    assert.deepEqual(new Set(records.map((r) => r.id)), new Set(expected.map((r) => r.id)));
    for (const r of records) {
      const result = find(r.id);
      assert.equal(result.id, r.id);
      assert.equal(result.links.length, r.count);
      for (const { id, role } of result.links)
        assert.ok(find(id).links.some((l) => l.id === r.id && l.role === role));
    }
  }
});

test('linked searches preserve the actual evidence boundaries and legacy URL aliases', () => {
  const id = 'CERT-1100-207';
  const claim = 'CLM-1100-006';
  const linked = claims(read('case=gimmick&evidence=' + id));
  assert.deepEqual(
    linked.map((r) => r.id).sort(),
    find(id)
      .links.map((l) => l.id)
      .sort(),
  );
  assert.ok(linked.some((r) => r.id === claim));
  assert.ok(claims(read('headword=Gimmick&class=documentary&assess=supported')).some((r) => r.id === claim));
  assert.equal(citations({ ref: claim }).length, find(claim).links.length);
  assert.ok(
    citations(read('headword=gimmick&start=1914&end=1914&ver=agent_verified&scan=1')).some((r) => r.id === id),
  );
  assert.deepEqual(
    citations({ q: id.toLowerCase() }).map((r) => r.id),
    [id],
  );
  assert.ok(claims({ q: find(claim).statement }).some((r) => r.id === claim));
  assert.ok(citations({ quick: 'slip', q: 'spaghetti sauce' }).length);
  assert.ok(claims({ quick: 'slip', q: 'spaghetti sauce' }).length);
  assert.ok(claims({ quick: 'open' }).every((r) => !['supported', 'contradicted'].includes(r.status)));
  assert.ok(claims({ quick: 'earlier' }).every((r) => r.status === 'supported' && r.type === 'antedating'));
});

test('pages have bounded sizes and functional static links', () => {
  assert.equal(pageWindow(300, 2, 'table').start, 25);
  assert.equal(pageWindow(48, 990).page, 5);
  assert.equal(pageWindow(0, 0).page, 1);
  assert.match(pager('claims', pageWindow(56, 2)), /href="\/claims\/page\/3\//);
  assert.match(pager('claims', pageWindow(56, 2)), /href="\/claims\/"/);
  assert.match(results([]), /No matching/);
});

test('matched text stays visible and escaped even late in a long quotation', () => {
  const c = {
    verbatim_quote: 'intro '.repeat(100) + 'a <script>hoOt-nanny</script> here',
    attested_form: 'hootnanny',
  };
  const excerpt = quotation(c, 85).html;
  assert.match(excerpt, /… .*&lt;script&gt;<mark>hoOt-nanny<\/mark>/);
  assert.ok(excerpt.length < 140);
  const dangerous = { ...find('CERT-1100-207'), word: '<img onerror=1>', quote: c.verbatim_quote };
  assert.doesNotMatch(results([dangerous]) + preview(dangerous), /<script>|<img onerror/);
  assert.match(results([dangerous]), /\?thumb=1/);
});
