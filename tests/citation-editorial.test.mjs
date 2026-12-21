import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { prepare, review, pack, inspect } from '../scripts/citation-editorial.mjs';
import { loadEditorial, validatePacket, roster } from '../src/lib/citationEditorial.mjs';
import { renderCitation } from '../src/lib/citationRecord.ts';
import { articleStories } from '../src/lib/featuredStories.ts';

const root = path.resolve(import.meta.dirname, '..');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const ledger = word => read(path.join(root, 'public/ledgers', word + '.json')).citations;
const ad = ledger('gimmick').find(c => c.id === 'CERT-1100-207');
const rejected = ledger('hootenanny').find(c => c.id === 'CERT-7400-418');
const story = articleStories.find(s => s.citation === ad.id);
const options = { links: [], url: 'https://example.org/citations/' + ad.slug + '/' };

test('reader preserves the quotation and raw notes, separates reviewed copy and uses safe scan views', () => {
  const view = renderCitation(ad, { ...options, excerpt: story.excerpt, editorial: {
    show_note: true, short_gloss: 'Read the ad.', linguistic_note: 'The two prices differ by $40.',
  } });
  assert.match(view, /data-layout="excerpt"/);
  assert.ok(view.includes('What the page shows') && view.includes('The two prices differ by $40.'));
  assert.ok(view.includes('Read the ad.') && view.includes('Archival notes'));
  assert.equal(view.match(/<blockquote>(.*?)<\/blockquote>/s)[1].replace(/<\/?mark>/g, ''), ad.verbatim_quote);
  for (const anchor of ['scan','transcription','claims-using-evidence']) assert.ok(view.includes('id="' + anchor + '"'));
  const plain = renderCitation({ ...ad, short_gloss: '<script>unsafe</script>' }, options);
  assert.match(plain, /data-layout="full"/);
  assert.doesNotMatch(plain, /<script>|What the page shows/);
  const external = renderCitation(rejected, options);
  assert.match(external, /Rejected lead/);
  assert.ok(external.includes('1907') && external.includes('1964') && external.includes(rejected.source_url));
  assert.doesNotMatch(external, /<img|plate-link/);
});

test('Wave 1 is a fixed roster of real case citations', () => {
  const ids = roster(root,'wave-1');
  const all = new Set(fs.readdirSync(path.join(root,'public/ledgers')).filter(n => n.endsWith('.json'))
    .flatMap(name => ledger(name.slice(0,-5)).map(c => c.id)));
  assert.equal(ids.length, 126);
  assert.ok(ids.every(id => all.has(id)));
});

test('prepare, review, pack and stage isolate edits and reject unsafe, stale or incomplete deliveries', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'citation-editorial-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = name => path.join(tmp,name);
  const write = (name,data) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name),JSON.stringify(data));
  };
  const records = [ad, rejected, { ...ad, id: 'CERT-1100-999', short_gloss: '' }];
  const sources = new Map(records.map(c => [c.id,c]));
  write('public/ledgers/fixture.json',{ citations: records });
  write('editorial/assignments/sample.json',[...sources.keys()]);
  prepare(tmp,'sample',tmp);
  const draft = read(file('proposals.json'));
  draft.writer = 'Copy desk A';
  const [edit,keep,flag] = draft.proposals;
  edit.decision = 'edit';
  edit.changes = { short_gloss: 'The wheel cost $75.', linguistic_note: 'The prices differ by $40.' };
  edit.show_note = true;
  keep.decision = 'keep';
  flag.decision = 'flag';
  flag.flag = 'The issue date needs a separate audit.';
  flag.issues = [{ target: flag.id, category: 'metadata', detail: flag.flag }];
  write('proposals.json',draft);
  review(tmp,tmp);
  const decisions = read(file('reviews.json'));
  for (const r of decisions) {
    r.reviewer = 'Copy desk B';
    r.verdict = r.id === flag.id ? 'escalate' : 'approve';
    r.findings = 'Checked this passage against the supplied source.';
  }
  write('reviews.json',decisions.reverse());
  const { file: packetPath } = pack(tmp,tmp);
  const packet = read(packetPath);
  function rejects(change, pattern) {
    const data = structuredClone(packet);
    change(data,data.rows[0]);
    assert.throws(() => validatePacket(tmp,data,sources),pattern);
  }
  rejects(d => d.rows.pop(), /incomplete/);
  rejects(d => d.rows[1] = d.rows[0], /Duplicate/);
  rejects((_,r) => delete r.review, /review/);
  rejects((_,r) => r.review.reviewer = 'copy desk a', /independent/);
  rejects((_,r) => r.proposal.changes.short_gloss = 'Different wording', /outdated/);
  rejects((_,r) => r.proposal.source = '1'.repeat(64), /changed source/);
  rejects((_,r) => r.proposal.changes.short_gloss = 'See CERT-555-555', /raw identifier/);
  rejects((_,r) => r.proposal.changes.short_gloss = '<p>markup</p>', /plain text/);
  for (const field of ['analysis_notes','verbatim_quote','verification_level','scan','publication_year']) {
    rejects((_,r) => r.proposal.changes[field] = 'invalid', /unexpected field/);
  }
  assert.equal(inspect(tmp,packetPath).exists,false);
  assert.equal(loadEditorial(tmp,sources).size,0);
  const staged = inspect(tmp,packetPath,true);
  assert.deepEqual(staged.flags,[flag.id]);
  assert.equal(inspect(tmp,packetPath,true).exists,true);
  const overlay = loadEditorial(tmp,sources);
  assert.equal(overlay.size,2);
  assert.equal(overlay.get(edit.id).short_gloss,edit.changes.short_gloss);
  assert.equal(overlay.has(flag.id),false);
  assert.deepEqual(read(file('public/ledgers/fixture.json')).citations,records);
  const warnings = t.mock.method(console, 'warn', () => {});
  sources.set(flag.id, { ...sources.get(flag.id), verbatim_quote: 'Resolved flag' });
  assert.deepEqual(loadEditorial(tmp,sources),overlay);
  assert.equal(warnings.mock.callCount(),0);
  sources.set(ad.id,{ ...ad, verbatim_quote: 'Correction' });
  assert.equal(loadEditorial(tmp,sources).has(ad.id),false);
  assert.equal(warnings.mock.callCount(),1);
  assert.throws(() => validatePacket(tmp,packet,sources),/changed source/);
  write(path.basename(packetPath),{ ...packet, writer: 'Another author' });
  assert.throws(() => inspect(tmp,packetPath,true),/different data/);
});
