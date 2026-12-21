import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCitation, formatReference, readingOrder, previewPackKey, referenceSlug } from '../src/lib/referencePreview.ts';
import { resolveReferences } from '../src/lib/resolveReferences.ts';

test('copy preserves the attested form, full imprint, date precision and permanent source link', () => {
  const item = {
    id: 'CERT-123-001',
    form: 'word',
    source: 'Example Gazette (Boston) [evening edition]',
    date: 'c. 1897',
    locus: 'p. 4, col. 2',
    permalink: 'https://example.org/citations/cert-123-001/',
  };
  assert.equal(formatCitation(item),
    '“word” in Example Gazette (Boston) [evening edition], c. 1897, p. 4, col. 2. DRAgNEt, CERT-123-001. https://example.org/citations/cert-123-001/');
  assert.equal(formatCitation({ ...item, locus: '' }),
    '“word” in Example Gazette (Boston) [evening edition], c. 1897. DRAgNEt, CERT-123-001. https://example.org/citations/cert-123-001/');
});

test('navigation follows first mentions in the story before additional timeline and gallery sources', () => {
  const first = { slug: 'first' };
  const second = { slug: 'second' };
  const extra = { slug: 'extra', scan: null };
  assert.deepEqual(readingOrder([first, second, first], [second, extra, { ...first }, second]), [first, second, extra]);
  assert.deepEqual(readingOrder([], [extra, extra]), [extra]);
});

test('claim copying uses the label, permanent record ID and canonical claim page', () => {
  const claim = {
    kind: 'claim', label: 'Earlier spelling', id: 'CLM-123-004',
    slug: 'clm-123-004', permalink: 'https://example.org/claims/clm-123-004/',
  };
  assert.equal(formatReference(claim),
    'Earlier spelling — DRAgNEt, CLM-123-004. https://example.org/claims/clm-123-004/');
});

test('a claim resolves cross-case sources once and validates dependencies without recursively embedding claims', () => {
  const claim = { slug: 'clm-100-001', id: 'CLM-100-001', evidence: [
    { ref: 'CERT-200-001', relationship: 'supports' },
    { ref: 'CLM-100-002', relationship: 'depends_on' },
  ] };
  const source = { slug: 'cert-200-001', id: 'CERT-200-001' };
  const graph = {
    claimBySlug: new Map([[claim.slug, claim], ['clm-100-002', {}]]),
    citationById: new Map([[source.id, source]]),
  };
  const records = resolveReferences(graph, [], [claim.slug, claim.slug]);
  assert.deepEqual([...records.claims.values()], [claim]);
  assert.deepEqual([...records.citations.values()], [source]);
  assert.throws(() => resolveReferences(graph, [], ['clm-100-999']), /Unresolved claim/);
  graph.claimBySlug.delete('clm-100-002');
  assert.throws(() => resolveReferences(graph, [], [claim.slug]), /Unresolved evidence CLM-100-002/);
  graph.citationById.clear();
  assert.throws(() => resolveReferences(graph, [], [claim.slug]), /Unresolved citation cert-200-001/);
});

test('only local, unqualified record links are implicit preview triggers', () => {
  const origin = 'https://example.org';
  const resolve = href => referenceSlug(new URL(href, origin), origin);
  assert.equal(resolve('/claims/clm-20009-001/'), 'clm-20009-001');
  assert.equal(resolve('/citations/cert-900-101a'), 'cert-900-101a');
  for (const link of [
    'https://archive.org/claims/clm-20009-001/', '/citations/cert-900-101/#scan',
    '/claims/clm-20009-001/#supporting-evidence', '/citations/?q=cert-900-101',
    '/claims/clm-20009-001/?mode=print', '/claims/word.json', '/claims/cert-900-101/',
    '/citations/clm-900-101/', '/citations/cert-900-101/extra/',
  ]) assert.equal(resolve(link), undefined, link);
});

test('preview partitions preserve suffixes, divide large ledgers and co-locate slip records', () => {
  assert.equal(previewPackKey('cert-900-101a'), previewPackKey('cert-900-101'));
  assert.notEqual(previewPackKey('cert-900-101'), previewPackKey('cert-900-201'));
  assert.notEqual(previewPackKey('cert-900-101'), previewPackKey('clm-900-101'));
  assert.equal(previewPackKey('cert-20009-101'), previewPackKey('clm-20009-001'));
  assert.notEqual(previewPackKey('cert-20009-101'), previewPackKey('cert-20010-101'));
});
