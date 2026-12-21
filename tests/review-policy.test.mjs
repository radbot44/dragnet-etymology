import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewIssues} from '../src/lib/reviewPolicy.mjs';
import {verifyRunReviews} from '../worker/review-snapshots.mjs';
import {validateClaims} from '../scripts/validate-claims.mjs';

const vector = JSON.parse(readFileSync('tests/fingerprint-vectors.json', 'utf8'));
function fixture() {
  const {sample_claim:c, sample_citation:cit, expected:e} = structuredClone(vector);
  c.revision = 1;
  c.revision_history = [{author:'Jane Writer', revision:1}];
  c.review_status = 'independently_agent_reviewed';
  c.content_fingerprint = e.claim_content_fingerprint;
  const r = {claim_id:c.id, claim_revision:1, reviewer_id:'Checker', reviewer_kind:'independent_agent',
    model_version:'review-model',prompt_version:'test-1', findings:'Read the fixture.',
    recommendation:'uphold', objections:[], review_scopes:['archival','transcription'],
    inspected_evidence_refs:[cit.id], material_fingerprint_at_review:c.content_fingerprint,
    evidence_fingerprints_at_review:e.claim_evidence_fingerprints};
  c.reviews = [r];
  const rows = [{id:cit.id,record_json:JSON.stringify(cit),scan_hosted_path:null}];
  return {c,r,cit,rows,validate:()=>verifyRunReviews({claims:[c]},rows)};
}

test('neither alternate casing, whitespace nor ORCID can create a second reviewer', () => {
  const {c,r} = fixture();
  r.reviewer_id = '  JANE  Writer (https://orcid.org/0000-0000-0000-0000)';
  for (const kind of ['agent','independent_agent','human']) {
    r.reviewer_kind = kind;
    assert.match(reviewIssues(c,r).join(),/distinct/);
  }
});

test('approval checks the entire evidence list, including premises and contrary evidence', () => {
  const {c,r} = fixture();
  c.evidence.push({ref:'CLM-900-002',relationship:'depends_on'},{ref:'CERT-900-999',relationship:'contradicts'});
  assert.equal(reviewIssues(c,r).length,2);
  r.inspected_evidence_refs = c.evidence.map(e=>e.ref);
  for (const [type,scope] of [['antedating','baseline'],['negative_evidence','structural'],['derivation','linguistic_argument']]) {
    c.type = type;
    assert.match(reviewIssues(c,r).join(),new RegExp(scope));
  }
  r.recommendation = 'revise';
  assert.match(reviewIssues(c,r).join(),/objection/);
  r.objections = ['The printed date differs.'];
  assert.deepEqual(reviewIssues(c,r),[]);
});

test('Worker and offline digest vector agree, changed quote and changed evidence receipt fail closed', async () => {
  const {r,rows,cit,validate} = fixture();
  await validate();
  const previous = rows[0].record_json;
  rows[0].record_json = JSON.stringify({...cit,verbatim_quote:'Unreviewed replacement.'});
  await assert.rejects(validate(), /snapshot/);
  rows[0].record_json = previous;
  r.evidence_fingerprints_at_review[cit.id] = '0'.repeat(64);
  await assert.rejects(validate(), /snapshot/);
});

test('a second approval cannot bury a current objection, and a status alone cannot certify', async () => {
  const {c,r,validate} = fixture();
  c.reviews.unshift({...r,recommendation:'revise',objections:['Recheck.']});
  await assert.rejects(validate(), /uncontested/);
  c.review_status = 'unreviewed';
  await validate();
  c.reviews = [];
  c.review_status = 'independently_agent_reviewed';
  await assert.rejects(validate(), /uncontested/);
});

test('legacy review conflicts stay visible without breaking validation of the frozen corpus', () => {
  const result = validateClaims({files:['public/claims/buckaroo.json']});
  assert.ok(result.ok, result.errors.join('\n'));
  assert.ok(result.warnings.some(w=>w.includes('historical review') && w.includes('distinct')));
});
