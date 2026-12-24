import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { renderClaim } from '../src/lib/claimRecord.ts';
import { witnesses } from '../src/lib/claimEvidence.ts';
import { recordClippings } from '../src/lib/recordClippings.ts';
import { catalog, publishedCopy, roster, validatePacket } from '../src/lib/claimEditorial.mjs';
import { prepare, review, pack, inspect } from '../scripts/editorial.mjs';
import { backlog, hold } from '../scripts/editorial-backlog.mjs';
import { esc } from '../src/lib/archivalEvidence.ts';

const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const byId = rows => new Map(rows.map(item => [item.id,item]));
const sources = catalog('.');
const all = byId([...sources.values()].map(s => s.claim));
const citations = byId([...sources.values()].flatMap(s => s.evidence.filter(e => e.id.startsWith('CERT-'))));
const clippings = new Map([...recordClippings(citations)].map(([k,v]) => [k,v.excerpt]));
const publication = {
  author:'Example', authorCitation:'Example, Author', caseNumber:'Case 1', targetId:'Target',
  pubYear:2026, pubMonth:12, canonicalUrl:'https://example.test/', caseTitle:'Research',
  claimLedgerPath:'/claims/example.json', parentUrl:'/cases/example/',
};
const render = (c,copy) => renderClaim(c,{publication, claims:all, citations, incoming:[], copy, clippings}).bodyHtml;

test('wave covers published records of all types including slip, disputed and unresolved examples', () => {
  const ids = roster('.','claims-wave-1');
  const wave = ids.map(id => all.get(id));
  assert.ok(wave.every(c => c?.lifecycle_status === 'active'));
  assert.equal(new Set(wave.map(c => c.type)).size,10);
  for (const id of ['CLM-1100-006','CLM-1100-012','CLM-12400-005','CLM-20440-001']) assert.ok(ids.includes(id));
  for (const c of wave) {
    const html = render(c);
    assert.ok(html.includes(esc(c.statement)) && html.includes(c.content_fingerprint), c.id);
    assert.doesNotMatch(html,/href="undefined|>undefined<|NaN%/);
    for (const edge of c.evidence) assert.ok(html.includes('/' + edge.ref.toLowerCase() + '/'), edge.ref);
    if (c.negative_evidence_bounds) assert.ok(html.includes(esc(c.negative_evidence_bounds.search_period)));
  }
});

test('distinguishes the advancing ad, contextual source and later printing without changing the ledger', () => {
  const c = all.get('CLM-1100-006');
  const before = JSON.stringify(c);
  const copy = {headline:'A prize wheel had a “gimmick” by 1914.', highlights:[
    {ref:'CERT-900-204', caption:'March & April'}, {ref:'CERT-1100-207'}]};
  const html = render(c,copy);
  assert.match(html,/March &amp; April/);
  assert.match(html,/data-layout="excerpt"/);
  assert.match(html,/data-role-filter="contextualizes"/);
  assert.match(html,/9 years and 5 months/);
  assert.match(html,/id="review-history"/);
  assert.match(html,/id="reuse-claim-heading"/);
  assert.equal(witnesses(c,citations,undefined,clippings).selected[0].source.id,'CERT-900-204');
  assert.equal(JSON.stringify(c),before);
  const scope = render(all.get('CLM-20384-001'));
  assert.match(scope,/Earliest in this search/);
  assert.doesNotMatch(scope,/class="advance"|Advancing witness/);
  const correction = all.get('CLM-12400-005');
  const corrected = render(correction);
  assert.match(corrected,/data-assessment="supported"/);
  assert.match(corrected,/Ding Boy/);
  assert.doesNotMatch(corrected,/Contradicted · Ding Bot/);
  // Exercise a claim asserting the disputed reading, the inverse of the published rebuttal.
  const disputed = render({
    ...correction, assessment:'contradicted', statement:'The dictionaries print Ding Bot.',
    short_label:'Ding Bot', evidence:correction.evidence.map(edge => ({...edge, relationship:'contradicts'})),
  }, {disputed_reading:'Ding Bot'});
  assert.match(disputed,/Contradicted · Ding Bot/);
  assert.match(disputed,/Transcription · 1811/);
  assert.doesNotMatch(disputed,/class="plate-link"/);
  const hypothesis = render(all.get('CLM-1100-012'));
  assert.match(hypothesis,/What would settle it/);
  assert.match(hypothesis,/Depends on/);
  assert.match(hypothesis,/Partially supported/);
});

test('mixed editorial batch binds review to linked evidence, text, highlights and writer', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'claim-desk-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const file = name => path.join(root,name);
  const write = (name,data) => {
    fs.mkdirSync(path.dirname(file(name)),{recursive:true});
    fs.writeFileSync(file(name),JSON.stringify(data));
  };
  const batch = 'claims-test';
  const ids = ['CLM-1100-006','CLM-1100-012','CLM-12400-005','CLM-20000-001'];
  write('editorial/assignments/'+batch+'.json',ids);
  const records = ids.slice(0,3).map(id => sources.get(id));
  const linked = records.flatMap(r => r.evidence);
  const originals = [...byId([...records.map(r => r.claim), ...linked.filter(c => c.id.startsWith('CLM-'))]).values()];
  const ledger = [...byId(linked.filter(c => c.id.startsWith('CERT-'))).values()];
  write('public/claims/sample.json',{claims: originals});
  write('public/ledgers/sample.json',{citations: ledger});
  const slip = sources.get(ids[3]);
  write('public/slips/packs/pack-20000.json',{entries:[
    {status:'published_slip',claims:[slip.claim],citations:slip.evidence},
    {status:'staged_candidate',claims:[all.get('CLM-20440-001')]},
  ]});
  prepare(root,batch,root);
  const draft = read(file('proposals.json'));
  draft.writer = 'Test writer';
  const [ad, route, dispute, keep] = draft.proposals;
  ad.decision = route.decision = 'edit';
  ad.changes = {headline:'The price of a wheel',highlights:[{ref:'CERT-900-204',caption:'The first ad.'}]};
  route.changes = {highlights:[{ref:'CERT-900-102',label:'Clamp'},{ref:'CERT-1100-207',label:'Brake'}]};
  dispute.decision = 'flag';
  dispute.flag = 'Verify the final letter of the word.';
  dispute.issues = [{ target: dispute.id, category: 'transcription', detail: dispute.flag }];
  keep.decision = 'keep';
  write('proposals.json',draft);
  review(root,root);
  const reviews = read(file('reviews.json'));
  for (const item of reviews) Object.assign(item,{reviewer:'Test reviewer',findings:'Fixture only.',
    verdict:item.id===dispute.id?'escalate':'approve'});
  write('reviews.json',reviews.reverse());
  const packetFile = pack(root,root).file;
  const packet = read(packetFile);
  const raw = catalog(root);
  assert.ok(!raw.has('CLM-20440-001'));
  function rejects(edit,pattern) {
    const changed = structuredClone(packet);
    edit(changed.rows[0].proposal.changes,changed);
    assert.throws(()=>validatePacket(root,changed,raw), pattern);
  }
  rejects((c,p)=>p.job_type='citation_editorial', /Unknown editorial/);
  rejects((c,p)=>p.version=1, /frozen historical/);
  rejects((c,p)=>p.rows[2].proposal.issues[0].detail='Changed finding.', /outdated/);
  rejects((c,p)=>p.rows.pop(), /incomplete/);
  rejects((c,p)=>p.writer='Someone else', /outdated/);
  rejects((c,p)=>p.rows[0].review.reviewer='TEST WRITER', /independent/);
  rejects(c=>c.highlights[0].ref='CERT-1100-207', /advancing/);
  rejects(c=>c.highlights[0].ref='CERT-900-102', /linked citations/);
  rejects(c=>c.highlights[0].caption='Changed', /outdated/);
  rejects(c=>c.assessment='supported', /unexpected field/);
  rejects(c=>c.uncertainty='CERT-900-204', /identifier/);
  rejects(c=>c.introduction='99% confident', /scores/);
  rejects(c=>c.reasoning='<b>Test</b>', /plain text/);
  rejects(c=>c.disputed_reading='Anything', /disputed reading/);
  assert.equal(inspect(root,packetFile).kind,'claim');
  write('editorial/legacy-issues.json',{});
  write('editorial/resolutions.json',{});
  assert.equal(hold(root,packetFile),'held');
  assert.equal(hold(root,packetFile),'unchanged');
  assert.deepEqual(backlog(root).held,[batch]);
  assert.equal(publishedCopy(root).size,0);
  assert.deepEqual(inspect(root,packetFile,true).flags,[dispute.id]);
  assert.deepEqual(backlog(root).held,[]);
  assert.equal(backlog(root).open.filter(x=>x.target===dispute.id).length,1);
  assert.equal(inspect(root,packetFile,true).exists,true);
  const copy = publishedCopy(root);
  assert.equal(copy.get(ad.id).headline,ad.changes.headline);
  assert.ok(!copy.has(dispute.id));
  assert.throws(()=>validatePacket(root,packet,raw,copy),/conflicting/);
  originals.find(c=>c.id==='CLM-1100-003').statement+=' Updated premise.';
  write('public/claims/sample.json',{claims:originals});
  assert.ok(!publishedCopy(root).has(route.id));
  assert.ok(publishedCopy(root).has(ad.id));
  ledger.find(c=>c.id==='CERT-900-204').verbatim_quote+=' Revised reading.';
  write('public/ledgers/sample.json',{citations:ledger});
  assert.ok(!publishedCopy(root).has(ad.id));
  assert.throws(()=>validatePacket(root,packet,catalog(root)),/changed source/);
});
