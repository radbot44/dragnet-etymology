import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSite } from '../scripts/validate-site.mjs';
import { articleStories, featuredStories } from '../src/lib/featuredStories.ts';
import { collections, indexCollections } from '../src/lib/storyCollections.ts';
import { pickStory, rememberStory, storyPaths, wordGroups } from '../src/lib/storyDiscovery.ts';
import { shareText } from '../src/components/shareText.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('collections resolve published stories and give each curated article two distinct neighboring reads', () => {
  const stories = new Map(articleStories.map(s => [s.slug, s]));
  const { shelves, related } = indexCollections(stories);
  assert.equal(new Set(shelves.map(s => s.href)).size, collections.length);
  for (const shelf of shelves) {
    assert.ok(shelf.title.trim() && shelf.intro.trim());
    assert.ok(shelf.cards.length >= 3);
    assert.ok(shelf.cards[0].citation);
  }
  const recommended = new Set();
  for (const [slug, story] of stories) {
    const { cards, collections } = related(slug);
    assert.equal(new Set(cards).size, 2, slug);
    assert.ok(!cards.includes(story), slug);
    assert.ok(cards.every(card => collections.some(c => c.cards.includes(card) && c.cards.includes(story))), slug);
    for (const card of cards) recommended.add(card.slug);
  }
  assert.deepEqual(recommended, new Set(stories.keys()), 'Every curated story should be recommended by another story');
  assert.equal(related('gimmick').cards[0].slug, 'bogus');
  assert.equal(related('jive').cards[0].slug, 'juke');
  assert.deepEqual(related('awaiting-curation'), { cards: [], collections: [] });
});

test('collection order wraps, supports cross-listing and rejects broken editorial references', () => {
  const cards = new Map(['a', 'b', 'c', 'd'].map(s => [s, s]));
  const one = { slug: 'one', stories: ['a', 'b', 'c'] };
  const two = { slug: 'two', stories: ['b', 'd', 'a'] };
  const { related } = indexCollections(cards, [one, two]);
  assert.deepEqual(related('c').cards, ['a', 'b']);
  assert.deepEqual(related('b').cards, ['c', 'd']);
  assert.throws(() => indexCollections(cards, [one, one]), /duplicate/);
  assert.throws(() => indexCollections(cards, [{ ...one, stories: ['a', 'b', 'a'] }]), /distinct/);
  assert.throws(() => indexCollections(cards, [{ ...two, stories: ['a', 'b', 'missing'] }]), /Missing story/);
});

test('each word group offers five distinct published articles outside the featured rotation', () => {
  const words = wordGroups.flat();
  assert.ok(wordGroups.length > 1);
  assert.ok(wordGroups.every(group => group.length === 5));
  assert.equal(new Set(words).size, words.length);
  for (const slug of words) {
    assert.ok(fs.existsSync(path.join(ROOT, 'src/content/articles', slug + '.md')), slug);
    assert.ok(!featuredStories.some(story => story.slug === slug), slug);
  }
});

test('story links exclude the current article and wrap at the end without JavaScript', () => {
  const slugs = ['snob', 'penguin', 'gimmick'];
  const paths = storyPaths(slugs);
  assert.deepEqual(paths, slugs.map(slug => `/cases/${slug}/`));
  assert.deepEqual(storyPaths(slugs, 'penguin'), [paths[2], paths[0]]);
  assert.deepEqual(storyPaths(slugs, 'gimmick'), [paths[0], paths[1]]);
  assert.deepEqual(storyPaths(['snob'], 'snob'), []);
});

test('surprises skip recent visits and visible suggestions, even after a repeat visit', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const saved = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
  } });
  try {
    const paths = Array.from({ length: 11 }, (_, i) => `/cases/word-${i}/`);
    paths.slice(0, 10).forEach(rememberStory);
    rememberStory(paths[0]);
    assert.equal(pickStory(paths, []), paths[10]);
    rememberStory(paths[10]);
    assert.equal(pickStory(paths, []), paths[1]);
    assert.equal(pickStory([...paths, '/new/'], [paths[1]]), '/new/');
    assert.equal(pickStory(paths, [paths[1]]), paths[1]);
  } finally {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  }
});

test('story and slip sharing respects cancellation and only copies when requested or sharing fails', async (t) => {
  const url = 'https://example.org/cases/gimmick/';
  const title = 'A Word Story';
  const status = { textContent: '' };
  const copies = [];
  const shares = [];
  const browser = {
    clipboard: { writeText: async text => copies.push(text) },
    share: async data => shares.push(data),
  };
  for (const [name, value] of Object.entries({ navigator: browser, document: { title } })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  t.mock.method(globalThis, 'setTimeout', () => {});
  await shareText(url, status, true);
  assert.deepEqual(shares, [{ url, title }]);
  browser.share = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  await shareText(url, status, true);
  assert.deepEqual(copies, []);
  browser.share = async () => { throw new DOMException('Unavailable', 'NotAllowedError'); };
  await shareText(url, status, true);
  assert.equal(status.textContent, 'Link copied');
  browser.share = async data => shares.push(data);
  await shareText('Citation text', status);
  assert.deepEqual(copies, [url, 'Citation text']);
  assert.equal(shares.length, 1);
});

test('homepage and directory stories have distinct articles, linked scans and valid clipping bounds', () => {
  assert.ok(featuredStories.length >= 4, 'The lead and three companion stories must be distinct');
  assert.equal(new Set(featuredStories.map(s => s.slug)).size, featuredStories.length);
  assert.equal(new Set(articleStories.map(s => s.slug)).size, articleStories.length);
  for (const story of articleStories) {
    const article = fs.readFileSync(path.join(ROOT, 'src/content/articles', story.slug + '.md'), 'utf8');
    const ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/ledgers', story.slug + '.json'), 'utf8'));
    const source = ledger.citations.find(c => c.id === story.citation);
    assert.ok(source?.scan?.hosted_path, story.citation);
    assert.ok(['agent_verified', 'human_verified', 'externally_recognized'].includes(source.verification_level), story.citation);
    assert.ok(article.includes('/citations/' + source.slug + '/'), story.citation);
    if (story.cover) assert.ok(fs.existsSync(path.join(ROOT, 'public', story.cover.src)), story.cover.src);
    const plate = story.scanSize ?? [2400, 1650];
    for (const [[x, y, w, h], [width, height]] of [
      [story.page, story.cover?.size ?? plate],
      [story.excerpt, plate],
    ]) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200 && y + h <= 1200 * height / width, story.slug);
    }
  }
});

test('plain-English articles collection passes full site, citation, R2 scan, and claim validation', () => {
  const res = validateSite(ROOT);
  assert.equal(res.ok, true, res.errors.join('\n'));
  assert.ok(res.stats.articles >= 1, 'Expected at least 1 published readable article (hootenanny)');

  const hootPath = path.join(ROOT, 'src', 'content', 'articles', 'hootenanny.md');
  assert.equal(fs.existsSync(hootPath), true);
  const raw = fs.readFileSync(hootPath, 'utf-8');
  const endIdx = raw.indexOf('\n---', 3);
  const body = raw.slice(endIdx + 4);
  assert.equal(/\bCERT-\d{3,}-\d{3}\b/.test(body), false, 'Article prose must stay free of raw CERT-* tokens');
  assert.equal(/\bCLM-\d{3,}-\d{3}\b/.test(body), false, 'Article prose must stay free of raw CLM-* tokens');
});

test('validateSite rejects raw CLM-*/CERT-* prose leaks and broken inline citation links in articles', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dragnet-article-test-'));
  try {
    // Symlink immutable public/, cases/, and claims/ fixture directories; copy articles/ for mutation testing
    fs.mkdirSync(path.join(tmpRoot, 'src', 'content', 'articles'), { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'public'), path.join(tmpRoot, 'public'), 'dir');
    fs.symlinkSync(path.join(ROOT, 'src', 'content', 'cases'), path.join(tmpRoot, 'src', 'content', 'cases'), 'dir');

    const orig = fs.readFileSync(path.join(ROOT, 'src', 'content', 'articles', 'hootenanny.md'), 'utf-8');
    const mutated =
      orig.replace('heroCertId: \'CERT-7400-111\'', 'heroCertId: \'CERT-7400-101\'') +
      '\nLeaked code CLM-7400-001 and broken link [ghost](/citations/cert-7400-999/).\n';
    fs.writeFileSync(path.join(tmpRoot, 'src', 'content', 'articles', 'hootenanny.md'), mutated, 'utf-8');

    const res = validateSite(tmpRoot);
    assert.equal(res.ok, false);
    assert.ok(
      res.errors.some((e) => e.includes('contains raw claim ID \'CLM-7400-001\'')),
      `Expected raw claim leak error, got: ${res.errors.join(' | ')}`
    );
    assert.ok(
      res.errors.some((e) => e.includes('heroCertId \'CERT-7400-101\' must have a hosted pre-1931 R2 scan')),
      `Expected R2 scan error on heroCertId, got: ${res.errors.join(' | ')}`
    );
    assert.ok(
      res.errors.some((e) => e.includes('does not resolve to a citation in hootenanny.json')),
      `Expected broken inline link error, got: ${res.errors.join(' | ')}`
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
