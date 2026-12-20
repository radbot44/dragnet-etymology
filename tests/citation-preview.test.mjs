import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCitation, readingOrder } from '../src/lib/citationPreview.ts';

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
