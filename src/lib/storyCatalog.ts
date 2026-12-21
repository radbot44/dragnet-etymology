import type { CollectionEntry } from 'astro:content';
import { articleStories, featuredStories } from './featuredStories';
import { getLedgerBySlug } from './ledgers';
import { indexCollections } from './storyCollections';

// Resolve a design against its own case ledger once per set of static paths.
// Articles awaiting art direction still appear with their original hero scan.
export function buildStoryCatalog(articles: CollectionEntry<'articles'>[], cases: CollectionEntry<'cases'>[]) {
  const byCase = new Map(cases.map(c => [c.id, c.data]));
  const designs = new Map(articleStories.map((story, order) => [story.slug, { story, order }]));
  const cards = articles.map(({ data }) => {
    const slug = data.caseSlug;
    const entry = byCase.get(slug);
    if (!entry) throw new Error(`Missing case for article ${slug}`);
    const design = designs.get(slug);
    const story = design?.story;
    const sourceId = story?.citation ?? data.heroCertId;
    const source = getLedgerBySlug(entry.ledgerSlug).citations.find(c => c.id === sourceId);
    if (!source?.scan?.hosted_path) throw new Error(`Missing article scan for ${slug}: ${sourceId}`);
    return {
      slug, href: `/cases/${slug}/`, word: data.headword, minutes: data.readingMinutes,
      date: data.pubDate.valueOf(), order: design?.order ?? -1,
      caseNumber: entry.caseNumber, ledgerSlug: entry.ledgerSlug,
      story, scan: source.scan.hosted_path, citationHref: `/citations/${source.slug}/`, archiveHref: source.source_url,
      credit: story?.credit ?? `${source.source_publication.split('[')[0].trim()}, ${source.date_display}`,
      title: story?.title ?? data.title, teaser: story?.teaser ?? data.deck,
    };
  }).sort((a, b) => b.date - a.date || a.order - b.order || a.slug.localeCompare(b.slug));
  const bySlug = new Map(cards.map(card => [card.slug, card]));
  const featured = featuredStories.map(story => {
    const card = bySlug.get(story.slug);
    if (!card) throw new Error(`Missing featured article ${story.slug}`);
    return card;
  });
  return { cards, bySlug, featured, ...indexCollections(bySlug) };
}

export type StoryCatalog = ReturnType<typeof buildStoryCatalog>;
export type StoryCard = StoryCatalog['cards'][number];
export type StoryCollection = StoryCatalog['shelves'][number];
