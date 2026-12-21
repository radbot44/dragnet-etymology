import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingEvidence } from '../src/lib/evidenceMentions.mjs';
import { digest, relationshipIssues } from '../src/lib/editorialBatch.mjs';
import { validateRow } from '../src/lib/claimEditorial.mjs';
import { reconcile } from '../scripts/editorial-backlog.mjs';

const id = 'CLM-1234-001', target = 'CERT-1234-001';
const witness = { id:target, headword:'fixture' };
const source = { claim:{ id, evidence:[{ref:target}] }, evidence:[witness] };
const correction = { target, category:'metadata', detail:'The printing is in column six.' };
const proposal = { id, source:digest(source), decision:'keep', changes:{}, flag:'', issues:[correction] };

test('prose gaps retain paths, ignore linked records and exclude prior review logs', () => {
  const claim = { ...source.claim, statement:'CERT-1234-001 and cert-1234-002.',
    evidence:[{ref:target, reason:'CERT-1234-002; CERT-1234-002'}],
    antedating_baseline:{ advancing_citation_ref:'CERT-1234-003' },
    reviews:[{findings:'CERT-1234-004'}] };
  assert.deepEqual(missingEvidence(claim), [
    { ref:'CERT-1234-002', fields:['statement','evidence.0.reason'] },
    { ref:'CERT-1234-003', fields:['antedating_baseline.advancing_citation_ref'] },
  ]);
  const record = { ...source, claim };
  const check = row => validateRow('claims-test','Writer',{...proposal, source:digest(record), ...row},record);
  assert.throws(()=>check({}), /Missing direct evidence/);
  const flag = { decision:'flag', flag:'Check the cited pages.' };
  assert.throws(()=>check({...flag, issues:[]}), /classify/);
  assert.throws(()=>check(flag), /Missing direct evidence/);
  assert.ok(check({...flag, issues:relationshipIssues(claim)}));
});

test('only nonmaterial issues on linked witnesses may accompany a sound claim', () => {
  const check = issues => validateRow('claims-test','Writer',{...proposal,issues},source);
  assert.notEqual(check([correction]),check([]));
  assert.throws(()=>check([{...correction, target:id}]), /flag substantive/);
  assert.throws(()=>check([{...correction, category:'research'}]), /flag substantive/);
  assert.throws(()=>check([{...correction, target:'CERT-1234-999'}]), /invalid issue target/);
  assert.throws(()=>check([{...correction, category:'other'}]), /invalid issue category/);
  assert.throws(()=>check([correction,correction]), /combine duplicate/);
});

test('both desks share a repair, trace dependents and reopen it on later reports', () => {
  const child = 'CLM-1234-002';
  const claimSources = new Map([[id,source],[child,{claim:{id:child},evidence:[source.claim]}]]);
  const citationSources = new Map([[target,witness]]);
  function packet(batch, proposal) {
    return {pending:true,packet:{batch,version:2,rows:[{proposal,review:{digest:digest(proposal)}}]}};
  }
  const packets = [packet('claims-test',proposal)];
  const run = resolved => reconcile({packets,claimSources,citationSources,resolved});
  const [first] = run().open;
  assert.equal(first.priority,2);
  const resolved = {[first.resolutionKey]:'Locator checked.'};
  assert.equal(run(resolved).open.length,0);
  packets.push(packet('test',{id:target,decision:'flag',issues:[{...correction, category:'research'}]}));
  const result = run(resolved);
  assert.equal(result.open.length,1);
  const [repair] = result.open;
  assert.equal(repair.priority,1);
  assert.equal(repair.reports.length,2);
  assert.deepEqual(repair.downstream,[id,child]);
  packets.reverse();
  assert.equal(run(resolved).open[0].resolutionKey,repair.resolutionKey);
});
