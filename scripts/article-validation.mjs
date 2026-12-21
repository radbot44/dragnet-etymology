import { load, JSON_SCHEMA } from 'js-yaml';
import { findWorkspaceOrDriveLeak } from './workspace-hygiene.mjs';
import { articleSchema } from '../src/lib/article-schema.mjs';

export const VERIFIED_LEVELS = new Set(['agent_verified', 'human_verified', 'externally_recognized']);
const RAW_SCORE_RE = /\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity)\s*=\s*\d\.\d{3,4}\b/i;
const DECIMAL_YEAR_RE = /(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)/i;
const CERT_ID_RE = /\bCERT-\d{3,}-\d{3}[A-Za-z]?\b/g;
const CLAIM_ID_RE = /\bCLM-\d{3,}-\d{3}\b/g;
const INLINE_CERT_URL_RE = /\]\(\/citations\/(cert-\d{3,}-\d{3}[a-z]?)\/\)/g;


export function activeArticleClaims(ledger, slug) {
  if (!Array.isArray(ledger?.claims) || (ledger.case_slug && ledger.case_slug !== slug)) {
    throw new Error('Article requires a claim ledger for ' + slug);
  }
  return new Set(ledger.claims.filter(c => c?.lifecycle_status === 'active' &&
    (!c.case_slug || c.case_slug === slug)).map(c => c.id));
}

// Pass the evidence for this case only. An empty set authorizes no claims.
export function validateArticleMarkdown(raw, slug, records, activeClaims, availableScans) {
  const errors = [];
  const fail = message => errors.push('articles/' + slug + '.md: ' + message);
  const parts = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  if (!parts) return ['Missing or unclosed article YAML frontmatter'];
  const body = raw.slice(parts[0].length);
  let fm;
  try {
    fm = load(parts[1], { schema: JSON_SCHEMA });
  } catch (error) {
    return ['Invalid article YAML: ' + error.reason];
  }
  const parsed = articleSchema.safeParse(fm);
  if (!parsed.success) {
    return parsed.error.issues.map(i => 'articles/' + slug + '.md: ' + i.path.join('.') + ' ' + i.message);
  }
  if (fm.caseSlug !== slug) fail('caseSlug must match ' + slug);
  for (const key of ['title', 'deck', 'headword', 'author']) {
    if (!fm[key]?.trim()) fail('Missing required frontmatter field ' + key);
  }
  for (const key of ['pubDate', 'updatedDate']) {
    if (fm[key] !== undefined && parsed.data[key].toISOString().slice(0, 10) !== fm[key]) {
      fail(key + ' must be a valid YYYY-MM-DD date');
    }
  }
  if (!fm.authorCitation?.includes(',')) fail("authorCitation must use 'Last, First' format");
  if (findWorkspaceOrDriveLeak(raw) || /10\.5281\/zenodo/i.test(raw)) fail('Disallowed workspace or Zenodo reference');
  if (RAW_SCORE_RE.test(raw)) fail('Contains raw harness score');
  if (DECIMAL_YEAR_RE.test(raw)) fail('Uses decimal years');
  const cert = body.match(CERT_ID_RE)?.[0];
  const claim = body.match(CLAIM_ID_RE)?.[0];
  if (cert) fail("Article prose body contains raw citation ID '" + cert + "'");
  if (claim) fail("Article prose body contains raw claim ID '" + claim + "'");

  function verify(id, label, plated = false) {
    const rec = records.get(id);
    if (!rec) fail(label + " '" + id + "' does not resolve to a citation in " + slug + '.json');
    else if (!VERIFIED_LEVELS.has(rec.verification_level)) fail(label + " '" + id + "' must be verified");
    else if (plated && (!rec.scan?.hosted_path || !Number.isInteger(rec.publication_year) || rec.publication_year > 1930 ||
             (availableScans && !availableScans.has(rec.scan.hosted_path)))) {
      fail(label + " '" + id + "' must have a hosted pre-1931 R2 scan");
    }
  }
  verify(fm.heroCertId, 'heroCertId', true);
  for (const id of parsed.data.featuredCertIds) verify(id, 'featuredCertIds entry', true);
  const refs = new Set(parts[1].match(CERT_ID_RE) || []);
  for (const item of [...fm.atAGlanceStrip, ...parsed.data.mythsTested]) {
    if (item.certId !== undefined) refs.add(item.certId);
  }
  for (const id of refs) verify(id, 'Frontmatter citation');
  const links = [...body.matchAll(INLINE_CERT_URL_RE)];
  if (links.length !== (body.match(/\]\(\/citations\//gi) || []).length) {
    fail('Use lowercase citation links with a trailing slash');
  }
  if (links.length < 3) fail('Article body must include at least 3 inline /citations/cert-.../ source links');
  for (const [, id] of links) verify(id.toUpperCase(), 'Inline link');
  for (const id of fm.claimRefs) {
    if (!activeClaims.has(id)) fail("claimRefs entry '" + id + "' is absent or non-active in " + slug + '.json');
  }
  return errors;
}
