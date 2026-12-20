import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import MarkdownIt from 'markdown-it';
import { SITE_ACRONYM, SITE_EXPANDED, SITE_LICENSE_URL, SITE_TAGLINE } from '../consts';

const parser = new MarkdownIt({ html: false, linkify: true });

export async function GET(context) {
  const cases = (await getCollection('cases')).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
  );
  const articles = await getCollection('articles');
  const articleByCase = new Map(articles.map((a) => [a.data.caseSlug, a]));

  return rss({
    title: `${SITE_ACRONYM} — ${SITE_EXPANDED}`,
    description: `${SITE_TAGLINE} Licensed under CC BY 4.0 (${SITE_LICENSE_URL}).`,
    site: context.site,
    xmlns: {
      dc: 'http://purl.org/dc/elements/1.1/',
    },
    customData: `<language>en-us</language><copyright>CC BY 4.0 (${SITE_LICENSE_URL})</copyright>`,
    items: cases.map((entry) => {
      const art = articleByCase.get(entry.id);
      const renderedBody = art
        ? `${parser.render(art.body || '')}<p><a href="/cases/${entry.id}/?view=monograph">Inspect full forensic monograph &amp; proof plates →</a> · <a href="/cases/${entry.id}/?view=slips">Lexicographer submission slips →</a></p>`
        : parser.render(entry.body || '');
      return {
        title: art ? `${entry.data.headword}: ${art.data.title}` : entry.data.title,
        pubDate: art?.data.pubDate ?? entry.data.pubDate,
        description: art ? art.data.deck : entry.data.subtitle,
        author: art?.data.author ?? entry.data.author,
        categories: entry.data.keywords,
        link: `/cases/${entry.id}/`,
        content: renderedBody,
        customData: `<dc:creator>${art?.data.author ?? entry.data.author}</dc:creator><dc:rights>${SITE_LICENSE_URL}</dc:rights>`,
      };
    }),
  });
}
