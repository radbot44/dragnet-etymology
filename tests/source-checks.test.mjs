import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sourceIssues, publicationIssues } from '../src/lib/sourceChecks.mjs';
import { caseSourceIssues } from '../src/lib/publicationChecks.mjs';
import { citationMaterial } from '../src/lib/reviewMaterial.mjs';

const ledger = JSON.parse(readFileSync(new URL('../public/ledgers/rigmarole.json', import.meta.url)));
function witness(number, details) {
  const c = structuredClone(ledger.citations.find(c => c.id === 'CERT-13800-' + number));
  c.source_check = {
    url:c.source_url, locator:c.page_and_column, printed_year:c.publication_year,
    excerpt:c.verbatim_quote, locator_kind:'page', ...details,
  };
  return c;
}
const foote = witness(101,{scan_index:44, locator_kind:'folio'});
const pegge = witness(201,{scan_index:234, date_basis:'composition', witness_year:1736});
const halliwell = witness(311,{scan_index:212, volume:'II'});

test('printed page, folio and image index are independent of one another', () => {
  for (const c of [foote, pegge, halliwell]) assert.deepEqual(sourceIssues(c,true), []);
  for (const [change,reason] of [
    [{scan_index:22}, /scan_index/], [{locator_kind:'page'}, /folio/],
    [{locator:'fol. 22v'}, /page_and_column/], [{excerpt:'Rigg-mon-rowles'}, /excerpt/],
  ]) assert.match(sourceIssues({...foote,source_check:{...foote.source_check,...change}},true).join(),reason);
  for (const url of [pegge.source_url.split('/page/')[0],pegge.source_url.replace('n234','95')])
    assert.match(sourceIssues({...pegge,source_url:url,source_check:{...pegge.source_check,url}},true).join(),/scan_index/);
  assert.match(sourceIssues({...halliwell,source_publication:'Halliwell Vol. I'},true).join(), /volume/);
  assert.match(sourceIssues({...halliwell,publication_year:1846},true).join(), /printed_year/);
  assert.match(sourceIssues({...halliwell,date_display:'1846'},true).join(), /date_display/);
});

test('legacy evidence remains readable, new verified evidence requires observations bound to review', () => {
  const {source_check,...old} = foote;
  assert.deepEqual(sourceIssues(old), []);
  assert.match(sourceIssues(old,true).join(), /supply source_check/);
  assert.deepEqual(sourceIssues({...old,verification_level:'discovered'},true), []);
  assert.ok(!Object.hasOwn(citationMaterial(old,null),'source_check'));
  assert.notDeepEqual(citationMaterial(foote,null),citationMaterial(old,null));
  for (const bad of [null,0,1,'true','false']) {
    assert.match(sourceIssues({...old,masthead_date_verified:bad}).join(), /JSON boolean/);
    assert.match(sourceIssues({...old,scan:{rights_cleared:bad}}).join(), /JSON boolean/);
  }
});

test('compilation date does not license dating the entry or the edition', () => {
  const claim = {id:'CLM-13800-001', evidence:[{ref:pegge.id, reason:'The entry dates to 1736.'}]};
  const check = () => publicationIssues({citations:[pegge],claims:[claim]});
  assert.match(check().join(), /individual entry/);
  claim.evidence[0].reason = 'The glossary was compiled in 1735–36 and printed in 1874. The entry is undated.';
  assert.deepEqual(check(), []);
  claim.rationale = 'The glossary was printed in 1736.';
  assert.match(check().join(), /printed edition/);
  assert.match(sourceIssues({...pegge,sort_date:'1735-01-01'},true).join(), /sort_date/);
});

test('dictionary assertions are scoped to the claim and the inspected entry', () => {
  const claim = {id:'CLM-13800-003', type:'antedating', assessment:'supported',
    statement:'The OED cites Foote.'};
  const check = () => publicationIssues({citations:[foote],claims:[claim]}).join();
  assert.match(check(), /directly inspected dictionary/);
  const caveat = 'The OED date was not directly inspected. Direct inspection of OED dates would determine the sense.';
  assert.deepEqual(publicationIssues({citations:[pegge],documents:{story:caveat,
    case:'[Introduction](https://archive.org/details/volume/page/n189/). See p. 95 (CERT-13800-201).'}}),[]);
  assert.match(publicationIssues({citations:[foote],documents:{story:caveat+' The OED cites Foote.'}}).join(),/attribution/);
  claim.antedating_baseline = {authority:'OED', inspection_mode:'directly_inspected',
    entry_and_sense:'rigmarole, noun', edition_or_revision:'OED Online',
    source_url_or_ref:'https://www.oed.com/dictionary/rigmarole_n'};
  assert.equal(check(),'');
  claim.antedating_baseline.source_url_or_ref = 'https://www.oed.com/dictionary/roll_n';
  assert.match(check(),/supplied entry/);
  claim.antedating_baseline.inspection_mode = 'inherited_from_existing_research';
  assert.match(check(),/directly inspected/);
  assert.match(publicationIssues({citations:[foote],documents:{story:'The first ever printed use.'}}).join(),/priority/);
  assert.deepEqual(publicationIssues({citations:[foote],documents:{story:'We cannot establish the first ever printed use.'}}),[]);
});

test('reconciliation covers linked prose, frontmatter, evidence boundaries and stale readings', () => {
  const c = structuredClone(foote);
  c.source_check.corrected_from = ['Riggmonrowleſ'];
  const check = (documents,claims=[]) => caseSourceIssues([c],{claims},documents).join();
  assert.match(check({'case.md':'---\nearliestNewDiscovery:\n  certId: CERT-13800-101\n  year: 1758\n  url: https://example.org/old\n---\n'}),/stale year/);
  assert.match(check({'article.md':'See [p. 22](/citations/cert-13800-101/).'}),/inspected page/);
  assert.match(check({'monograph.md':'CERT-13800-101, fol. 22v'}),/inspected folio/);
  assert.match(check({'oed_slips.md':'Riggmonrowleſ'}),/superseded reading/);
  assert.match(check({},[{id:'CLM-13800-001',evidence_boundary:{establishes:'Riggmonrowleſ'}}]),/establishes/);
  assert.equal(check({'audit_report.md':'Superseded: Riggmonrowleſ','article.md':'[fol. 22r](/citations/cert-13800-101/)'}),'');
});
