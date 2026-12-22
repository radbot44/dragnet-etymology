import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { digest, validateRow } from '../src/lib/citationEditorial.mjs';
import { inspect } from '../scripts/editorial.mjs';
import { read, receiptFor, verifyReceipt, wordCoverage } from '../scripts/editorial-campaign.mjs';
import { ownership, wordKit, unpack } from '../scripts/correction-words.mjs';
import { classify, sourceIndex, validateReview } from '../scripts/correction-queues.mjs';
import { collect, execute, plan } from '../scripts/corrections.mjs';

function fixture(t, split = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'correction-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const save = (name, data) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive:true });
    fs.writeFileSync(file, JSON.stringify(data) + '\n');
    return file;
  };
  const batches = ['wave-a','wave-b'];
  const citations = batches.map((batch, i) => ({
    id:'CERT-700-00' + (i+1), case_slug:split && i ? 'other' : 'word', headword:'word', scan:{hosted_path:'/scans/test.webp'},
    verbatim_quote:'Original reading.', source_url:'https://example.org/'
  }));
  const ledger = save('public/ledgers/word.json', { citations });
  save('public/data/r2-scan-manifest.json', { '/scans/test.webp':{ sha256:'1'.repeat(64) } });
  for (const key of ['legacy-issues','legacy-packets','resolutions']) save('editorial/' + key + '.json', {});
  save('editorial/corrections/routing.json', { reinvestigations:{}, locators:{} });
  save('editorial/queues.json', [{ team:'Desk', path:'citations/a', batches }]);
  const deliveries = batches.map((batch,i) => {
    const writer = 'Writer', c = citations[i], id = c.id;
    save('editorial/assignments/' + batch + '.json', [id]);
    const proposal = { id, source:digest(c), decision:'flag', changes:{}, show_note:false, flag:'Inspect plate.',
      issues:[{ target:id, category:i ? 'research' : 'crop', detail:'Check the missing line.' }] };
    const review = { id, digest:validateRow(batch, writer, proposal, c), reviewer:'Reader',
      verdict:'escalate', findings:'Inspect the original.' };
    const packet = { job_type:'citation_editorial', version:2, batch, writer, rows:[{ proposal, review }] };
    const file = save('editorial__' + batch + '.outbox.json', packet);
    return [file, { ...receiptFor(fs.readFileSync(file), packet), file_id:'private' }];
  });
  return { root, save, deliveries, ledger };
}

test('proof of delivery, coverage and staging use one completion check', t => {
  const {root, deliveries:[a,b],save} = fixture(t);
  for (const change of [{bytes:1}, {sha256:'changed'}, {records:0}, {flags:0}, {flagged_ids:['wrong']}]) {
    assert.throws(() => verifyReceipt(fs.readFileSync(a[0]), read(a[0]), {...a[1], ...change}), /mismatch/);
  }
  assert.equal(collect(root,...a).result, 'held');
  assert.equal(collect(root,...a).result, 'unchanged');
  assert.equal(read(path.join(root,'editorial/receipts/wave-a.json')).file_id, undefined);
  const dir = path.join(root,'export');
  assert.throws(() => execute(root,['export','CERT-700-001',dir]), /locked/);
  assert.equal(fs.existsSync(dir),false);
  assert.throws(() => inspect(root,a[0],true), /locked/);
  assert.equal(fs.existsSync(path.join(root,'src/data')),false);
  save('editorial/pending/wave-b.json',read(b[0]));
  assert.equal(plan(root).state.missing[0].reason,'receipt');
  collect(root,...b);
  assert.equal(plan(root).state.ready,true);
  assert.equal(inspect(root,a[0],true).exists,false);
  assert.equal(plan(root).queues.mechanical.length,1);
  save('editorial/queues.json', [{team:'A',path:'citations/a',batches:['wave-a']}]);
  assert.throws(() => plan(root), /inventory differ/);
});

test('substantive reports outrank crop and narrowly classified locator issues', () => {
  const source = { sha:'ok' }, item = {target:'CERT-700-001', resolutionKey:'first', reports:[{category:'crop'}]};
  assert.equal(classify(item,source,{}),'mechanical');
  item.reports.push({category:'metadata'});
  assert.equal(classify(item,source,{}),'scholarly');
  assert.equal(classify(item,source,{first:'Locator only'}),'mechanical');
  item.reports.push({category:'transcription'});
  assert.equal(classify(item,source,{first:'Locator only'}),'scholarly');
  assert.equal(classify({...item,reports:[{category:'crop'}]},undefined,{}),'scholarly');
});

test('one blind case assignment subsumes both desks and requires a decision for every target', t => {
  const { root, deliveries, save } = fixture(t);
  for (const args of deliveries) collect(root,...args);
  save('editorial/corrections/routing.json',{reinvestigations:{word:'Review both editions.'},locators:{}});
  const {queues} = plan(root);
  assert.deepEqual(Object.values(queues).map(q=>q.length),[0,0,1]);
  const dir = path.join(root,'work');
  execute(root,['export','word',dir]);
  const witnesses = read(path.join(dir,'blind/witnesses.json'));
  assert.deepEqual(Object.keys(witnesses[0]),['id','scan','original']);
  const decision = read(path.join(dir,'adjudication/decision.json'));
  assert.equal(decision.findings.length,2);
  decision.investigator = 'Judge';
  decision.evidence = ['Printed page three.'];
  decision.impact = 'Check related text.';
  decision.findings.pop();
  Object.assign(decision.findings[0], {outcome:'retain',rationale:'Reading agrees.'});
  assert.throws(() => execute(root,['review',save('partial.json',decision),path.join(root,'r')]), /Missing target/);
});

test('adjudication is independent, binds the proposal and scan, and never edits evidence', t => {
  const { root, deliveries, save, ledger } = fixture(t);
  const before = fs.readFileSync(ledger);
  for (const args of deliveries) collect(root,...args);
  const task = plan(root).queues.mechanical[0];
  const decision = { id:task.id, snapshot:task.snapshot, investigator:'Reviewer One',
    impact:'Recheck the dependent caption.', evidence:['Plate three, column one.'],
    findings:[{target:task.id, outcome:'correct', rationale:'Restore the clipped line.'}] };
  const file = save('decision.json',decision);
  const reviewFile = path.join(root,'review.json');
  execute(root,['review',file,reviewFile]);
  const review = {...read(reviewFile), reviewer:'REVIEWER  ONE', verdict:'approve', findings:'Confirmed.'};
  assert.throws(() => validateReview(task,decision,review),/Independent/);
  review.reviewer = 'Judge';
  assert.equal(validateReview(task,decision,{...review,verdict:'return'}),'held');
  assert.throws(() => validateReview(task,{...decision,impact:'Changed.'},review),/Outdated/);
  save('review.json',review);
  assert.equal(execute(root,['record',file,reviewFile]).status,'correction-proposed');
  assert.equal(plan(root).queues.mechanical[0].status,'correction-proposed');
  save('public/data/r2-scan-manifest.json',{'/scans/test.webp':{sha256:'2'.repeat(64)}});
  assert.equal(plan(root).archived.length,1);
  assert.throws(() => execute(root,['record',file,reviewFile]),/Stale/);
  assert.deepEqual(fs.readFileSync(ledger),before);
});

test('nested premises bind upstream scans even with a reciprocal evidence link', t => {
  const {root,save,ledger} = fixture(t);
  const [cert] = read(ledger).citations;
  const a = {id:'CLM-700-001'}, b = {id:'CLM-700-002'};
  const desk = {
    citationSources:new Map([[cert.id,cert]]),
    claimSources:new Map([[a.id,{claim:a,evidence:[b]}],[b.id,{claim:b,evidence:[cert,a]}]])
  };
  const before = sourceIndex(root,desk).get(a.id).fingerprint;
  save('public/data/r2-scan-manifest.json',{'/scans/test.webp':{sha256:'3'.repeat(64)}});
  assert.notEqual(sourceIndex(root,desk).get(a.id).fingerprint,before);
});

test('a held packet changed after receipt cannot release the desk', t => {
  const {root,deliveries} = fixture(t);
  for (const args of deliveries) collect(root,...args);
  fs.appendFileSync(path.join(root,'editorial/pending/wave-a.json'),' ');
  assert.throws(()=>plan(root),/receipt mismatch/);
});

test('a ready word can be reviewed and recorded while campaign publication stays locked', t => {
  const {root, deliveries:[a,b],save} = fixture(t,true);
  collect(root,...a);
  save('editorial/pending/wave-b.json',read(b[0]));
  const words = execute(root,['words']);
  assert.equal(words.word.ready,true);
  assert.deepEqual(words.other.missing,['wave-b']);
  const dir = path.join(root,'work');
  assert.throws(()=>execute(root,['export','CERT-700-002',dir]),/locked/);
  assert.throws(()=>inspect(root,a[0],true),/locked/);
  execute(root,['export','CERT-700-001',dir]);
  const d = read(path.join(dir,'adjudication/decision.json'));
  d.investigator = 'Reader';
  d.evidence = ['Full page'];
  d.impact = 'No claim changes.';
  Object.assign(d.findings[0],{outcome:'retain',rationale:'Text visible.'});
  const file = save('proposal.json',d);
  const {digest:key} = execute(root,['review',file,path.join(root,'review.json')]);
  const review = save('verified.json',{digest:key,reviewer:'Independent',verdict:'approve',findings:'Agreed.'});
  execute(root,['record',file,review]);
  assert.equal(plan(root).queues.mechanical[0].status,'retain-proposed');
  collect(root,...b);
  assert.equal(plan(root).queues.mechanical[0].status,'retain-proposed');
});

test('coverage includes missing legacy, claim, cross-case and unassigned records', () => {
  const a={id:'CERT-1-001',case_slug:'a'}, b={id:'CLM-2-001',case_slug:'b'};
  const c={id:'CERT-3-001',case_slug:'c'};
  const sources = new Map([a,b,c].map(record=>[record.id,{record}]));
  const roster = { assignments:new Map([[a.id,'legacy'],[b.id,'claims-wave-4']]) };
  for(const batch of ['legacy','claims-wave-4']) {
    const words = wordCoverage(roster,{missing:[{batch}]},sources,new Map([[b.id,{evidence:[a]}]]));
    assert.deepEqual(words.a.missing,[batch]);
    assert.equal(words.b.ready,false);
    assert.deepEqual(words.c.unassigned,[c.id]);
    assert.equal(words.c.ready,false);
  }
});

test('word handoffs enforce scope, full coverage, current sources and independent review', t => {
  const {root, deliveries, save} = fixture(t);
  const owners = ownership({alpha:['word']});
  assert.throws(()=>ownership({alpha:['word'],beta:['word']}),/Duplicate/);
  collect(root,...deliveries[0]);
  assert.throws(()=>wordKit(root,plan(root),owners,'word'),/locked/);
  collect(root,...deliveries[1]);
  const report = plan(root);
  const kit = wordKit(root,report,owners,'word');
  const {team,slug,snapshot,targets} = kit.assignment;
  const findings = targets.map(({target})=>({target,outcome:'retain',rationale:'Confirmed.',
    impact:'No change.',evidence:['Printed page two.']}));
  const result = {team,slug,snapshot,investigator:'Reader',findings};
  assert.equal(unpack(kit,result).length,2);
  assert.throws(()=>unpack(kit,{...result,team:'beta'}),/misassigned/);
  assert.throws(()=>unpack(kit,{...result,findings:findings.slice(1)}),/Incomplete/);
  assert.throws(()=>unpack(kit,{...result,findings:[findings[0],findings[0]]}),/Duplicate/);
  save('src/content/articles/word.md','Changed text.');
  assert.throws(()=>unpack(wordKit(root,report,owners,'word'),result),/Stale/);
  save('editorial/corrections/routing.json',{reinvestigations:{word:'Review editions.'},locators:{}});
  assert.throws(()=>wordKit(root,plan(root),owners,'word'),/blind/);
});
