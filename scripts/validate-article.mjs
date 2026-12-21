// Offline packer entry point. Read the exact submission from stdin so validation
// cannot accidentally resolve IDs against a different case in the checkout.
import fs from 'node:fs';
import { activeArticleClaims, validateArticleMarkdown } from './article-validation.mjs';

const { article, slug, claims, citations, scans } = JSON.parse(fs.readFileSync(0, 'utf8'));
const records = new Map(citations.filter(c => c.case_slug === slug).map(c => [c.id, c]));
const errors = validateArticleMarkdown(article, slug, records, activeArticleClaims(claims, slug), new Set(scans));
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
