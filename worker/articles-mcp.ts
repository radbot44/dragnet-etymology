/**
 * worker/articles-mcp.ts — Closed-World Editorial Briefs & Zero-Zip GitHub Publishing for DRAgNEt Articles
 * ========================================================================================================
 * Exposes two MCP tools (`get_article_brief`, `publish_articles`) and matching `/api/v1/articles/*` REST
 * routes so connected AI clients (Claude, ChatGPT, Gemini, Codex, CLI) can draft and publish plain-English
 * Word Stories (`src/content/articles/<slug>.md`) without manual `.zip` shuttles or D1 schema changes.
 */

import type { Env } from './index.ts';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERIFIED_LEVELS = new Set(['agent_verified', 'human_verified', 'externally_recognized']);
const WORKSPACE_LEAK_RE =
  /(?:drive\.google\.com|docs\.google\.com|googledrive:\/\/|workspace_drive_folder_id|evidence_scans_folder_id|scan_evidence_drive_id|10\.5281\/zenodo)/i;
const RAW_SCORE_RE = /\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity)\s*=\s*\d\.\d{3,4}\b/i;
const DECIMAL_YEAR_RE = /(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)/i;
const CERT_ID_RE = /\bCERT-\d{3,}-\d{3}[A-Za-z]?\b/g;
const CLAIM_ID_RE = /\bCLM-\d{3,}-\d{3}\b/g;
const INLINE_CERT_URL_RE = /\/citations\/(cert-\d{3,}-\d{3}[a-z]?)\//gi;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const READ_SECURITY_META = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:read'] }] };
const WRITE_SECURITY_META = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:write'] }] };

export interface ArticleCitationSummary {
  id: string;
  verification_level?: string;
  record_type?: string;
  attested_form?: string;
  date_display?: string;
  publication_year?: number | null;
  source_publication?: string;
  page_and_column?: string;
  short_gloss?: string;
  verbatim_quote?: string;
  linguistic_note?: string;
  analysis_notes?: string;
  scan?: {
    hosted_path?: string | null;
    rights_status?: string;
    rights_cleared?: boolean;
  } | null;
}

export interface ArticleSubmissionItem {
  case_slug: string;
  article_markdown: string;
}

export interface PublishArticlesParams {
  case_slug?: string;
  article_markdown?: string;
  articles?: ArticleSubmissionItem[];
  mode?: 'pr' | 'commit';
  draft?: boolean;
  overwrite?: boolean;
  commit_title?: string;
  agent_name?: string;
}

export const ARTICLE_TOOLS = [
  {
    name: 'get_article_brief',
    annotations: READ_ONLY_ANNOTATIONS,
    _meta: READ_SECURITY_META,
    description:
      'Compile a closed-world Pass 4 Editorial Desk brief for a published DRAgNEt Case File (verified attestations, hosted pre-1931 R2 proof scan paths, active independently_agent_reviewed claims, rejected leads, and editorial hygiene rules) to draft src/content/articles/{case_slug}.md without open-web hallucination.',
    inputSchema: {
      type: 'object',
      required: ['case_slug'],
      properties: {
        case_slug: {
          type: 'string',
          description: 'Published case slug (e.g. "gimmick", "cockamamie", "hootenanny").',
        },
      },
    },
  },
  {
    name: 'publish_articles',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Validate one or more plain-English Word Story Markdown files (src/content/articles/{case_slug}.md) against the live Case File citation & claim ledgers (enforcing zero raw CERT-*/CLM-* prose tokens, >=3 verified /citations/cert-.../ inline links, plated heroCertId/featuredCertIds, and active claimRefs) and publish directly to GitHub via Pull Request (mode="pr", default) or fast-forward commit to main (mode="commit").',
    inputSchema: {
      type: 'object',
      properties: {
        case_slug: {
          type: 'string',
          description: 'Single-article shorthand slug (matches src/content/cases/{case_slug}.md).',
        },
        article_markdown: {
          type: 'string',
          description: 'Complete Markdown file content (with YAML frontmatter) for single-article shorthand.',
        },
        articles: {
          type: 'array',
          description: 'Batch of 1..25 articles to validate and publish atomically in a single commit or PR.',
          items: {
            type: 'object',
            required: ['case_slug', 'article_markdown'],
            properties: {
              case_slug: { type: 'string' },
              article_markdown: { type: 'string' },
            },
          },
        },
        mode: {
          type: 'string',
          enum: ['pr', 'commit'],
          description: 'Publish via a GitHub Pull Request ("pr", default) or fast-forward commit directly onto base branch ("commit").',
        },
        draft: {
          type: 'boolean',
          description: 'When mode="pr", open as a Draft PR (default false).',
        },
        overwrite: {
          type: 'boolean',
          description: 'Allow updating an existing src/content/articles/{case_slug}.md file (default true).',
        },
        commit_title: {
          type: 'string',
          description: 'Optional custom Git commit / PR title.',
        },
        agent_name: {
          type: 'string',
          description: 'Optional authoring agent identifier for PR provenance.',
        },
      },
    },
  },
];

export function isArticleTool(name: string): boolean {
  return ARTICLE_TOOLS.some((t) => t.name === name);
}

export async function dispatchArticleTool(
  name: string,
  args: Record<string, unknown>,
  env: Env
): Promise<unknown> {
  if (name === 'get_article_brief') {
    return opGetArticleBrief(env, String(args.case_slug || args.slug || ''));
  }
  if (name === 'publish_articles') {
    return opPublishArticles(env, args as unknown as PublishArticlesParams);
  }
  throw new Error(`Unknown article tool '${name}'.`);
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function decodeBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(out);
}

async function githubRepoRequest(
  env: Env,
  endpoint: string,
  init: RequestInit = {},
  allow404 = false
): Promise<{ status: number; data: any }> {
  const token = (env.GITHUB_PAT || '').trim();
  if (!token) throw new Error('GITHUB_PAT secret is not configured on this Worker.');
  const repo = env.GITHUB_REPO || 'radbot44/dragnet-etymology';
  const url = `https://api.github.com/repos/${repo}${endpoint}`;
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'DRAgNEt-Cloudflare-Worker/4.3.1',
      ...(init.headers || {}),
    },
  });
  const text = await resp.text();
  const data = text ? JSON.parse(text) : {};
  if (allow404 && resp.status === 404) {
    return { status: 404, data: null };
  }
  if (!resp.ok) {
    throw new Error(`GitHub API ${endpoint} failed (HTTP ${resp.status}): ${data?.message || text}`);
  }
  return { status: resp.status, data };
}

function extractYamlScalar(fm: string, key: string): string {
  const re = new RegExp(`^${key}:\\s*(.+)$`, 'm');
  const m = fm.match(re);
  if (!m) return '';
  let val = m[1].trim();
  if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
    val = val.slice(1, -1).replace(/''/g, "'");
  }
  return val.trim();
}

function extractYamlStringList(fm: string, key: string): string[] {
  const out: string[] = [];
  const lines = fm.split(/\r?\n/);
  let inList = false;
  for (const line of lines) {
    const topMatch = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (topMatch) {
      if (topMatch[1] === key) {
        const rest = topMatch[2].trim();
        if (!rest) {
          inList = true;
          continue;
        }
        inList = false;
        if (rest.startsWith('[') && rest.endsWith(']')) {
          const inner = rest.slice(1, -1).trim();
          if (inner) {
            for (const part of inner.split(',')) {
              let item = part.trim();
              if ((item.startsWith("'") && item.endsWith("'")) || (item.startsWith('"') && item.endsWith('"'))) {
                item = item.slice(1, -1).replace(/''/g, "'");
              }
              if (item) out.push(item);
            }
          }
        }
      } else if (inList) {
        break;
      }
      continue;
    }
    if (inList) {
      const itemMatch = line.match(/^\s*-\s+(.+)$/);
      if (itemMatch) {
        let item = itemMatch[1].trim();
        if (!item.includes(':')) {
          if ((item.startsWith("'") && item.endsWith("'")) || (item.startsWith('"') && item.endsWith('"'))) {
            item = item.slice(1, -1).replace(/''/g, "'");
          }
          if (item) out.push(item);
        }
      }
    }
  }
  return out;
}

export function validateArticleMarkdown(
  rawMd: string,
  expectedSlug: string,
  recordMap: Map<string, ArticleCitationSummary>,
  activeClaimIds?: Set<string> | null
): string[] {
  const label = `articles/${expectedSlug}.md`;
  const errors: string[] = [];
  if (!rawMd.startsWith('---')) {
    return [`${label}: Article Markdown must start with YAML frontmatter (---).`];
  }
  const endIdx = rawMd.indexOf('\n---', 3);
  if (endIdx === -1) {
    return [`${label}: Unclosed YAML frontmatter block.`];
  }
  const fm = rawMd.slice(4, endIdx);
  const body = rawMd.slice(endIdx + 4);

  const caseSlug = extractYamlScalar(fm, 'caseSlug');
  if (caseSlug !== expectedSlug) {
    errors.push(`${label}: Frontmatter caseSlug '${caseSlug}' must match '${expectedSlug}'.`);
  }
  for (const reqField of ['title', 'deck', 'headword', 'pubDate', 'author']) {
    if (!extractYamlScalar(fm, reqField)) {
      errors.push(`${label}: Missing required frontmatter field '${reqField}'.`);
    }
  }
  const pubDate = extractYamlScalar(fm, 'pubDate');
  if (pubDate && !/^\d{4}-\d{2}-\d{2}$/.test(pubDate)) {
    errors.push(`${label}: pubDate '${pubDate}' must use YYYY-MM-DD format.`);
  }
  const authorCitation = extractYamlScalar(fm, 'authorCitation');
  if (!authorCitation || !authorCitation.includes(',')) {
    errors.push(`${label}: Frontmatter authorCitation '${authorCitation}' must use 'Last, First' format.`);
  }

  const leak = rawMd.match(WORKSPACE_LEAK_RE);
  if (leak) {
    errors.push(`${label}: Disallowed workspace/Zenodo token '${leak[0]}' found.`);
  }
  if (RAW_SCORE_RE.test(rawMd)) {
    errors.push(`${label}: Contains raw 4-decimal harness score; strip uncalibrated string scores.`);
  }
  const decYr = rawMd.match(DECIMAL_YEAR_RE);
  if (decYr) {
    errors.push(`${label}: Uses decimal years ('${decYr[0]}'); express spans in years, months, and days.`);
  }

  const bodyCerts = body.match(CERT_ID_RE);
  if (bodyCerts && bodyCerts.length > 0) {
    errors.push(
      `${label}: Article prose body contains raw citation ID '${bodyCerts[0]}'; use quiet /citations/cert-.../ links.`
    );
  }
  const bodyClaims = body.match(CLAIM_ID_RE);
  if (bodyClaims && bodyClaims.length > 0) {
    errors.push(
      `${label}: Article prose body contains raw claim ID '${bodyClaims[0]}'; keep CLM-* in frontmatter claimRefs.`
    );
  }

  const heroCertId = extractYamlScalar(fm, 'heroCertId');
  if (!heroCertId) {
    errors.push(`${label}: Missing required frontmatter field 'heroCertId'.`);
  } else {
    const heroRec = recordMap.get(heroCertId);
    if (!heroRec) {
      errors.push(`${label}: heroCertId '${heroCertId}' does not exist in ${expectedSlug}.json.`);
    } else {
      if (!VERIFIED_LEVELS.has(String(heroRec.verification_level || ''))) {
        errors.push(`${label}: heroCertId '${heroCertId}' must be verified.`);
      }
      if (!heroRec.scan?.hosted_path) {
        errors.push(`${label}: heroCertId '${heroCertId}' must have a hosted pre-1931 R2 scan.`);
      }
    }
  }

  const featuredIds = extractYamlStringList(fm, 'featuredCertIds');
  for (const fcid of featuredIds) {
    const frec = recordMap.get(fcid);
    if (!frec) {
      errors.push(`${label}: featuredCertIds entry '${fcid}' does not exist in ${expectedSlug}.json.`);
    } else {
      if (!VERIFIED_LEVELS.has(String(frec.verification_level || ''))) {
        errors.push(`${label}: featuredCertIds entry '${fcid}' must be verified.`);
      }
      if (!frec.scan?.hosted_path) {
        errors.push(`${label}: featuredCertIds entry '${fcid}' must have a hosted pre-1931 R2 scan.`);
      }
    }
  }

  const allFmCerts = new Set(fm.match(CERT_ID_RE) || []);
  for (const cid of allFmCerts) {
    const rec = recordMap.get(cid);
    if (!rec) {
      errors.push(`${label}: Frontmatter references citation '${cid}' absent from ${expectedSlug}.json.`);
    } else if (!VERIFIED_LEVELS.has(String(rec.verification_level || ''))) {
      errors.push(`${label}: Frontmatter citation '${cid}' must be verified.`);
    }
  }

  const inlineMatches = [...body.matchAll(INLINE_CERT_URL_RE)];
  if (inlineMatches.length < 3) {
    errors.push(`${label}: Article body must include at least 3 inline /citations/cert-.../ source links.`);
  }
  for (const m of inlineMatches) {
    const cid = m[1].toUpperCase();
    const rec = recordMap.get(cid);
    if (!rec) {
      errors.push(`${label}: Inline link '/citations/${m[1]}/' does not exist in ${expectedSlug}.json.`);
    } else if (!VERIFIED_LEVELS.has(String(rec.verification_level || ''))) {
      errors.push(`${label}: Inline-linked citation '${cid}' must be verified.`);
    }
  }

  const claimRefs = extractYamlStringList(fm, 'claimRefs');
  if (claimRefs.length === 0) {
    errors.push(`${label}: Frontmatter 'claimRefs' must list at least 1 active CLM-* proposition.`);
  } else if (activeClaimIds && activeClaimIds.size > 0) {
    for (const clmId of claimRefs) {
      if (!activeClaimIds.has(clmId)) {
        errors.push(`${label}: claimRefs entry '${clmId}' is absent or non-active in public/claims/${expectedSlug}.json.`);
      }
    }
  }

  return errors;
}

async function loadAssetOrGithubJson(env: Env, assetPath: string, repoPath: string): Promise<any | null> {
  if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
    try {
      const resp = await env.ASSETS.fetch(new Request(`https://dragnet.local${assetPath}`));
      if (resp.ok) {
        return await resp.json();
      }
    } catch {
      // Fall through to GitHub API
    }
  }
  if ((env.GITHUB_PAT || '').trim()) {
    const baseBranch = env.GITHUB_BASE_BRANCH || 'main';
    const res = await githubRepoRequest(
      env,
      `/contents/${repoPath}?ref=${encodeURIComponent(baseBranch)}`,
      {},
      true
    );
    if (res.status === 200 && res.data?.content) {
      return JSON.parse(decodeBase64Utf8(res.data.content));
    }
  }
  return null;
}

export async function opGetArticleBrief(env: Env, caseSlugRaw: string) {
  const slug = caseSlugRaw.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    throw new Error(`Invalid case_slug '${caseSlugRaw}'. Expected lowercase kebab-case slug.`);
  }

  const ledger = await loadAssetOrGithubJson(env, `/ledgers/${slug}.json`, `public/ledgers/${slug}.json`);
  if (!ledger || !Array.isArray(ledger.citations)) {
    throw new Error(`Published ledger 'public/ledgers/${slug}.json' not found.`);
  }

  const claimsDoc = await loadAssetOrGithubJson(env, `/claims/${slug}.json`, `public/claims/${slug}.json`);
  const rawClaims: Array<Record<string, any>> = Array.isArray(claimsDoc?.claims) ? claimsDoc.claims : [];

  let hasExistingArticle = false;
  if ((env.GITHUB_PAT || '').trim()) {
    const baseBranch = env.GITHUB_BASE_BRANCH || 'main';
    const artCheck = await githubRepoRequest(
      env,
      `/contents/src/content/articles/${slug}.md?ref=${encodeURIComponent(baseBranch)}`,
      {},
      true
    );
    hasExistingArticle = artCheck.status === 200;
  }

  const verifiedCitations: ArticleCitationSummary[] = (ledger.citations as ArticleCitationSummary[]).filter((c) =>
    VERIFIED_LEVELS.has(String(c.verification_level || ''))
  );

  const summarizeCit = (c: ArticleCitationSummary) => ({
    id: c.id,
    inline_link: `/citations/${String(c.id).toLowerCase()}/`,
    record_type: c.record_type,
    verification_level: c.verification_level,
    date_display: c.date_display,
    publication_year: c.publication_year ?? null,
    attested_form: c.attested_form,
    source_publication: c.source_publication,
    page_and_column: c.page_and_column,
    short_gloss: c.short_gloss,
    verbatim_quote: c.verbatim_quote,
    linguistic_note: c.linguistic_note || null,
    scan_hosted_path: c.scan?.hosted_path || null,
  });

  const activeClaims = rawClaims
    .filter((clm) => clm.lifecycle_status === 'active')
    .map((clm) => ({
      id: clm.id,
      short_label: clm.short_label,
      type: clm.type,
      assessment: clm.assessment,
      review_status: clm.review_status,
      is_principal: Boolean(clm.is_principal),
      statement: clm.statement,
      antedating_baseline: clm.antedating_baseline || null,
      evidence: clm.evidence || [],
    }));

  const attestations = verifiedCitations.filter((c) => c.record_type === 'attestation').map(summarizeCit);
  const contextual = verifiedCitations
    .filter((c) => c.record_type === 'contextual_evidence' || c.record_type === 'hypothesis')
    .map(summarizeCit);
  const rejected = verifiedCitations.filter((c) => c.record_type === 'rejected_lead').map(summarizeCit);

  return {
    schema: 'dragnet-article-editorial-brief-v1',
    case_slug: slug,
    case_number: ledger.case_number || null,
    target_id: ledger.target_id || null,
    headword: ledger.headword || slug,
    has_existing_article: hasExistingArticle,
    prior_art_baselines: ledger.prior_art_baselines || {},
    counts: {
      total_verified: verifiedCitations.length,
      attestations_verified: attestations.length,
      plated_scans_verified: verifiedCitations.filter((c) => Boolean(c.scan?.hosted_path)).length,
      active_claims: activeClaims.length,
    },
    active_claims: activeClaims,
    verified_attestations: attestations,
    verified_contextual_and_hypotheses: contextual,
    verified_rejected_leads: rejected,
    editorial_rules: [
      'Closed-world grounding only: cite exclusively from verified records in this brief.',
      'Never print raw CERT-* or CLM-* tokens in article body prose; weave >= 3 quiet [publication/phrase](/citations/cert-xxxx-xxx/) links.',
      'heroCertId and every featuredCertIds entry must be verified and have a non-null scan_hosted_path.',
      'Keep active CLM-* IDs in frontmatter claimRefs, authorCitation in "Last, First" format, and express spans in natural years/months/days (no decimal years).',
    ],
  };
}

export async function opPublishArticles(env: Env, params: PublishArticlesParams) {
  const items: ArticleSubmissionItem[] = [];
  if (Array.isArray(params.articles) && params.articles.length > 0) {
    items.push(...params.articles);
  } else if (params.case_slug && params.article_markdown) {
    items.push({ case_slug: params.case_slug, article_markdown: params.article_markdown });
  }
  if (items.length === 0) {
    throw new Error('Provide either { case_slug, article_markdown } or a non-empty { articles: [...] } array.');
  }
  if (items.length > 25) {
    throw new Error(`Batch size ${items.length} exceeds maximum of 25 articles per publish call.`);
  }

  const mode: 'pr' | 'commit' = params.mode === 'commit' ? 'commit' : 'pr';
  const overwrite = params.overwrite !== false;
  const baseBranch = env.GITHUB_BASE_BRANCH || 'main';
  const siteOrigin = (env.SITE_ORIGIN || 'https://dragnet.callahan.here').replace(/\/+$/, '');

  const seenSlugs = new Set<string>();
  const normalizedItems: Array<{ slug: string; content: string }> = [];
  for (const item of items) {
    const slug = String(item.case_slug || '').trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new Error(`Invalid case_slug '${item.case_slug}'. Expected lowercase kebab-case slug.`);
    }
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate case_slug '${slug}' in publish_articles payload.`);
    }
    seenSlugs.add(slug);
    const md = String(item.article_markdown || '').replace(/\r\n/g, '\n');
    if (!md.trim()) {
      throw new Error(`Empty article_markdown for '${slug}'.`);
    }
    normalizedItems.push({ slug, content: md.endsWith('\n') ? md : `${md}\n` });
  }

  const baseRefRes = await githubRepoRequest(env, `/git/ref/heads/${encodeURIComponent(baseBranch)}`);
  const baseCommitSha: string = baseRefRes.data.object.sha;
  const baseCommitRes = await githubRepoRequest(env, `/git/commits/${baseCommitSha}`);
  const baseTreeSha: string = baseCommitRes.data.tree.sha;

  const allValidationErrors: string[] = [];
  for (const { slug, content } of normalizedItems) {
    const caseRes = await githubRepoRequest(
      env,
      `/contents/src/content/cases/${slug}.md?ref=${baseCommitSha}`,
      {},
      true
    );
    if (caseRes.status === 404) {
      allValidationErrors.push(
        `articles/${slug}.md: Matching Case File 'src/content/cases/${slug}.md' does not exist on '${baseBranch}'.`
      );
      continue;
    }

    if (!overwrite) {
      const existingArt = await githubRepoRequest(
        env,
        `/contents/src/content/articles/${slug}.md?ref=${baseCommitSha}`,
        {},
        true
      );
      if (existingArt.status === 200) {
        allValidationErrors.push(
          `articles/${slug}.md: Already exists on '${baseBranch}' and overwrite=false.`
        );
        continue;
      }
    }

    const ledgerRes = await githubRepoRequest(
      env,
      `/contents/public/ledgers/${slug}.json?ref=${baseCommitSha}`,
      {},
      true
    );
    if (ledgerRes.status === 404 || !ledgerRes.data?.content) {
      allValidationErrors.push(`articles/${slug}.md: Missing ledger 'public/ledgers/${slug}.json' on '${baseBranch}'.`);
      continue;
    }
    const ledgerData = JSON.parse(decodeBase64Utf8(ledgerRes.data.content));
    const recordMap = new Map<string, ArticleCitationSummary>();
    for (const c of ledgerData.citations || []) {
      if (c && typeof c.id === 'string') recordMap.set(c.id, c);
    }

    const claimsRes = await githubRepoRequest(
      env,
      `/contents/public/claims/${slug}.json?ref=${baseCommitSha}`,
      {},
      true
    );
    const activeClaimIds = new Set<string>();
    if (claimsRes.status === 200 && claimsRes.data?.content) {
      const claimsData = JSON.parse(decodeBase64Utf8(claimsRes.data.content));
      for (const clm of claimsData.claims || []) {
        if (clm && typeof clm.id === 'string' && clm.lifecycle_status === 'active') {
          activeClaimIds.add(clm.id);
        }
      }
    }

    const errs = validateArticleMarkdown(content, slug, recordMap, activeClaimIds);
    allValidationErrors.push(...errs);
  }

  if (allValidationErrors.length > 0) {
    throw new Error(`Pre-publish article validation failed:\n- ${allValidationErrors.join('\n- ')}`);
  }

  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  const committedFiles: string[] = [];
  for (const { slug, content } of normalizedItems) {
    const filePath = `src/content/articles/${slug}.md`;
    const blobRes = await githubRepoRequest(env, '/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: encodeBase64Utf8(content), encoding: 'base64' }),
    });
    treeEntries.push({
      path: filePath,
      mode: '100644',
      type: 'blob',
      sha: blobRes.data.sha,
    });
    committedFiles.push(filePath);
  }

  const newTreeRes = await githubRepoRequest(env, '/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
  });

  const slugs = normalizedItems.map((x) => x.slug);
  const defaultTitle =
    slugs.length === 1
      ? `feat(articles): publish Word Story for ${slugs[0]}`
      : `feat(articles): publish ${slugs.length} Word Stories (${slugs.slice(0, 5).join(', ')}${
          slugs.length > 5 ? ', ...' : ''
        })`;
  const commitTitle = (params.commit_title || '').trim() || defaultTitle;

  const newCommitRes = await githubRepoRequest(env, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({
      message: commitTitle,
      tree: newTreeRes.data.sha,
      parents: [baseCommitSha],
    }),
  });
  const commitSha: string = newCommitRes.data.sha;

  if (mode === 'commit') {
    await githubRepoRequest(env, `/git/refs/heads/${encodeURIComponent(baseBranch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commitSha, force: false }),
    });
    return {
      ok: true,
      mode: 'commit',
      branch: baseBranch,
      commit_sha: commitSha,
      committed_files: committedFiles,
      live_urls: slugs.map((s) => `${siteOrigin}/cases/${s}/`),
    };
  }

  const branchStem = slugs.length === 1 ? slugs[0] : `${slugs[0]}-batch-${slugs.length}`;
  const branchName = `articles/${branchStem}-${commitSha.slice(0, 8)}`;
  await githubRepoRequest(env, '/git/refs', {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: commitSha }),
  });

  const prBodyLines = [
    `## Word Story Publication (${slugs.length} article${slugs.length === 1 ? '' : 's'})`,
    '',
    ...slugs.map((s) => `- \`src/content/articles/${s}.md\` → \`/cases/${s}/\``),
    ...(params.agent_name ? ['', `- **Authoring agent**: \`${params.agent_name}\``] : []),
    '',
    'Pre-validated against live `public/ledgers/*.json` and `public/claims/*.json` on `main`; GitHub Actions CI (`validate-site.mjs` + `validate_submission.py`) will verify the full Astro static build before merge.',
  ];

  const isDraft = Boolean(params.draft ?? false);
  const prRes = await githubRepoRequest(env, '/pulls', {
    method: 'POST',
    body: JSON.stringify({
      title: commitTitle,
      head: branchName,
      base: baseBranch,
      body: prBodyLines.join('\n'),
      draft: isDraft,
    }),
  });

  return {
    ok: true,
    mode: 'pr',
    pr_url: prRes.data.html_url,
    pr_number: prRes.data.number,
    draft: Boolean(prRes.data.draft ?? isDraft),
    branch: branchName,
    commit_sha: commitSha,
    committed_files: committedFiles,
  };
}

export function buildArticleOpenApiPaths() {
  return {
    '/articles/{caseSlug}/brief': {
      get: {
        operationId: 'getArticleBrief',
        summary:
          'Compile a closed-world Pass 4 Editorial Desk brief (verified citations, R2 scan paths, active claims, and hygiene rules) for a published case.',
        'x-openai-isConsequential': false,
        security: [],
        parameters: [{ name: 'caseSlug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Closed-world editorial brief JSON' } },
      },
    },
    '/articles/publish': {
      post: {
        operationId: 'publishArticles',
        summary:
          'Validate one or more plain-English Word Story Markdown files (src/content/articles/{slug}.md) and publish via GitHub PR or direct commit.',
        'x-openai-isConsequential': true,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ARTICLE_TOOLS[1].inputSchema,
            },
          },
        },
        responses: { '200': { description: 'Published GitHub PR or commit receipt' } },
      },
    },
  };
}
