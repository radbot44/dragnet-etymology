import assert from 'node:assert/strict';
import { test } from 'node:test';
import rehypeReferences from '../src/lib/rehypeReferences.mjs';

const text = value => ({ type: 'text', value });
const element = (tagName, ...children) => ({ type: 'element', tagName, properties: {}, children });
const code = value => element('code', text(value));
const link = (href, label) => ({ ...element('a', text(label)), properties: { href } });
const content = node => node.value ?? node.children.map(content).join('');

function render(tree, frontmatter = { ledgerSlug: 'example' }) {
  const original = content(tree);
  rehypeReferences()(tree, { data: { astro: { frontmatter } } });
  assert.equal(content(tree), original, 'Linking must preserve the exact text');
  return frontmatter.inlineReferenceSlugs;
}

test('monograph text, inline code, tables and headings share canonical links', () => {
  const heading = element('h2', code('CERT-12500-002A'));
  const cell = element('td', text('See CERT-900-101, then CERT-900-102. '), code('CERT-900-101'));
  const tree = element('article', heading, element('table', element('tr', cell)));
  assert.deepEqual(render(tree), ['cert-12500-002a', 'cert-900-101', 'cert-900-102']);
  assert.equal(heading.children[0].children[0].properties.href, '/citations/cert-12500-002a/');
  assert.equal(cell.children[1].properties['data-inline-ref'], 'cert-900-101');
  assert.equal(cell.children.at(-1).children[0].properties.href, '/citations/cert-900-101/');
});

test('shortened references inherit only the immediately preceding claim or citation prefix', () => {
  const last = code('418');
  const tree = element('article',
    element('p', code('CERT-7400-408'), text('..'), last, text(', '), code('420'), text(' on page 123.')),
    element('p', code('CERT-900-201..204'), text('–206, 209')),
    element('p', text(', 210'), code('CLM-900-110'), text('–212')),
    element('pre', code('CERT-900-300')));
  assert.deepEqual(render(tree), [
    'cert-7400-408', 'cert-7400-418', 'cert-7400-420',
    'cert-900-201', 'cert-900-204', 'cert-900-206', 'cert-900-209',
    'clm-900-110', 'clm-900-212',
  ]);
  assert.equal(last.children[0].properties['aria-label'], 'CERT-7400-418');
});

test('existing archive links remain navigable and never contain nested anchors', () => {
  const witness = link('https://example.org/page/2', 'CERT-4700-101');
  const other = link('/claims/clm-4700-001/', 'Discusses CERT-4700-102');
  assert.deepEqual(render(element('p', witness, other)), ['cert-4700-101', 'clm-4700-001']);
  assert.equal(other.properties['data-inline-ref'], 'clm-4700-001');
  assert.equal(witness.properties.href, 'https://example.org/page/2');
  assert.equal(witness.properties['data-inline-ref'], 'cert-4700-101');
  assert.deepEqual(witness.children, [text('CERT-4700-101')]);
  assert.deepEqual(other.children, [text('Discusses CERT-4700-102')]);
});

test('claims in headings, tables and prose route to claims and retain their labels', () => {
  const last = code('008');
  const heading = element('h3', code('CLM-7400-003'), text('..'), last);
  const table = element('td', text('CLM-7400-010 and CERT-7400-111'));
  const tree = element('article', heading, table, text(' CLM-7400-003, 1911'), element('pre', code('CLM-7400-020')));
  assert.deepEqual(render(tree), ['clm-7400-003', 'clm-7400-008', 'clm-7400-010', 'cert-7400-111']);
  assert.equal(last.children[0].properties['aria-label'], 'CLM-7400-008');
  assert.equal(last.children[0].properties.href, '/claims/clm-7400-008/');
  assert.equal(table.children[0].properties.href, '/claims/clm-7400-010/');
  assert.equal(table.children[2].properties.href, '/citations/cert-7400-111/');
});

test('formatted archive descriptions resolve a single record without guessing between sources', () => {
  const described = link('https://example.org/issue', 'Gazette, p. 4 ');
  described.children.push(code('CERT-9700-418'));
  const ambiguous = link('https://example.org/volume', 'CERT-9700-101 and CERT-9700-102');
  assert.deepEqual(render(element('p', described, ambiguous)), ['cert-9700-418']);
  assert.equal(described.properties['data-inline-ref'], 'cert-9700-418');
  assert.equal(ambiguous.properties['data-inline-ref'], undefined);
});

test('articles mark authored source links and leave surrounding prose untouched', () => {
  const source = link('/citations/cert-900-101/', 'The Gazette');
  const tree = element('p', source, text(' 102'), link('/citations/', 'All citations'));
  assert.deepEqual(render(tree, { caseSlug: 'example' }), ['cert-900-101']);
  assert.equal(source.properties['data-inline-ref'], 'cert-900-101');
  assert.equal(tree.children.length, 3);
  const unrelated = element('p', code('CERT-900-101'));
  assert.equal(render(unrelated, {}), undefined);
  assert.deepEqual(unrelated.children, [code('CERT-900-101')]);
});
