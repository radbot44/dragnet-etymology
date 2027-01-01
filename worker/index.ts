/**
 * DRAgNEt Unified Cloudflare Worker Hub (worker/index.ts)
 * =======================================================
 * Single-repo Worker deployed alongside Astro Static Assets:
 *   1. Stateless MCP Streamable HTTP server at `/mcp` (Claude, Cursor, MCP clients)
 *   2. Matching REST + OpenAPI 3.1 API at `/api/v1/*` (ChatGPT Actions, Gemini, CLI)
 *   3. Edge-cached R2 + Static Assets proof-scan router at `/scans/*`
 *   4. Deterministic phonological scorer & DRAgNEt v3 schema / Trap A-D validator
 *   5. Automated GitHub Pull Request publisher (replaces manual .zip shuttles)
 *
 * Required Worker Secrets (`npx wrangler secret put <NAME>`):
 *   - DRAGNET_API_KEY : Shared Bearer token for AI clients (/mcp and mutating /api/v1/*)
 *   - GITHUB_PAT      : Fine-grained GitHub token on radbot44/dragnet-etymology
 *                       (Contents: Read & write, Pull requests: Read & write)
 */

import { sourceIssues } from '../src/lib/sourceChecks.mjs';
import { caseSourceIssues } from '../src/lib/publicationChecks.mjs';
import { verifyRunReviews } from './review-snapshots.mjs';
import { actorKey } from '../src/lib/reviewPolicy.mjs';
import { ASSIGNMENT_TOOLS, dispatchAssignmentTool } from './agent-assignments.ts';
import { handleSlipsRestQuery, maybeHandleSlipEdgeRoute } from './slips-edge.ts';
import {
  RETRIEVAL_TOOLS,
  buildRetrievalOpenApiPaths,
  dispatchRetrievalTool,
  isRetrievalTool,
  proxyRetrievalArtifact,
} from './archival-retrieval.ts';
import {
  ARTICLE_TOOLS,
  buildArticleOpenApiPaths,
  dispatchArticleTool,
  isArticleTool,
  opGetArticleBrief,
  opPublishArticles,
} from './articles-mcp.ts';
import { activeArticleClaims, validateArticleMarkdown } from '../scripts/article-validation.mjs';

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<{ success: boolean; results?: T[]; meta: Record<string, unknown> }>;
  all<T = Record<string, unknown>>(): Promise<{ success: boolean; results: T[]; meta: Record<string, unknown> }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(
    statements: D1PreparedStatement[]
  ): Promise<Array<{ results?: T[]; success: boolean; meta?: Record<string, unknown> }>>;
}

export interface R2ObjectBody {
  body: ReadableStream;
  size: number;
  etag: string;
  httpEtag: string;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  customMetadata?: Record<string, string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2Bucket {
  head(key: string): Promise<{ size: number; etag: string; customMetadata?: Record<string, string> } | null>;
  get(key: string): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | ReadableStream | string,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
    }
  ): Promise<{ key: string; size: number; etag: string }>;
}

export interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface Env {
  DB: D1Database;
  SCANS: R2Bucket;
  ASSETS: Fetcher;
  DRAGNET_API_KEY?: string;
  GITHUB_PAT?: string;
  GITHUB_REPO?: string;
  GITHUB_BASE_BRANCH?: string;
  SITE_ORIGIN?: string;
  RETRIEVAL_SERVICE_URL?: string;
  RETRIEVAL_API_KEY?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
}

type RecordType = 'attestation' | 'contextual_evidence' | 'hypothesis' | 'rejected_lead';
type VerificationLevel = 'discovered' | 'agent_verified' | 'human_verified' | 'externally_recognized';

export interface CitationInput {
  id: string;
  slug?: string;
  case_slug: string;
  headword: string;
  attested_form: string;
  record_type: RecordType;
  record_subtype?: string | null;
  verification_level: VerificationLevel;
  verified_by_agent?: string | null;
  human_verified_by?: string | null;
  human_verified_date?: string | null;
  external_recognition?: string | null;
  publication_year: number | null;
  date_display: string;
  sort_date: string;
  short_gloss: string;
  source_publication: string;
  source_archive: string;
  source_url: string;
  page_and_column: string;
  verbatim_quote: string;
  masthead_date_verified: boolean;
  source_check?: Record<string, unknown>;
  catalog_year?: number | string | null;
  masthead_year?: number | string | null;
  linguistic_note?: string;
  analysis_notes?: string;
  scan?: {
    hosted_path: string | null;
    rights_status: string;
    rights_note: string;
    rights_cleared?: boolean;
  };
}

// ============================================================================
// 1. Constants, Epistemic Constitution & Validation Regexes
// ============================================================================

const VALID_RECORD_TYPES = new Set<string>(['attestation', 'contextual_evidence', 'hypothesis', 'rejected_lead']);
const VALID_VER_LEVELS = new Set<string>(['discovered', 'agent_verified', 'human_verified', 'externally_recognized']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const WORKSPACE_LEAK_RE =
  /(?:drive\.google\.com|docs\.google\.com|googledrive:\/\/|workspace_drive_folder_id|evidence_scans_folder_id|scan_evidence_drive_id|zenodo)/i;
const RAW_SCORE_RE = /\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity)\s*=\s*\d\.\d{3,4}\b/i;
const DECIMAL_YEAR_RE = /(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)/i;
const CERT_ID_RE = /\bCERT-\d{3,}-\d{3}[A-Za-z]?\b/g;

const SUPPORTED_MCP_VERSIONS = [
  '2026-07-28',
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];

const DRAGNET_CONSTITUTION = [
  'DRAgNEt Historical Lexicography Hub: Check all active runs via get_pipeline_status, inspect targets via get_target_brief, search citations via search_corpus, and score phonetics/OCR via score_phonetics_and_variants. Independent targets may be claimed and progressed concurrently. Pass 1 Proposer (role="proposer") claims QUEUED targets (or reopens NEEDS_PHASE_2 runs in place via resume_phase2_run) and logs candidates at verification_level="discovered"; Pass 2 Red-Team (role="redteam") acquires a per-run AWAITING_AUDIT -> AUDITING_REDTEAM lock with an agent_name distinct from that run\'s proposer, verifies primary scans blindly first (get_target_brief with blind_audit=true), promotes survivors to "agent_verified", and opens Draft GitHub PRs.',
  'Rules:',
  '1. Proposer != Judge & Per-Run Reviewer Lock: Pass 1 submits strictly at verification_level="discovered". Pass 2 must acquire an atomic AUDITING_REDTEAM lock for the selected run using an agent_name distinct from that run\'s proposer_agent, inspect primary scans with blind_audit=true before reading proposer prose, and hold that lock to advance to STAGE_B_PACK_READY or NEEDS_PHASE_2. This lock does not block other runs.',
  '2. Trap A (Serial/Stereotype Misdating): Verify masthead_year on the physical masthead, running header, or copyright leaf rather than catalog metadata alone.',
  '3. Trap B (Dirty-OCR Ghosts): Verify physical ink letter-by-letter on the page scan.',
  '4. Trap C & D (Homographs & Modern Apparatus): Separate proper names/surnames and reject modern preface/editorial hits.',
  '5. Pre-1931 Scan Rights Gate: Only works with publication_year <= 1930 (or explicit rights_cleared=true) may set scan.hosted_path. Post-1930 works must set scan.hosted_path=null and link externally via https:// source_url.',
  '6. Editorial Cleanliness: Express antedatings in natural years, months, and days (never decimal years), omit raw 4-decimal harness scores from Case File prose, and include zero cloud-drive or Zenodo references.',
].join('\n');

// ============================================================================
// 2. Phonological Contact Scorer & OCR Variant Generator (Port of 03_harness)
// ============================================================================

const OCR_SUBS: ReadonlyArray<[string, string]> = [
  ['m', 'rn'], ['m', 'nn'], ['rn', 'm'],
  ['h', 'li'], ['h', 'b'], ['d', 'cl'], ['cl', 'd'],
  ['w', 'vv'], ['e', 'c'], ['c', 'e'],
  ['i', 'l'], ['l', 'i'], ['t', 'l'],
  ['u', 'n'], ['n', 'u'], ['s', 'f'], ['ss', 'fs'],
  ['g', 'q'], ['o', 'a'],
];

const PHONETIC_SUBS: ReadonlyArray<[string, string]> = [
  ['ph', 'f'], ['f', 'ph'], ['sh', 'sch'], ['sh', 's'],
  ['ck', 'k'], ['c', 'k'], ['dg', 'g'], ['j', 'g'], ['g', 'j'],
  ['oo', 'o'], ['o', 'oo'], ['oo', 'ou'], ['oo', 'u'], ['ee', 'ea'], ['ee', 'e'],
  ['ey', 'y'], ['ey', 'ie'], ['y', 'ie'], ['y', 'ey'], ['ie', 'y'],
  ['in', 'ing'], ['ing', 'in'], ['wh', 'w'], ['z', 's'], ['s', 'z'],
  ['ll', 'l'], ['l', 'll'], ['dd', 'd'], ['mm', 'm'],
  ['nn', 'n'], ['gg', 'g'], ['bb', 'b'], ['pp', 'p'], ['tt', 't'],
];

const ARTICULATORY_CLASS: Record<string, string> = {
  p: 'P', b: 'P', f: 'P', v: 'P',
  t: 'T', d: 'T',
  s: 'S', z: 'S', c: 'S', j: 'S',
  k: 'K', g: 'K', q: 'K', x: 'K', h: 'K',
  m: 'N', n: 'N',
  l: 'L', r: 'L',
  w: 'W', y: 'W',
};

function applySinglePassSubs(word: string, rules: ReadonlyArray<[string, string]>): Set<string> {
  const out = new Set<string>();
  const lower = word.toLowerCase();
  for (const [src, dst] of rules) {
    let start = 0;
    while (true) {
      const idx = lower.indexOf(src, start);
      if (idx === -1) break;
      const candidate = lower.slice(0, idx) + dst + lower.slice(idx + src.length);
      if (candidate.length >= 3) out.add(candidate);
      start = idx + 1;
    }
  }
  return out;
}

export function generateOcrVariants(word: string, cap = 80): string[] {
  const base = word.toLowerCase().trim();
  const visited = new Set<string>([base]);
  for (const v of applySinglePassSubs(base, OCR_SUBS)) {
    visited.add(v);
    if (visited.size >= cap) break;
  }
  return Array.from(visited).sort().slice(0, cap);
}

export function generatePhoneticVariants(word: string, cap = 80): string[] {
  const base = word.toLowerCase().trim();
  const variants = new Set<string>([base]);
  for (const v of applySinglePassSubs(base, PHONETIC_SUBS)) variants.add(v);
  const vowels = ['a', 'e', 'i', 'o', 'u'];
  for (let i = 1; i < base.length - 1; i++) {
    const ch = base[i];
    if (vowels.includes(ch)) {
      for (const v of vowels) {
        if (v !== ch) variants.add(base.slice(0, i) + v + base.slice(i + 1));
      }
    }
  }
  if (base.endsWith('s') && base.length > 4) variants.add(base.slice(0, -1));
  else variants.add(`${base}s`);
  if (base.endsWith('e') && base.length > 4) {
    variants.add(`${base.slice(0, -1)}ing`);
    variants.add(`${base}d`);
  }
  return Array.from(variants).sort().slice(0, cap);
}

export function compileDirtyOcrRegexPattern(word: string): string {
  const charClasses: Record<string, string> = {
    a: '[aou]', b: '[bh]', c: '[ce]', d: '(?:d|cl)', e: '[eco]',
    f: '[fsſ]', g: '[gq]', h: '(?:h|li|b)', i: '[il1!]', l: '[li1t]',
    m: '(?:m|rn|nn)', n: '[nu]', o: '[oa0]', r: '[r]', s: '[sfſz]',
    t: '[tl]', u: '[un]', w: '(?:w|vv)', y: '[yv]', z: '[zs]',
  };
  const clean = word.toLowerCase().trim();
  const joiner = '(?:-\\s*\\n\\s*|\\s*-?\\s*)?';

  // Handle common English -y / -ey / -ie / -ies word-final alternations (e.g. doozy/doozie/doozey/doozies)
  let stem = clean;
  let terminalPattern = '';
  if (clean.length >= 4 && (clean.endsWith('ey') || clean.endsWith('ie'))) {
    stem = clean.slice(0, -2);
    terminalPattern = '(?:[eco]?[yv]|[il1!][eco]s?)';
  } else if (clean.length >= 3 && clean.endsWith('y') && !/[aeiou]y$/.test(clean)) {
    stem = clean.slice(0, -1);
    terminalPattern = '(?:[eco]?[yv]|[il1!][eco]s?)';
  }

  const pieces: string[] = [];
  for (let i = 0; i < stem.length; i++) {
    const ch = stem[i];
    if (ch === ' ') {
      pieces.push('\\s+');
    } else if (ch === '-') {
      pieces.push('[-\\s]*');
    } else if ((ch === 'o' || ch === 'e') && stem[i + 1] === ch) {
      // Allow doubled oo/ee to match single o/e (e.g. doozy -> dozy, shebang -> sheebang)
      const cls = charClasses[ch];
      pieces.push(`${cls}(?:${joiner}${cls})?`);
      i += 1;
    } else {
      pieces.push(charClasses[ch] ?? ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    }
  }
  if (terminalPattern) {
    pieces.push(terminalPattern);
  }
  return `\\b${pieces.join(joiner)}(?:e?s)?\\b`;
}

export function compileOrthographicVariantRegex(word: string): string {
  const all = new Set<string>([
    word.toLowerCase().trim(),
    ...generatePhoneticVariants(word, 60),
    ...generateOcrVariants(word, 30),
  ]);
  // Explicitly include -y / -ie / -ey / -ies family across both original stem and oo<->o / ee<->e stems (e.g. doozy -> dozy/dozie/dozey)
  const clean = word.toLowerCase().trim();
  const yStem = clean.endsWith('ey') || clean.endsWith('ie')
    ? clean.slice(0, -2)
    : clean.endsWith('y')
    ? clean.slice(0, -1)
    : null;
  if (yStem && yStem.length >= 2) {
    const candidateStems = new Set<string>([yStem]);
    if (yStem.includes('oo')) candidateStems.add(yStem.replace(/oo/g, 'o'));
    if (yStem.includes('ee')) candidateStems.add(yStem.replace(/ee/g, 'e'));
    for (const st of candidateStems) {
      if (st.length >= 2) {
        for (const suf of ['y', 'ie', 'ey', 'ies', 'eys', 'ys']) {
          all.add(`${st}${suf}`);
        }
      }
    }
  }
  const escaped = Array.from(all)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
    .map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  return `\\b(?:${escaped.join('|')})\\b`;
}

export function extractSenseMilestoneYears(baselineYear: number, baselineSummary: string): {
  earliest_baseline_year: number;
  latest_sense_baseline_year: number;
  sense_milestone_years: number[];
} {
  const found = new Set<number>([baselineYear]);
  const matches = baselineSummary.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/g) || [];
  for (const m of matches) {
    const yr = Number(m);
    // Keep historical attestation/sense years (>= baselineYear and <= 1985, excluding modern citation parentheses > 1995 unless baseline itself is late)
    if (yr >= baselineYear && (yr <= 1985 || yr <= baselineYear + 40)) {
      found.add(yr);
    }
  }
  const sorted = Array.from(found).sort((a, b) => a - b);
  return {
    earliest_baseline_year: sorted[0],
    latest_sense_baseline_year: sorted[sorted.length - 1],
    sense_milestone_years: sorted,
  };
}

export function consonantSkeleton(form: string): string {
  let s = form.toLowerCase().trim();
  const digraphs: ReadonlyArray<[string, string]> = [
    ['tch', 's'], ['sch', 's'], ['sh', 's'], ['ch', 's'],
    ['ph', 'f'], ['th', 't'], ['gh', 'k'], ['ck', 'k'],
    ['ng', 'n'], ['qu', 'k'], ['wh', 'w'],
  ];
  for (const [dg, repl] of digraphs) {
    s = s.split(dg).join(repl);
  }
  const classes: string[] = [];
  for (const ch of s) {
    const cls = ARTICULATORY_CLASS[ch];
    if (cls && classes[classes.length - 1] !== cls) classes.push(cls);
  }
  return classes.join('');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr.push(Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost));
    }
    prev = curr;
  }
  return prev[b.length];
}

export function scorePhonologicalContact(
  englishHeadword: string,
  donorForm: string,
  donorAttestedYear?: number | null,
  englishBaselineYear?: number | null
) {
  const skelEn = consonantSkeleton(englishHeadword);
  const skelDo = consonantSkeleton(donorForm);
  const dist = levenshtein(skelEn, skelDo);
  const maxLen = Math.max(skelEn.length, skelDo.length, 1);
  const similarity = Number((1 - dist / maxLen).toFixed(4));
  const chronologyPlausible =
    donorAttestedYear != null && englishBaselineYear != null
      ? donorAttestedYear <= englishBaselineYear
      : true;
  return {
    english_headword: englishHeadword,
    donor_form: donorForm,
    english_skeleton: skelEn,
    donor_skeleton: skelDo,
    skeleton_edit_distance: dist,
    skeleton_similarity: similarity,
    chronology_plausible: chronologyPlausible,
    candidate_viable: chronologyPlausible && similarity >= 0.6,
  };
}

// ============================================================================
// 3. Deterministic Helpers (Auth, Crypto, Validation, GitHub REST API)
// ============================================================================

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
    'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
      ...extraHeaders,
    },
  });
}

function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ua = enc.encode(a);
  const ub = enc.encode(b);
  if (ua.byteLength !== ub.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < ua.byteLength; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

function resolveCanonicalOrigin(url: URL, env: Env): string {
  return (env.SITE_ORIGIN || `${url.protocol}//${url.host}`).replace(/\/+$/, '');
}

// Keep the pre-move issuer working on its original host. Only these configured
// origins may serve OAuth; never turn an arbitrary request host into an issuer.
const LEGACY_SERVICE_ORIGIN = 'https://dragnet.tch.one';

function resolveServiceOrigin(url: URL, env: Env): string | null {
  const siteOrigin = env.SITE_ORIGIN?.replace(/\/+$/, '');
  if (url.origin === LEGACY_SERVICE_ORIGIN) return LEGACY_SERVICE_ORIGIN;
  if (siteOrigin && url.origin === siteOrigin) return siteOrigin;
  return null;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeText(text: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(text));
}

function base64UrlDecodeText(b64u: string): string {
  const padLen = (4 - (b64u.length % 4)) % 4;
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function importOAuthHmacKey(secret: string): Promise<CryptoKey> {
  const keyData = new TextEncoder().encode(`dragnet-mcp-oauth-v1:${secret}`);
  return crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signOAuthJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const headerB64 = base64UrlEncodeText(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncodeText(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importOAuthHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(sig))}`;
}

async function verifyOAuthJwt(token: string, secret: string): Promise<Record<string, any> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const key = await importOAuthHmacKey(secret);
    const signingInput = `${parts[0]}.${parts[1]}`;
    const padLen = (4 - (parts[2].length % 4)) % 4;
    const sigBin = atob(parts[2].replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen));
    const sigBytes = new Uint8Array(sigBin.length);
    for (let i = 0; i < sigBin.length; i++) sigBytes[i] = sigBin.charCodeAt(i);
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(signingInput));
    if (!valid) return null;
    const payload = JSON.parse(base64UrlDecodeText(parts[1])) as Record<string, any>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    return payload;
  } catch {
    return null;
  }
}

async function pkceChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64UrlEncodeBytes(new Uint8Array(digest));
}

function isAllowedOAuthRedirectUri(rawUri: string): boolean {
  try {
    const u = new URL(rawUri);
    if (u.protocol === 'https:') {
      if (u.hostname === 'chatgpt.com' || u.hostname.endsWith('.chatgpt.com')) return true;
      if (u.hostname === 'openai.com' || u.hostname.endsWith('.openai.com')) return true;
      if (u.hostname === 'claude.ai' || u.hostname === 'claude.com') return true;
      if (u.hostname === 'oauth-redirect.googleusercontent.com') return true;
    }
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildWwwAuthenticateHeader(origin: string): string {
  return `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="dragnet:read dragnet:write offline_access"`;
}

async function checkBearerAuth(request: Request, env: Env, url?: URL): Promise<Response | null> {
  const configured = (env.DRAGNET_API_KEY || '').trim();
  if (!configured) {
    return jsonResponse(
      { error: 'Server misconfigured: DRAGNET_API_KEY secret is not set on this Worker.' },
      500
    );
  }
  const reqUrl = url || new URL(request.url);
  const origin = resolveServiceOrigin(reqUrl, env);

  // 1. Optional capability path `/mcp/<DRAGNET_API_KEY>` for clients using "No authentication"
  if (reqUrl.pathname.startsWith('/mcp/')) {
    const seg = decodeURIComponent(reqUrl.pathname.slice('/mcp/'.length)).replace(/\/+$/, '');
    if (seg && timingSafeEqualString(seg, configured)) {
      return null;
    }
  }

  // 2. Authorization: Bearer <DRAGNET_API_KEY | signed_oauth_access_token>
  const header = request.headers.get('Authorization') || '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (m) {
    const token = m[1].trim();
    if (timingSafeEqualString(token, configured)) {
      return null;
    }
    const jwt = await verifyOAuthJwt(token, configured);
    if (origin && jwt && jwt.token_use === 'access' && jwt.iss === origin && jwt.aud === `${origin}/mcp`) {
      return null;
    }
  }

  return jsonResponse({ error: 'Unauthorized: valid Bearer token or OAuth 2.1 authorization required.' }, 401, {
    'WWW-Authenticate': origin ? buildWwwAuthenticateHeader(origin) : 'Bearer',
  });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest('SHA-256', ab);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function isWebpMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  return (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50   // WEBP
  );
}

async function validateCitationForUpsert(
  raw: CitationInput,
  role: 'proposer' | 'redteam' | 'human',
  env: Env
): Promise<{ normalized: CitationInput; scanBytes: number | null; scanSha256: string | null; errors: string[] }> {
  const errors: string[] = [];
  const c: CitationInput = {
    ...raw,
    slug: raw.slug || raw.case_slug,
    record_subtype: raw.record_subtype ?? null,
    verified_by_agent: raw.verified_by_agent ?? null,
    human_verified_by: raw.human_verified_by ?? null,
    human_verified_date: raw.human_verified_date ?? null,
    external_recognition: raw.external_recognition ?? null,
    catalog_year: raw.catalog_year ?? null,
    masthead_year: raw.masthead_year ?? null,
    linguistic_note: raw.linguistic_note ?? '',
    analysis_notes: raw.analysis_notes ?? '',
    // Enforce Proposer != Judge automatically on Pass 1 submissions
    verification_level: role === 'proposer' ? 'discovered' : raw.verification_level,
  };

  errors.push(...sourceIssues(c, role !== 'proposer'));
  if (!c.id || !/^CERT-\d{3,}-\d{3}[A-Za-z]?$/.test(c.id)) {
    errors.push(`Invalid citation id '${c.id}' (expected CERT-<block>-<seq>, e.g. CERT-10300-107).`);
  }
  if (!c.case_slug) errors.push(`${c.id}: Missing case_slug.`);
  if (!c.headword) errors.push(`${c.id}: Missing headword.`);
  if (!c.attested_form) errors.push(`${c.id}: Missing attested_form.`);
  if (!c.sort_date) errors.push(`${c.id}: Missing sort_date (YYYY-MM-DD).`);
  if (!VALID_RECORD_TYPES.has(c.record_type)) {
    errors.push(`${c.id}: Invalid record_type '${c.record_type}'.`);
  }
  if (!VALID_VER_LEVELS.has(c.verification_level)) {
    errors.push(`${c.id}: Invalid verification_level '${c.verification_level}'.`);
  }
  if (c.verification_level === 'human_verified' && (!c.human_verified_by || !c.human_verified_date)) {
    errors.push(`${c.id}: human_verified requires human_verified_by and human_verified_date.`);
  }
  if (c.verification_level === 'externally_recognized' && !c.external_recognition) {
    errors.push(`${c.id}: externally_recognized requires external_recognition.`);
  }
  if (
    (c.record_type === 'attestation' || c.record_type === 'hypothesis') &&
    !String(c.source_url || '').startsWith('https://')
  ) {
    errors.push(`${c.id}: ${c.record_type} requires an https:// source_url.`);
  }
  if (c.record_type === 'attestation' && c.verification_level !== 'discovered') {
    if ((c.verbatim_quote || '').trim().length < 40) {
      errors.push(`${c.id}: Promoted attestation requires verbatim_quote >= 40 characters.`);
    }
  }

  const serialized = JSON.stringify(c);
  const leak = serialized.match(WORKSPACE_LEAK_RE);
  if (leak) {
    errors.push(`${c.id}: Disallowed workspace/Zenodo reference '${leak[0]}' inside citation JSON.`);
  }

  let scanBytes: number | null = null;
  let scanSha256: string | null = null;
  const hosted = c.scan?.hosted_path ?? null;

  if (hosted) {
    if (!hosted.startsWith(`/scans/${c.case_slug}/`) || !hosted.endsWith('.webp')) {
      errors.push(`${c.id}: scan.hosted_path must match '/scans/${c.case_slug}/${c.id}.webp'.`);
    }
    if (typeof c.publication_year === 'number' && c.publication_year > 1930 && c.scan?.rights_cleared !== true) {
      errors.push(
        `${c.id}: Post-1930 work (${c.publication_year}) cannot set scan.hosted_path unless rights_cleared=true.`
      );
    }
    const r2Key = hosted.replace(/^\/+/, '');
    const head = await env.SCANS.head(r2Key);
    if (!head) {
      errors.push(`${c.id}: Scan '${hosted}' not found in R2 bucket; upload via upload_proof_scan first.`);
    } else {
      if (head.size > MAX_IMAGE_BYTES) {
        errors.push(`${c.id}: Scan '${hosted}' exceeds 5 MB (${head.size} bytes).`);
      }
      scanBytes = head.size;
      scanSha256 = head.customMetadata?.sha256 ?? null;
    }
  } else {
    c.scan = c.scan ?? {
      hosted_path: null,
      rights_status:
        typeof c.publication_year === 'number' && c.publication_year > 1930
          ? 'external_link_post_1930'
          : 'no_scan_attached',
      rights_note: 'Linked externally via source_url.',
    };
  }

  return { normalized: c, scanBytes, scanSha256, errors };
}

function validateCaseMarkdown(rawMd: string, expectedSlug: string, knownCertIds: Set<string>): string[] {
  const errors: string[] = [];
  if (!rawMd.startsWith('---')) {
    errors.push('Case Markdown must start with YAML frontmatter (---).');
    return errors;
  }
  const endIdx = rawMd.indexOf('\n---', 3);
  if (endIdx === -1) {
    errors.push('Unclosed YAML frontmatter block in Case Markdown.');
    return errors;
  }
  const fm = rawMd.slice(4, endIdx);
  const slugMatch = fm.match(/^ledgerSlug:\s*['"]?([^'"\n]+)['"]?$/m);
  if (!slugMatch || slugMatch[1].trim() !== expectedSlug) {
    errors.push(`Frontmatter ledgerSlug must equal '${expectedSlug}'.`);
  }
  const authorMatch = fm.match(/^authorCitation:\s*['"]?([^'"\n]+)['"]?$/m);
  if (!authorMatch || !authorMatch[1].includes(',')) {
    errors.push("Frontmatter authorCitation must use 'Last, First' format (e.g. 'Callahan, Joshua').");
  }
  const leak = rawMd.match(WORKSPACE_LEAK_RE);
  if (leak) errors.push(`Disallowed workspace/Zenodo token '${leak[0]}' in Case Markdown.`);
  if (RAW_SCORE_RE.test(rawMd)) {
    errors.push('Case Markdown contains raw 4-decimal harness score; strip uncalibrated string scores.');
  }
  const decYr = rawMd.match(DECIMAL_YEAR_RE);
  if (decYr) {
    errors.push(`Case Markdown uses decimal years ('${decYr[0]}'); use natural years, months, and days.`);
  }
  const refs = new Set(rawMd.match(CERT_ID_RE) || []);
  for (const ref of refs) {
    if (!knownCertIds.has(ref)) {
      errors.push(`Case Markdown references '${ref}' which does not exist in D1 citations for '${expectedSlug}'.`);
    }
  }
  return errors;
}

// ============================================================================
// 4. Core Business Operations (Shared by BOTH /mcp and /api/v1/*)
// ============================================================================

async function opGetPipelineStatus(env: Env, queueLimit = 10) {
  const countsRes = await env.DB.prepare(
    'SELECT status, COUNT(*) as count FROM targets GROUP BY status'
  ).all<{ status: string; count: number }>();
  const metaRow = await env.DB.prepare(
    "SELECT value FROM pipeline_meta WHERE key = 'next_open_block'"
  ).first<{ value: string }>();
  const activeRuns = await env.DB.prepare(
    `SELECT run_id, block_number, target_id, slug, headword, status, proposer_agent, redteam_agent, pr_url, started_at, updated_at
     FROM runs
     WHERE status IN ('CLAIMING_DISCOVERY', 'AWAITING_AUDIT', 'AUDITING_REDTEAM')
     ORDER BY updated_at DESC, block_number DESC`
  ).all();
  const nextQueued = await env.DB.prepare(
    `SELECT queue_rank, priority_band, target_id, headword, slug, category, etymology_status, baseline_year
     FROM targets
     WHERE status = 'QUEUED' AND priority_band != 'OFF_BOARD'
     ORDER BY queue_rank ASC LIMIT ?`
  )
    .bind(Math.min(Math.max(queueLimit, 1), 50))
    .all();

  const statusCounts: Record<string, number> = {};
  let totalTargets = 0;
  for (const r of countsRes.results) {
    statusCounts[r.status] = r.count;
    totalTargets += Number(r.count || 0);
  }

  return {
    total_targets: totalTargets,
    next_open_block: Number(metaRow?.value || 3000),
    status_counts: statusCounts,
    active_runs: activeRuns.results,
    // Deprecated compatibility alias. New clients should use active_runs.
    active_run: activeRuns.results[0] ?? null,
    up_next_queue: nextQueued.results,
  };
}

async function opGetTargetBrief(env: Env, slugOrId: string, opts: { blind_audit?: boolean } = {}) {
  const clean = slugOrId.trim();
  const blindAudit = Boolean(opts.blind_audit);
  const target = await env.DB.prepare(
    `SELECT * FROM targets WHERE target_id = ? OR slug = ? LIMIT 1`
  )
    .bind(clean.toUpperCase(), clean.toLowerCase())
    .first<Record<string, unknown>>();
  if (!target) throw new Error(`Target '${slugOrId}' not found in D1 targets table.`);

  const headword = String(target.headword);
  const baselineYear = Number(target.baseline_year);
  const citeSelectSql = blindAudit
    ? `SELECT
         id, attested_form, record_type, verification_level, publication_year, sort_date,
         json_extract(record_json, '$.date_display') AS date_display,
         json_extract(record_json, '$.catalog_year') AS catalog_year,
         json_extract(record_json, '$.masthead_year') AS masthead_year,
         masthead_date_verified,
         json_extract(record_json, '$.source_publication') AS source_publication,
         json_extract(record_json, '$.source_archive') AS source_archive,
         json_extract(record_json, '$.page_and_column') AS page_and_column,
         json_extract(record_json, '$.verbatim_quote') AS verbatim_quote,
         source_url,
         scan_hosted_path, scan_bytes, scan_sha256
       FROM citations WHERE target_id = ? ORDER BY sort_date ASC, id ASC`
    : `SELECT
         id, attested_form, record_type, verification_level, publication_year, sort_date,
         json_extract(record_json, '$.date_display') AS date_display,
         json_extract(record_json, '$.catalog_year') AS catalog_year,
         json_extract(record_json, '$.masthead_year') AS masthead_year,
         masthead_date_verified,
         json_extract(record_json, '$.source_check') AS source_check,
         json_extract(record_json, '$.short_gloss') AS short_gloss,
         json_extract(record_json, '$.source_publication') AS source_publication,
         json_extract(record_json, '$.source_archive') AS source_archive,
         json_extract(record_json, '$.page_and_column') AS page_and_column,
         json_extract(record_json, '$.verbatim_quote') AS verbatim_quote,
         json_extract(record_json, '$.linguistic_note') AS linguistic_note,
         json_extract(record_json, '$.analysis_notes') AS analysis_notes,
         source_url,
         scan_hosted_path, scan_bytes, scan_sha256
       FROM citations WHERE target_id = ? ORDER BY sort_date ASC, id ASC`;

  const existingCites = await env.DB.prepare(citeSelectSql)
    .bind(target.target_id)
    .all<Record<string, unknown>>();

  const runSelectSql = blindAudit
    ? `SELECT run_id, block_number, status, proposer_agent, redteam_agent, pr_url, updated_at
       FROM runs WHERE target_id = ? ORDER BY block_number DESC LIMIT 1`
    : `SELECT run_id, block_number, status, proposer_agent, redteam_agent, dossier_markdown, monograph_markdown, audit_report_markdown, notes, pr_url, updated_at, article_markdown IS NOT NULL AS article_saved
       FROM runs WHERE target_id = ? ORDER BY block_number DESC LIMIT 1`;

  const latestRunRaw = await env.DB.prepare(runSelectSql)
    .bind(target.target_id)
    .first<Record<string, unknown>>();
  const latestRun = latestRunRaw
    ? blindAudit
      ? { ...latestRunRaw, blind_audit: true }
      : latestRunRaw
    : null;

  const baselineSummary = String(target.baseline_summary || '');
  const priorAuditContext = String(target.prior_audit_context || '');
  const milestones = extractSenseMilestoneYears(baselineYear, baselineSummary);
  const preBaselineEndYear = Math.max(1650, milestones.earliest_baseline_year - 1);
  const hasSecondarySenseWindow = milestones.latest_sense_baseline_year > milestones.earliest_baseline_year;

  const chronAmUrl =
    `https://www.loc.gov/collections/chronicling-america/?ops=~&qs=${encodeURIComponent(headword)}` +
    `&dates=1770/${preBaselineEndYear}&fo=json&c=25`;
  const iaQuery = `("${headword}") AND mediatype:(texts) AND date:[1650-01-01 TO ${preBaselineEndYear}-12-31]`;

  const secondarySenseWindow = hasSecondarySenseWindow
    ? {
        window_years: `${milestones.earliest_baseline_year}..${milestones.latest_sense_baseline_year}`,
        note: 'Covers sense/part-of-speech milestones after earliest_baseline_year (e.g. nominal vs. adjectival or figurative shifts noted in baseline_summary).',
        chronicling_america_sense_window_url:
          `https://www.loc.gov/collections/chronicling-america/?ops=~&qs=${encodeURIComponent(headword)}` +
          `&dates=${milestones.earliest_baseline_year}/${milestones.latest_sense_baseline_year}&fo=json&c=25`,
        internet_archive_sense_window_query:
          `("${headword}") AND mediatype:(texts) AND date:[${milestones.earliest_baseline_year}-01-01 TO ${milestones.latest_sense_baseline_year}-12-31]`,
      }
    : null;

  return {
    blind_audit: blindAudit,
    target,
    baseline_windows: {
      earliest_baseline_year: milestones.earliest_baseline_year,
      latest_sense_baseline_year: milestones.latest_sense_baseline_year,
      sense_milestone_years: milestones.sense_milestone_years,
      pre_baseline_cutoff_year: preBaselineEndYear,
      secondary_sense_window: secondarySenseWindow,
    },
    phonetics_and_ocr: {
      consonant_skeleton: consonantSkeleton(headword),
      dirty_ocr_regex: compileDirtyOcrRegexPattern(headword),
      phonetic_orthographic_regex: compileOrthographicVariantRegex(headword),
      ocr_variants: generateOcrVariants(headword, 40),
      phonetic_variants: generatePhoneticVariants(headword, 40),
      chronicling_america_pre_cutoff_url: chronAmUrl,
      internet_archive_pre_cutoff_query: iaQuery,
      secondary_sense_queries: secondarySenseWindow,
    },
    prior_art_gate: {
      has_prior_audit_context: priorAuditContext.trim().length > 0,
      prior_audit_context: priorAuditContext || null,
      mandatory_step_0_checklist: [
        'Audit OED Online, Green\'s Dictionary of Slang, Lighter (HDAS), DARE, and Etymonline for sense-by-sense and POS-by-POS baseline dates before claiming any antedating.',
        'Search ADS-L archives, Wordorigins.org (Dave Wilton), Language Log, World Wide Words (Michael Quinion), Barry Popik, and Comments on Etymology (Gerald Cohen) to credit prior independent discoveries.',
        'Cross-check target.prior_audit_context and existing_citations so previously killed OCR/masthead mirages (Traps A-D) are not resurrected.',
      ],
    },
    existing_citations: existingCites.results.map(row => ({
      ...row,
      masthead_date_verified: row.masthead_date_verified === 1,
      source_check: typeof row.source_check === 'string' ? JSON.parse(row.source_check) : undefined,
    })),
    latest_run: latestRun ?? null,
    operating_constitution: DRAGNET_CONSTITUTION,
  };
}

async function opClaimNextTarget(
  env: Env,
  opts: {
    target_id?: string;
    slug?: string;
    headword?: string;
    category?: string;
    etymology_status?: string;
    baseline_year?: number;
    baseline_region?: string;
    baseline_summary?: string;
    open_question?: string;
    agent_name?: string;
    force?: boolean;
  }
) {
  const rawTidIn = opts.target_id?.trim().toUpperCase();
  let targetId = rawTidIn && rawTidIn !== 'AUTO' ? rawTidIn : undefined;
  const rawSlugSource = (opts.slug || opts.headword || '').trim().toLowerCase();
  const normalizedSlug = rawSlugSource.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const ts = nowIso();

  if (normalizedSlug) {
    const existingBySlug = await env.DB.prepare(
      'SELECT target_id, headword, slug, status FROM targets WHERE slug = ? LIMIT 1'
    )
      .bind(normalizedSlug)
      .first<{ target_id: string; headword: string; slug: string; status: string }>();

    if (existingBySlug) {
      targetId = String(existingBySlug.target_id);
      if (existingBySlug.status !== 'QUEUED') {
        const nextStep = existingBySlug.status === 'NEEDS_PHASE_2' ? ' Use resume_phase2_run to reopen it.' : '';
        throw new Error(
          `Target ${existingBySlug.target_id} (${existingBySlug.headword}) has status '${existingBySlug.status}' and is not QUEUED.${nextStep}`
        );
      }
    } else {
      // Off-board headword: auto-register an internal OFF_BOARD row (preserving TGT-001..166 for open-questions.json).
      await env.DB.prepare(
        `INSERT OR IGNORE INTO pipeline_meta (key, value, updated_at)
         SELECT 'next_offboard_target_num',
                CAST(MAX(167, COALESCE(MAX(CAST(SUBSTR(target_id, 5) AS INTEGER)) + 1, 167)) AS TEXT),
                ?
         FROM targets
         WHERE target_id GLOB 'TGT-[0-9]*'`
      )
        .bind(ts)
        .run();

      let allocatedTid: string | undefined;
      const mReq = targetId ? targetId.match(/^TGT-(\d{3,})$/) : null;
      if (mReq && Number(mReq[1]) >= 167) {
        const reqNum = Number(mReq[1]);
        const collision = await env.DB.prepare('SELECT 1 AS hit FROM targets WHERE target_id = ? LIMIT 1')
          .bind(targetId)
          .first<{ hit: number }>();
        if (!collision) {
          allocatedTid = targetId;
          await env.DB.prepare(
            `UPDATE pipeline_meta
             SET value = CAST(MAX(CAST(value AS INTEGER), ?) AS TEXT), updated_at = ?
             WHERE key = 'next_offboard_target_num'`
          )
            .bind(reqNum + 1, ts)
            .run();
        }
      }

      while (!allocatedTid) {
        const tAlloc = await env.DB.prepare(
          `UPDATE pipeline_meta
           SET value = CAST(value AS INTEGER) + 1, updated_at = ?
           WHERE key = 'next_offboard_target_num'
           RETURNING CAST(value AS INTEGER) - 1 AS tnum`
        )
          .bind(ts)
          .first<{ tnum: number }>();
        if (!tAlloc || !Number.isSafeInteger(Number(tAlloc.tnum))) {
          throw new Error("Off-board target allocator unavailable; 'next_offboard_target_num' was not updated.");
        }
        const cand = `TGT-${String(Number(tAlloc.tnum)).padStart(3, '0')}`;
        const collision = await env.DB.prepare('SELECT 1 AS hit FROM targets WHERE target_id = ? LIMIT 1')
          .bind(cand)
          .first<{ hit: number }>();
        if (!collision) allocatedTid = cand;
      }

      const hw = (opts.headword || '').trim() || normalizedSlug.replace(/-/g, ' ');
      const cat = (opts.category || '').trim() || 'vernacular_slang';
      const etyStatus = (opts.etymology_status || '').trim() || 'origin_unknown';
      const bYear =
        typeof opts.baseline_year === 'number' && Number.isInteger(opts.baseline_year) && opts.baseline_year > 0
          ? opts.baseline_year
          : 1900;

      await env.DB.prepare(
        `INSERT OR IGNORE INTO targets (
           target_id, queue_rank, priority_band, headword, slug, category,
           etymology_status, baseline_year, baseline_region, baseline_summary,
           open_question, prior_audit_context, consonant_skeleton, dirty_ocr_regex,
           search_variants_json, status, updated_at
         ) VALUES (?, 999999, 'OFF_BOARD', ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'QUEUED', ?)`
      )
        .bind(
          allocatedTid,
          hw,
          normalizedSlug,
          cat,
          etyStatus,
          bYear,
          (opts.baseline_region || '').trim(),
          (opts.baseline_summary || '').trim(),
          (opts.open_question || '').trim(),
          consonantSkeleton(hw),
          compileDirtyOcrRegexPattern(hw),
          JSON.stringify(generateOcrVariants(hw, 40)),
          ts
        )
        .run();

      const resolvedOffboard = await env.DB.prepare(
        'SELECT target_id, headword, status FROM targets WHERE slug = ? LIMIT 1'
      )
        .bind(normalizedSlug)
        .first<{ target_id: string; headword: string; status: string }>();
      if (!resolvedOffboard) {
        throw new Error(`Failed to register off-board target for slug '${normalizedSlug}'.`);
      }
      if (resolvedOffboard.status !== 'QUEUED') {
        throw new Error(
          `Target ${resolvedOffboard.target_id} (${resolvedOffboard.headword}) has status '${resolvedOffboard.status}' and is not QUEUED.`
        );
      }
      targetId = String(resolvedOffboard.target_id);
    }
  } else if (targetId) {
    const requestedTarget = await env.DB.prepare('SELECT target_id, headword, status FROM targets WHERE target_id = ? LIMIT 1')
      .bind(targetId)
      .first<{ target_id: string; headword: string; status: string }>();
    if (!requestedTarget) throw new Error(`Target '${targetId}' not found.`);
    if (requestedTarget.status !== 'QUEUED') {
      const nextStep = requestedTarget.status === 'NEEDS_PHASE_2' ? ' Use resume_phase2_run to reopen it.' : '';
      throw new Error(
        `Target ${requestedTarget.target_id} (${requestedTarget.headword}) has status '${requestedTarget.status}' and is not QUEUED.${nextStep}`
      );
    }
  } else {
    const queuedTarget = await env.DB.prepare(
      "SELECT target_id FROM targets WHERE status = 'QUEUED' AND priority_band != 'OFF_BOARD' ORDER BY queue_rank ASC LIMIT 1"
    ).first<{ target_id: string }>();
    if (!queuedTarget) throw new Error('No eligible QUEUED target found.');
  }

  // UPDATE ... RETURNING allocates a distinct block even when several claims
  // arrive at the same time. A failed target claim may leave a harmless gap.
  const allocation = await env.DB.prepare(
    `UPDATE pipeline_meta
     SET value = CAST(value AS INTEGER) + 100, updated_at = ?
     WHERE key = 'next_open_block'
     RETURNING CAST(value AS INTEGER) - 100 AS block_number`
  )
    .bind(ts)
    .first<{ block_number: number }>();
  if (!allocation) throw new Error("Run block allocator is unavailable; 'next_open_block' was not updated.");
  const blockNumber = Number(allocation.block_number);
  if (!Number.isSafeInteger(blockNumber)) throw new Error('Run block allocator returned an invalid block number.');

  const targetPredicate = targetId
    ? 'target_id = ? AND status = \'QUEUED\''
    : `target_id = (SELECT target_id FROM targets WHERE status = 'QUEUED' AND priority_band != 'OFF_BOARD' ORDER BY queue_rank ASC LIMIT 1)
       AND status = 'QUEUED'`;
  const targetBindings = targetId ? [blockNumber, ts, targetId] : [blockNumber, ts];

  // D1 batch is a serial transaction. Selecting the queue head inside the
  // conditional UPDATE means concurrent default claims take different targets.
  const claimResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE targets
       SET status = 'CLAIMING_DISCOVERY',
           assigned_block = ?,
           updated_at = ?
       WHERE ${targetPredicate}
       RETURNING target_id, slug, headword, assigned_block`
    ).bind(...targetBindings),
    env.DB.prepare(
      `INSERT INTO runs (run_id, block_number, target_id, slug, headword, status, proposer_agent, started_at, updated_at)
       SELECT 'RUN-' || assigned_block || '-' || slug,
              assigned_block, target_id, slug, headword, 'CLAIMING_DISCOVERY', ?, ?, ?
       FROM targets
       WHERE status = 'CLAIMING_DISCOVERY'
         AND assigned_block = ?`
    ).bind(opts.agent_name || 'mcp-proposer', ts, ts, blockNumber),
  ]);

  const claimedTarget = (claimResults[0]?.results?.[0] || null) as
    | { target_id: string; slug: string; headword: string; assigned_block: number }
    | null;
  if (!claimedTarget) {
    if (targetId) {
      const target = await env.DB.prepare('SELECT target_id, headword, status FROM targets WHERE target_id = ? LIMIT 1')
        .bind(targetId)
        .first<{ target_id: string; headword: string; status: string }>();
      if (!target) throw new Error(`Target '${targetId}' not found.`);
      const nextStep = target.status === 'NEEDS_PHASE_2' ? ' Use resume_phase2_run to reopen it.' : '';
      throw new Error(`Target ${target.target_id} (${target.headword}) has status '${target.status}' and is not QUEUED.${nextStep}`);
    }
    throw new Error('No eligible QUEUED target found.');
  }
  if (
    Number(claimResults[0]?.meta?.changes ?? 0) !== 1 ||
    Number(claimResults[1]?.meta?.changes ?? 0) !== 1
  ) {
    throw new Error(`Atomic claim failed for target '${claimedTarget.target_id}'; refresh the queue and retry.`);
  }

  if (Number(claimedTarget.assigned_block) !== blockNumber) {
    throw new Error(`Allocated block mismatch for target '${claimedTarget.target_id}'.`);
  }
  const slug = String(claimedTarget.slug);
  const runId = `RUN-${blockNumber}-${slug}`;
  const brief = await opGetTargetBrief(env, String(claimedTarget.target_id));
  return {
    claimed_run: {
      run_id: runId,
      block_number: blockNumber,
      certificate_id_prefix: `CERT-${blockNumber}-`,
      target_id: claimedTarget.target_id,
      headword: claimedTarget.headword,
      slug,
      status: 'CLAIMING_DISCOVERY',
    },
    brief,
  };
}

async function opResumePhase2Run(
  env: Env,
  opts: { run_id_or_slug: string; agent_name: string }
) {
  const runKey = String(opts.run_id_or_slug || '').trim();
  const agentName = String(opts.agent_name || '').trim();
  if (!runKey) throw new Error('run_id_or_slug is required (e.g. "RUN-3000-doozy", "doozy", or "TGT-029").');
  if (!agentName) throw new Error('agent_name is required to resume a NEEDS_PHASE_2 run.');

  const run = await env.DB.prepare(
    `SELECT * FROM runs
     WHERE run_id = ? OR UPPER(target_id) = ? OR LOWER(slug) = ?
     ORDER BY block_number DESC LIMIT 1`
  )
    .bind(runKey, runKey.toUpperCase(), runKey.toLowerCase())
    .first<Record<string, unknown>>();

  if (!run) {
    throw new Error(`No existing run found matching '${runKey}'.`);
  }
  if (String(run.status) !== 'NEEDS_PHASE_2') {
    if (String(run.status) === 'CLAIMING_DISCOVERY' && String(run.proposer_agent || '') === agentName) {
      const brief = await opGetTargetBrief(env, String(run.target_id));
      return {
        resumed_run: {
          run_id: run.run_id,
          block_number: Number(run.block_number),
          certificate_id_prefix: `CERT-${run.block_number}-`,
          target_id: run.target_id,
          headword: run.headword,
          slug: run.slug,
          status: 'CLAIMING_DISCOVERY',
          proposer_agent: agentName,
        },
        brief,
      };
    }
    throw new Error(
      `Run '${run.run_id}' (${run.headword}) has status '${run.status}'; only 'NEEDS_PHASE_2' runs can be resumed in place.`
    );
  }

  const ts = nowIso();
  const resumeResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE targets
       SET status = 'CLAIMING_DISCOVERY', updated_at = ?
       WHERE target_id = ? AND status = 'NEEDS_PHASE_2'
         AND assigned_block = (SELECT block_number FROM runs WHERE run_id = ? AND status = 'NEEDS_PHASE_2')`
    ).bind(ts, run.target_id, run.run_id),
    env.DB.prepare(
      `UPDATE runs
       SET status = 'CLAIMING_DISCOVERY', proposer_agent = ?, redteam_agent = NULL, updated_at = ?
       WHERE run_id = ? AND status = 'NEEDS_PHASE_2'
         AND EXISTS (SELECT 1 FROM targets WHERE target_id = ? AND status = 'CLAIMING_DISCOVERY'
                     AND assigned_block = runs.block_number)`
    ).bind(agentName, ts, run.run_id, run.target_id),
  ]);

  if (
    Number(resumeResults[0]?.meta?.changes ?? 0) !== 1 ||
    Number(resumeResults[1]?.meta?.changes ?? 0) !== 1
  ) {
    throw new Error(`Concurrency conflict: run '${run.run_id}' was concurrently resumed or modified by another agent.`);
  }

  const brief = await opGetTargetBrief(env, String(run.target_id));
  return {
    resumed_run: {
      run_id: run.run_id,
      block_number: Number(run.block_number),
      certificate_id_prefix: `CERT-${run.block_number}-`,
      target_id: run.target_id,
      headword: run.headword,
      slug: run.slug,
      status: 'CLAIMING_DISCOVERY',
      proposer_agent: agentName,
    },
    brief,
  };
}

async function opUploadProofScan(
  env: Env,
  params: {
    case_slug: string;
    cert_id: string;
    publication_year: number;
    rights_cleared?: boolean;
    image_base64?: string;
    fetch_from_url?: string;
  }
) {
  if (!/^CERT-\d{3,}-\d{3}[A-Za-z]?$/.test(params.cert_id)) {
    throw new Error(`Invalid cert_id '${params.cert_id}' (expected CERT-<block>-<seq>, e.g. CERT-10300-107).`);
  }
  if (!/^(?:[a-z0-9-]+|slips\/pack-\d{5,})$/.test(params.case_slug)) {
    throw new Error(`Invalid case_slug '${params.case_slug}'.`);
  }
  if (params.publication_year > 1930 && params.rights_cleared !== true) {
    throw new Error(
      `Pre-1931 Scan Rights Gate: publication_year ${params.publication_year} > 1930 may not be hosted without rights_cleared=true.`
    );
  }

  let bytes: Uint8Array;
  if (params.image_base64) {
    bytes = decodeBase64Bytes(params.image_base64);
  } else if (params.fetch_from_url) {
    if (!params.fetch_from_url.startsWith('https://')) {
      throw new Error('fetch_from_url must use https://.');
    }
    const resp = await fetch(params.fetch_from_url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)',
      },
    });
    if (!resp.ok) throw new Error(`Failed to fetch image from URL (HTTP ${resp.status}).`);
    bytes = new Uint8Array(await resp.arrayBuffer());
  } else {
    throw new Error('Provide either image_base64 (WebP bytes) or fetch_from_url.');
  }

  if (!isWebpMagic(bytes)) {
    throw new Error(
      'Uploaded scan must be encoded in WebP format (RIFF....WEBP header). Convert PNG/JPEG crops to WebP before uploading.'
    );
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`WebP scan exceeds 5 MB limit (${bytes.byteLength} bytes).`);
  }

  const digest = await sha256Hex(bytes);
  const prefix = `scans/${params.case_slug}/${params.cert_id}`;
  const legacyKey = `${prefix}.webp`;
  const legacy = await env.SCANS.head(legacyKey);
  // Reuse an identical published plate so its existing review fingerprints stay valid.
  let legacyDigest = legacy?.customMetadata?.sha256;
  if (legacy && !legacyDigest && legacy.size === bytes.byteLength) {
    const original = await env.SCANS.get(legacyKey);
    if (original) legacyDigest = await sha256Hex(new Uint8Array(await original.arrayBuffer()));
  }
  const r2Key = legacyDigest === digest ? legacyKey : `${prefix}.${digest}.webp`;
  if (r2Key !== legacyKey && !(await env.SCANS.head(r2Key))) {
    await env.SCANS.put(r2Key, bytes, {
      httpMetadata: {
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        sha256: digest,
        publication_year: String(params.publication_year),
        cert_id: params.cert_id,
      },
    });
  }

  const hostedPath = `/${r2Key}`;
  return {
    hosted_path: hostedPath,
    r2_key: r2Key,
    bytes: bytes.byteLength,
    sha256: digest,
    scan_object: {
      hosted_path: hostedPath,
      rights_status: params.publication_year <= 1930 ? 'us_public_domain_pre_1931' : 'rights_cleared',
      rights_note:
        params.publication_year <= 1930
          ? `Published ${params.publication_year} (on or before Dec. 31, 1930); in the United States public domain. WebP proof scan hosted in R2.`
          : `Rights explicitly cleared for ${params.publication_year} scan.`,
    },
  };
}

async function opUpsertCitations(
  env: Env,
  params: {
    target_id: string;
    run_id?: string;
    agent_name?: string;
    role: 'proposer' | 'redteam' | 'human';
    citations: CitationInput[];
  }
) {
  if (!Array.isArray(params.citations) || params.citations.length === 0) {
    throw new Error('citations array must contain at least one CitationRecord.');
  }
  const target = await env.DB.prepare('SELECT target_id, slug FROM targets WHERE target_id = ? LIMIT 1')
    .bind(params.target_id.toUpperCase())
    .first<{ target_id: string; slug: string }>();
  if (!target) throw new Error(`Unknown target_id '${params.target_id}'.`);

  const callerAgent = String(params.agent_name || '').trim();
  const associatedRun = params.run_id
    ? await env.DB.prepare(
        'SELECT run_id, target_id, status, proposer_agent, redteam_agent FROM runs WHERE run_id = ? LIMIT 1'
      )
        .bind(params.run_id)
        .first<Record<string, unknown>>()
    : await env.DB.prepare(
        'SELECT run_id, target_id, status, proposer_agent, redteam_agent FROM runs WHERE target_id = ? ORDER BY block_number DESC LIMIT 1'
      )
        .bind(target.target_id)
        .first<Record<string, unknown>>();

  if (params.run_id && !associatedRun) {
    throw new Error(`Run '${params.run_id}' not found.`);
  }
  if (associatedRun && String(associatedRun.target_id) !== target.target_id) {
    throw new Error(`Run '${associatedRun.run_id}' does not belong to target '${target.target_id}'.`);
  }

  if (params.role === 'proposer' && associatedRun) {
    const rStatus = String(associatedRun.status);
    if (rStatus !== 'CLAIMING_DISCOVERY') {
      throw new Error(
        `Proposer citations may only be upserted while run '${associatedRun.run_id}' is in 'CLAIMING_DISCOVERY' (current status: '${rStatus}'). ` +
          (rStatus === 'NEEDS_PHASE_2' ? 'Call resume_phase2_run first to reopen this run safely in place.' : '')
      );
    }
    const propOwner = String(associatedRun.proposer_agent || '').trim();
    if (callerAgent && propOwner && callerAgent !== propOwner) {
      throw new Error(
        `Proposer lock mismatch: run '${associatedRun.run_id}' is owned by '${propOwner}', not '${callerAgent}'.`
      );
    }
  }

  if (params.role === 'redteam' && !associatedRun)
    throw new Error('Red-Team citations require an independently claimed run.');
  if (params.role === 'redteam' && associatedRun) {
    const rStatus = String(associatedRun.status);
    if (rStatus !== 'AUDITING_REDTEAM') {
      throw new Error(
        `Red-Team citations may only be upserted after acquiring the 'AUDITING_REDTEAM' lock via save_run_artifacts_and_advance (current status of '${associatedRun.run_id}': '${rStatus}').`
      );
    }
    const rtOwner = String(associatedRun.redteam_agent || '').trim();
    if (!callerAgent || !rtOwner || callerAgent !== rtOwner || !actorKey(associatedRun.proposer_agent) ||
        actorKey(callerAgent) === actorKey(associatedRun.proposer_agent)) {
      throw new Error(
        `Single-reviewer lock mismatch: run '${associatedRun.run_id}' is locked in AUDITING_REDTEAM by '${rtOwner}', not '${callerAgent}'.`
      );
    }
  }

  const allErrors: string[] = [];
  const stmts: D1PreparedStatement[] = [];
  const ts = nowIso();

  for (const raw of params.citations) {
    const { normalized, scanBytes, scanSha256, errors } = await validateCitationForUpsert(raw, params.role, env);
    if (errors.length) {
      allErrors.push(...errors);
      continue;
    }
    stmts.push(
      env.DB.prepare(
        `INSERT INTO citations (
          id, target_id, case_slug, run_id, headword, attested_form,
          record_type, record_subtype, verification_level, publication_year,
          sort_date, source_url, masthead_date_verified, scan_hosted_path,
          scan_bytes, scan_sha256, record_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          run_id = excluded.run_id,
          attested_form = excluded.attested_form,
          record_type = excluded.record_type,
          record_subtype = excluded.record_subtype,
          verification_level = excluded.verification_level,
          publication_year = excluded.publication_year,
          sort_date = excluded.sort_date,
          source_url = excluded.source_url,
          masthead_date_verified = excluded.masthead_date_verified,
          scan_hosted_path = excluded.scan_hosted_path,
          scan_bytes = COALESCE(excluded.scan_bytes, citations.scan_bytes),
          scan_sha256 = COALESCE(excluded.scan_sha256, citations.scan_sha256),
          record_json = excluded.record_json,
          updated_at = excluded.updated_at`
      ).bind(
        normalized.id,
        target.target_id,
        normalized.case_slug,
        params.run_id ?? null,
        normalized.headword,
        normalized.attested_form,
        normalized.record_type,
        normalized.record_subtype ?? null,
        normalized.verification_level,
        normalized.publication_year,
        normalized.sort_date,
        normalized.source_url,
        normalized.masthead_date_verified ? 1 : 0,
        normalized.scan?.hosted_path ?? null,
        scanBytes,
        scanSha256,
        JSON.stringify(normalized),
        ts
      )
    );
  }

  if (allErrors.length > 0) {
    throw new Error(`Citation validation failed (${allErrors.length} error(s)):\n- ${allErrors.join('\n- ')}`);
  }

  await env.DB.batch(stmts);
  return {
    upserted_count: stmts.length,
    target_id: target.target_id,
    enforced_role: params.role,
  };
}

async function loadRunCitations(env: Env, slug: string) {
  return env.DB.prepare(
    `SELECT id, scan_hosted_path, scan_bytes, scan_sha256, record_json
     FROM citations WHERE case_slug = ? ORDER BY sort_date ASC, id ASC`
  )
    .bind(slug)
    .all<RunCitation>();
}

interface RunCitation {
  id: string;
  scan_hosted_path: string | null;
  scan_bytes: number | null;
  scan_sha256: string | null;
  record_json: string;
}

// Use the same D1 evidence at certification and publication. An unuploaded
// scan path in record_json cannot stand in for an R2 upload.
function validateRunArticle(
  article: unknown, slug: string, rows: RunCitation[], claims: unknown
): string[] {
  if (typeof article !== 'string' || !article.trim()) return ['article_markdown must be nonempty Markdown.'];
  const records = new Map(rows.map(row => {
    const record = JSON.parse(row.record_json);
    return [row.id, { ...record, scan: { ...record.scan, hosted_path: row.scan_hosted_path } }] as const;
  }));
  const ledger = typeof claims === 'string' ? JSON.parse(claims) : claims;
  return validateArticleMarkdown(article, slug, records, activeArticleClaims(ledger, slug));
}

async function opSaveRunArtifactsAndAdvance(
  env: Env,
  params: {
    run_id: string;
    next_status:
      | 'CLAIMING_DISCOVERY'
      | 'AWAITING_AUDIT'
      | 'AUDITING_REDTEAM'
      | 'STAGE_B_PACK_READY'
      | 'NEEDS_PHASE_2';
    agent_name?: string;
    dossier_markdown?: string;
    monograph_markdown?: string;
    audit_report_markdown?: string;
    case_markdown?: string;
    article_markdown?: string;
    oed_slips_markdown?: string;
    claims_json?: Record<string, unknown> | string;
    prior_art_baselines?: Record<string, unknown>;
    corpus_search_summary?: Record<string, unknown>;
    best_verified_year?: number;
    notes?: string;
  }
) {
  const run = await env.DB.prepare('SELECT * FROM runs WHERE run_id = ? LIMIT 1')
    .bind(params.run_id)
    .first<Record<string, unknown>>();
  if (!run) throw new Error(`Run '${params.run_id}' not found.`);

  const slug = String(run.slug);
  const targetId = String(run.target_id);
  const currentStatus = String(run.status);
  const agentName = String(params.agent_name || '').trim();
  const proposerAgent = String(run.proposer_agent || '').trim();
  const redteamAgent = String(run.redteam_agent || '').trim();

  // Enforce strict state-machine transitions, Proposer != Judge independence, and per-run reviewer locks
  let whereClause = '';
  let whereBinds: unknown[] = [];
  let nextRedteamAgent: string | null = null;

  if (params.next_status === 'CLAIMING_DISCOVERY') {
    if (currentStatus === 'NEEDS_PHASE_2') {
      throw new Error(
        `Run '${params.run_id}' is closed as 'NEEDS_PHASE_2'. Call resume_phase2_run to reopen this run in place; other runs may remain active.`
      );
    }
    if (currentStatus !== 'CLAIMING_DISCOVERY') {
      throw new Error(`Invalid state transition '${currentStatus}' -> 'CLAIMING_DISCOVERY' for '${params.run_id}'.`);
    }
    if (proposerAgent && agentName && agentName !== proposerAgent) {
      throw new Error(`Proposer lock mismatch: '${params.run_id}' is owned by '${proposerAgent}', not '${agentName}'.`);
    }
    whereClause = `run_id = ? AND status = 'CLAIMING_DISCOVERY' AND (proposer_agent IS NULL OR ? = '' OR proposer_agent = ?)`;
    whereBinds = [params.run_id, agentName, agentName];
  } else if (params.next_status === 'AWAITING_AUDIT') {
    if (currentStatus !== 'CLAIMING_DISCOVERY' && currentStatus !== 'AWAITING_AUDIT') {
      throw new Error(`Invalid state transition '${currentStatus}' -> 'AWAITING_AUDIT' for '${params.run_id}'.`);
    }
    if (proposerAgent && agentName && agentName !== proposerAgent) {
      throw new Error(`Proposer lock mismatch: '${params.run_id}' is owned by '${proposerAgent}', not '${agentName}'.`);
    }
    whereClause = `run_id = ? AND status IN ('CLAIMING_DISCOVERY', 'AWAITING_AUDIT') AND (proposer_agent IS NULL OR ? = '' OR proposer_agent = ?)`;
    whereBinds = [params.run_id, agentName, agentName];
  } else if (params.next_status === 'AUDITING_REDTEAM') {
    if (!agentName) {
      throw new Error(`agent_name is required to acquire the single-reviewer 'AUDITING_REDTEAM' lock on '${params.run_id}'.`);
    }
    if (!actorKey(proposerAgent) || actorKey(agentName) === actorKey(proposerAgent)) {
      throw new Error(
        `Reviewer independence violation: redteam agent_name '${agentName}' cannot match proposer_agent '${proposerAgent}'. ` +
          `Execute Pass 2 from an independent task/session with a distinct reviewer agent_name.`
      );
    }
    if (currentStatus === 'AUDITING_REDTEAM' && redteamAgent && redteamAgent !== agentName) {
      throw new Error(
        `Single-reviewer lock conflict: run '${params.run_id}' is already locked in 'AUDITING_REDTEAM' by '${redteamAgent}'.`
      );
    }
    if (currentStatus !== 'AWAITING_AUDIT' && currentStatus !== 'AUDITING_REDTEAM') {
      throw new Error(
        `Invalid state transition '${currentStatus}' -> 'AUDITING_REDTEAM' for '${params.run_id}' (run must be 'AWAITING_AUDIT').`
      );
    }
    nextRedteamAgent = agentName;
    whereClause = `run_id = ? AND (status = 'AWAITING_AUDIT' OR (status = 'AUDITING_REDTEAM' AND redteam_agent = ?))`;
    whereBinds = [params.run_id, agentName];
  } else if (params.next_status === 'STAGE_B_PACK_READY' || params.next_status === 'NEEDS_PHASE_2') {
    if (!agentName) {
      throw new Error(
        `agent_name is required when finalizing '${params.run_id}' from 'AUDITING_REDTEAM' to '${params.next_status}'.`
      );
    }
    if (currentStatus !== 'AUDITING_REDTEAM') {
      throw new Error(
        `Invalid state transition '${currentStatus}' -> '${params.next_status}' for '${params.run_id}': acquire the 'AUDITING_REDTEAM' lock first.`
      );
    }
    if (!actorKey(proposerAgent) || actorKey(agentName) === actorKey(proposerAgent))
      throw new Error('Reviewer independence violation at certification.');
    if (!redteamAgent || redteamAgent !== agentName) {
      throw new Error(
        `Single-reviewer lock conflict: run '${params.run_id}' is locked by '${redteamAgent}', not '${agentName}'.`
      );
    }
    nextRedteamAgent = agentName;
    whereClause = `run_id = ? AND status = 'AUDITING_REDTEAM' AND (redteam_agent IS NULL OR redteam_agent = ?)`;
    whereBinds = [params.run_id, agentName];
  } else {
    throw new Error(`Unsupported next_status '${params.next_status}'.`);
  }

  if (params.article_markdown !== undefined && params.next_status !== 'STAGE_B_PACK_READY') {
    throw new Error('article_markdown belongs to the final STAGE_B_PACK_READY submission.');
  }
  if (params.claims_json != null || params.case_markdown || params.next_status === 'STAGE_B_PACK_READY') {
    const md = params.case_markdown || String(run.case_markdown || '');
    if (!md) {
      throw new Error('Advancing to STAGE_B_PACK_READY requires case_markdown (src/content/cases/{slug}.md).');
    }
    const citeRows = await loadRunCitations(env, slug);
    const knownIds = new Set(citeRows.results.map((r) => r.id));
    if (knownIds.size === 0) {
      throw new Error(`Cannot mark STAGE_B_PACK_READY: zero citations stored for case_slug '${slug}'.`);
    }
    const mdErrs = validateCaseMarkdown(md, slug, knownIds);
    const article = params.article_markdown ?? run.article_markdown;
    if (article != null && params.next_status === 'STAGE_B_PACK_READY') {
      mdErrs.push(...validateRunArticle(article, slug, citeRows.results, params.claims_json ?? run.claims_json));
    }
    if (params.next_status === 'STAGE_B_PACK_READY') {
      mdErrs.push(...caseSourceIssues(citeRows.results.map(r => JSON.parse(r.record_json)),
        params.claims_json ?? run.claims_json, {
          'case.md': md, 'article.md': article,
          'monograph.md': params.monograph_markdown ?? run.monograph_markdown,
          'oed_slips.md': params.oed_slips_markdown ?? run.oed_slips_markdown,
          'audit_report.md': params.audit_report_markdown ?? run.audit_report_markdown,
        }));
    }
    if (mdErrs.length > 0) {
      throw new Error(`Run artifacts failed validation:\n- ${mdErrs.join('\n- ')}`);
    }
    await verifyRunReviews(params.claims_json ?? run.claims_json, citeRows.results);
  }

  const ts = nowIso();
  const casRes = await env.DB.prepare(
    `UPDATE runs SET
      status = ?,
      redteam_agent = COALESCE(?, redteam_agent),
      dossier_markdown = COALESCE(?, dossier_markdown),
      monograph_markdown = COALESCE(?, monograph_markdown),
      audit_report_markdown = COALESCE(?, audit_report_markdown),
      case_markdown = COALESCE(?, case_markdown),
      article_markdown = COALESCE(?, article_markdown),
      oed_slips_markdown = COALESCE(?, oed_slips_markdown),
      claims_json = COALESCE(?, claims_json),
      prior_art_baselines_json = COALESCE(?, prior_art_baselines_json),
      corpus_search_summary_json = COALESCE(?, corpus_search_summary_json),
      notes = COALESCE(?, notes),
      updated_at = ?
    WHERE ${whereClause}`
  )
    .bind(
      params.next_status,
      nextRedteamAgent,
      params.dossier_markdown ?? null,
      params.monograph_markdown ?? null,
      params.audit_report_markdown ?? null,
      params.case_markdown ?? null,
      params.article_markdown ?? null,
      params.oed_slips_markdown ?? null,
      params.claims_json
        ? typeof params.claims_json === 'string'
          ? params.claims_json
          : JSON.stringify(params.claims_json, null, 2)
        : null,
      params.prior_art_baselines ? JSON.stringify(params.prior_art_baselines) : null,
      params.corpus_search_summary ? JSON.stringify(params.corpus_search_summary) : null,
      params.notes ?? null,
      ts,
      ...whereBinds
    )
    .run();

  if (Number(casRes.meta?.changes ?? 0) !== 1) {
    throw new Error(
      `Atomic CAS lock conflict on '${params.run_id}': run status or reviewer lock was concurrently changed by another agent.`
    );
  }

  await env.DB.prepare(
    `UPDATE targets SET
      status = CASE WHEN status = 'EMBARGOED_UNDER_REVIEW' THEN status ELSE ? END,
      best_verified_year = COALESCE(?, best_verified_year),
      years_antedated = CASE
        WHEN ? IS NOT NULL AND baseline_year > ? THEN baseline_year - ?
        ELSE years_antedated
      END,
      updated_at = ?
    WHERE target_id = ?`
  )
    .bind(
      params.next_status,
      params.best_verified_year ?? null,
      params.best_verified_year ?? null,
      params.best_verified_year ?? null,
      params.best_verified_year ?? null,
      ts,
      targetId
    )
    .run();

  return {
    run_id: params.run_id,
    target_id: targetId,
    slug,
    status: params.next_status,
    proposer_agent: proposerAgent || null,
    redteam_agent: nextRedteamAgent || redteamAgent || null,
    article_saved: Boolean(params.article_markdown ?? run.article_markdown),
    updated_at: ts,
  };
}

async function githubApi(env: Env, endpoint: string, init: RequestInit = {}) {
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
      'User-Agent': 'DRAgNEt-Cloudflare-Worker/3.4',
      ...(init.headers || {}),
    },
  });
  const text = await resp.text();
  const data = text ? JSON.parse(text) : {};
  if (!resp.ok) {
    throw new Error(`GitHub API ${endpoint} failed (HTTP ${resp.status}): ${data.message || text}`);
  }
  return data;
}

// The Actions token can push the isolated branch but cannot open PRs here.
// Accept only an existing one-file branch. No arbitrary paths, refs or PR text.
async function openEditorialDraft(env: Env, kind: 'claim' | 'citation', args: { batch: string; commit: string; flags: string[] }) {
  const { batch, commit, flags } = args;
  const pattern = kind === 'claim' ? /^CLM-\d+-\d{3}$/ : /^CERT-\d+-\d+[a-z]?$/i;
  if (typeof batch !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(batch) ||
      batch.startsWith('claims-') !== (kind === 'claim') ||
      typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit) ||
      !Array.isArray(flags) || flags.length > 1000 ||
      flags.some(id => typeof id !== 'string' || !pattern.test(id))) {
    throw new Error('Invalid editorial draft request');
  }
  const branch = 'codex/' + kind + '-editorial-' + batch;
  const base = env.GITHUB_BASE_BRANCH || 'main';
  const repo = env.GITHUB_REPO || 'radbot44/dragnet-etymology';
  const lookup = new URLSearchParams({ state: 'all', base, head: repo.split('/')[0] + ':' + branch });
  const prior = (await githubApi(env, '/pulls?' + lookup)).find(
    (pr: { head: { repo?: { full_name: string } } }) => pr.head.repo?.full_name.toLowerCase() === repo.toLowerCase()
  );
  if (prior) {
    if (prior.head.sha !== commit || (prior.state !== 'open' && !prior.merged_at)) {
      throw new Error('Inspect existing editorial PR ' + prior.html_url);
    }
    return { pr_url: prior.html_url, status: prior.merged_at ? 'ALREADY_MERGED' : 'PR_OPENED' };
  }
  const diff = await githubApi(env, '/compare/' + encodeURIComponent(base) + '...' + encodeURIComponent(branch));
  if (diff.commits?.length !== 1 || diff.commits[0].sha !== commit ||
      diff.files?.length !== 1 || diff.files[0].status !== 'added' ||
      diff.files[0].filename !== 'src/data/' + kind + '-editorial/' + batch + '.json') {
    throw new Error('Expected one matching editorial commit and one added batch file');
  }
  const pr = await githubApi(env, '/pulls', {
    method: 'POST',
    body: JSON.stringify({
      base, head: branch, draft: true, title: 'Review ' + kind + ' copy for ' + batch,
      body: 'Editorial display text and review decisions only. Research ledgers are unchanged.\n\n' +
        'Flagged for separate source review — ' + (flags.join(', ') || 'none'),
    }),
  });
  return { pr_url: pr.html_url, status: 'PR_OPENED' };
}

async function opOpenCasePullRequest(
  env: Env,
  params: { run_id: string; agent_name?: string; pr_title?: string; draft?: boolean; article_markdown?: string }
) {
  const run = await env.DB.prepare('SELECT * FROM runs WHERE run_id = ? LIMIT 1')
    .bind(params.run_id)
    .first<Record<string, unknown>>();
  if (!run) throw new Error(`Run '${params.run_id}' not found.`);

  const currentStatus = String(run.status);
  if (currentStatus !== 'STAGE_B_PACK_READY' && currentStatus !== 'PR_OPENED') {
    throw new Error(
      `Run '${params.run_id}' must be in 'STAGE_B_PACK_READY' before opening a pull request (current status: '${currentStatus}').`
    );
  }
  const callerAgent = String(params.agent_name || '').trim();
  const rtOwner = String(run.redteam_agent || '').trim();
  if (callerAgent && rtOwner && callerAgent !== rtOwner) {
    throw new Error(
      `Single-reviewer lock mismatch: run '${params.run_id}' was certified by '${rtOwner}', not '${callerAgent}'.`
    );
  }

  const target = await env.DB.prepare('SELECT * FROM targets WHERE target_id = ? LIMIT 1')
    .bind(run.target_id)
    .first<Record<string, unknown>>();
  if (!target) throw new Error(`Target '${run.target_id}' not found.`);
  if (target.status === 'EMBARGOED_UNDER_REVIEW') {
    throw new Error(`Target ${target.target_id} (${target.headword}) is EMBARGOED_UNDER_REVIEW; refusing public PR.`);
  }

  const slug = String(run.slug);
  const blockNum = Number(run.block_number);
  const caseMd = String(run.case_markdown || '');
  if (!caseMd) throw new Error(`Run '${params.run_id}' has no case_markdown; call save_run_artifacts_and_advance first.`);

  const citeRows = await loadRunCitations(env, slug);
  if (citeRows.results.length === 0) {
    throw new Error(`No citations found in D1 for case_slug '${slug}'.`);
  }

  const knownIds = new Set(citeRows.results.map((r) => r.id));
  const lintErrors = validateCaseMarkdown(caseMd, slug, knownIds);
  const articleMd = params.article_markdown ?? run.article_markdown;
  if (articleMd != null) {
    lintErrors.push(...validateRunArticle(articleMd, slug, citeRows.results, run.claims_json));
  }
  lintErrors.push(...caseSourceIssues(citeRows.results.map(r => JSON.parse(r.record_json)), run.claims_json, {
    'case.md': caseMd, 'article.md': articleMd, 'monograph.md': run.monograph_markdown,
    'oed_slips.md': run.oed_slips_markdown, 'audit_report.md': run.audit_report_markdown,
  }));
  if (lintErrors.length > 0) {
    throw new Error(`Pre-PR validation failed:\n- ${lintErrors.join('\n- ')}`);
  }

  if (!actorKey(rtOwner) || !actorKey(run.proposer_agent) || actorKey(rtOwner) === actorKey(run.proposer_agent))
    throw new Error('Reviewer independence violation at publication.');
  await verifyRunReviews(run.claims_json, citeRows.results);

  // Acquire atomic PR lock in pipeline_meta (compatible with existing D1 runs.status CHECK constraint)
  const prLockKey = `opening_pr_lock:${params.run_id}`;
  const lockTs = nowIso();
  const lockOwner = crypto.randomUUID();
  const expiredBefore = new Date(Date.now() - 10 * 60_000).toISOString();
  const lockRes = await env.DB.prepare(
    `INSERT INTO pipeline_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE
     SET value = excluded.value, updated_at = excluded.updated_at
     WHERE pipeline_meta.updated_at < ?`
  )
    .bind(prLockKey, lockOwner, lockTs, expiredBefore)
    .run();
  if (Number(lockRes.meta?.changes ?? 0) !== 1) {
    throw new Error(`Concurrency conflict: another request is already opening a pull request for '${params.run_id}'.`);
  }

  const baseBranch = env.GITHUB_BASE_BRANCH || 'main';
  const branchName = `case/${blockNum}-${slug}`;
  const recordPullRequest = async (pr: { html_url: string; number: number; draft?: boolean }, committedFiles: string[]) => {
    const ts = nowIso();
    if (currentStatus !== 'PR_OPENED') {
      await env.DB.batch([
        env.DB.prepare(`UPDATE runs SET status = 'PR_OPENED', pr_url = ?, pr_number = ?, updated_at = ? WHERE run_id = ?`).bind(
          pr.html_url,
          pr.number,
          ts,
          params.run_id
        ),
        env.DB.prepare(`UPDATE targets SET status = 'PR_OPENED', latest_pr_url = ?, updated_at = ? WHERE target_id = ?`).bind(
          pr.html_url,
          ts,
          run.target_id
        ),
      ]);
    }

    return {
      pr_url: pr.html_url,
      pr_number: pr.number,
      draft: Boolean(pr.draft ?? (params.draft ?? true)),
      branch: branchName,
      committed_files: committedFiles,
    };
  };

  try {
  const repo = env.GITHUB_REPO || 'radbot44/dragnet-etymology';
  const lookup = new URLSearchParams({ state: 'all', base: baseBranch, head: `${repo.split('/')[0]}:${branchName}` });
  const prior = (await githubApi(env, `/pulls?${lookup}`)).find(
    (item: { head: { repo?: { full_name: string } }; state: string; merged_at?: string }) =>
      item.head.repo?.full_name.toLowerCase() === repo.toLowerCase() && (item.state === 'open' || item.merged_at)
  );
  if (prior) {
    const paths: string[] = [];
    for (let page = 1; ; page++) {
      const files = await githubApi(env, `/pulls/${prior.number}/files?per_page=100&page=${page}`);
      paths.push(...files.map((file: { filename: string }) => file.filename));
      if (files.length < 100) break;
    }
    return await recordPullRequest(prior, paths);
  }
  if (currentStatus === 'PR_OPENED') throw new Error(`Recorded pull request is closed: ${run.pr_url}`);
  const ledgerPayload = {
    schema_version: '3.0',
    ledger_id: slug,
    case_number: `Case ${blockNum}`,
    target_id: String(run.target_id),
    headword: String(run.headword),
    publication_status: 'working_paper',
    publication_status_note:
      'Open working paper; primary-source citations and composite proof scans verified through DRAgNEt two-pass Proposer and Red-Team audit.',
    updated_at: nowIso().slice(0, 10),
    prior_art_baselines: JSON.parse(String(run.prior_art_baselines_json || '{}')),
    corpus_search_summary: JSON.parse(String(run.corpus_search_summary_json || '{}')),
    citations: citeRows.results.map((r) => JSON.parse(r.record_json)),
  };

  const baseRef = await githubApi(env, `/git/ref/heads/${baseBranch}`);
  const baseCommitSha: string = baseRef.object.sha;
  const baseCommit = await githubApi(env, `/git/commits/${baseCommitSha}`);
  const baseTreeSha: string = baseCommit.tree.sha;

  // Fetch current open-questions.json & r2-scan-manifest.json from base branch to merge cleanly
  async function readRepoJson(filePath: string) {
    const f = await githubApi(env, `/contents/${filePath}?ref=${baseCommitSha}`);
    return JSON.parse(new TextDecoder().decode(decodeBase64Bytes(f.content)));
  }

  const openQuestions = await readRepoJson('public/data/open-questions.json');
  if (!Array.isArray(openQuestions?.targets) || !openQuestions.targets.length) {
    throw new Error('Invalid open-questions registry in base commit.');
  }
  const isOffBoard = String(target.priority_band || '') === 'OFF_BOARD';
  let matchedBoardTarget = false;
  if (!isOffBoard) {
    for (const t of openQuestions.targets) {
      if (t.target_id === run.target_id && (!t.case_slug || t.case_slug === slug)) {
        t.status = 'published_case';
        t.case_slug = slug;
        matchedBoardTarget = true;
      }
    }
    if (matchedBoardTarget) {
      openQuestions.updated_at = nowIso().slice(0, 10);
    }
  }

  // Build a per-case R2 scan manifest (public/data/r2-scan-manifests/{slug}.json)
  // so concurrent case PRs never conflict on the shared r2-scan-manifest.json file.
  const caseR2Entries: Array<[string, { bytes: number; sha256: string }]> = [];
  for (const row of citeRows.results) {
    const hostedPath = row.scan_hosted_path;
    if (!hostedPath) continue;

    let bytes = row.scan_bytes;
    let digest = row.scan_sha256;
    if (bytes === null || !Number.isInteger(bytes) || bytes <= 0 || bytes > MAX_IMAGE_BYTES ||
        !digest || !/^[a-f0-9]{64}$/i.test(digest)) {
      const scan = await env.SCANS.get(hostedPath.replace(/^\/+/, ''));
      if (!scan || scan.size <= 0 || scan.size > MAX_IMAGE_BYTES) {
        throw new Error(`${row.id}: Cannot verify SHA-256 for '${hostedPath}'. A readable R2 scan within the 5 MB limit is required.`);
      }
      bytes = scan.size;
      digest = await sha256Hex(new Uint8Array(await scan.arrayBuffer()));
    }
    caseR2Entries.push([hostedPath, { bytes, sha256: digest.toLowerCase() }]);
  }
  caseR2Entries.sort((a, b) => a[0].localeCompare(b[0]));
  const caseR2Manifest: Record<string, { bytes: number; sha256: string }> = Object.fromEntries(caseR2Entries);

  const filesToCommit: Array<{ path: string; content: string }> = [
    { path: `public/ledgers/${slug}.json`, content: `${JSON.stringify(ledgerPayload, null, 2)}\n` },
    { path: `src/content/cases/${slug}.md`, content: caseMd.endsWith('\n') ? caseMd : `${caseMd}\n` },
    ...(matchedBoardTarget
      ? [{ path: 'public/data/open-questions.json', content: `${JSON.stringify(openQuestions, null, 2)}\n` }]
      : []),
    ...(caseR2Entries.length > 0
      ? [{ path: `public/data/r2-scan-manifests/${slug}.json`, content: `${JSON.stringify(caseR2Manifest, null, 2)}\n` }]
      : []),
  ];

  if (run.monograph_markdown) {
    filesToCommit.push({
      path: `docs/monographs/${blockNum}_${slug}_monograph.md`,
      content: String(run.monograph_markdown),
    });
  }
  if (run.audit_report_markdown) {
    filesToCommit.push({
      path: `docs/audits/${blockNum}_${slug}_redteam_audit.md`,
      content: String(run.audit_report_markdown),
    });
  }
  if (run.oed_slips_markdown) {
    filesToCommit.push({
      path: `docs/oed-slips/${slug}.md`,
      content: String(run.oed_slips_markdown),
    });
  }
  if (run.claims_json) {
    const rawClaims = String(run.claims_json);
    filesToCommit.push({
      path: `public/claims/${slug}.json`,
      content: rawClaims.endsWith('\n') ? rawClaims : `${rawClaims}\n`,
    });
  }
  if (typeof articleMd === 'string' && articleMd) {
    filesToCommit.push({
      path: `src/content/articles/${slug}.md`,
      content: articleMd.endsWith('\n') ? articleMd : `${articleMd}\n`,
    });
  }

  const treeEntries = [];
  for (const f of filesToCommit) {
    const blob = await githubApi(env, '/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: encodeBase64Utf8(f.content), encoding: 'base64' }),
    });
    treeEntries.push({
      path: f.path,
      mode: '100644',
      type: 'blob',
      sha: blob.sha,
    });
  }

  const newTree = await githubApi(env, '/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
  });

  const commitTitle =
    params.pr_title || `Case ${blockNum} (${run.target_id}): Add ${run.headword} Case File & v3 ledger`;
  const newCommit = await githubApi(env, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({
      message: commitTitle,
      tree: newTree.sha,
      parents: [baseCommitSha],
    }),
  });

  // Pin the intended commit before changing GitHub. A retry after midnight or a
  // change to main must still recognize a branch created by the first attempt.
  const receiptKey = `opening_pr_commit:${params.run_id}`;
  await env.DB.prepare(`INSERT INTO pipeline_meta (key, value, updated_at)
    VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING`).bind(receiptKey, newCommit.sha, nowIso()).run();
  const receipt = await env.DB.prepare('SELECT value FROM pipeline_meta WHERE key = ?')
    .bind(receiptKey).first<{ value: string }>();
  if (!receipt) throw new Error('Missing publication commit receipt.');
  try {
    await githubApi(env, '/git/refs', {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: receipt.value }),
    });
  } catch (error) {
    // A previous attempt may have created the branch before the PR request finished.
    const ref = await githubApi(env, `/git/ref/heads/${branchName}`);
    if (ref.object.sha !== receipt.value) throw error;
  }

  const prBody = [
    `## Case ${blockNum}: \`${run.headword}\` (\`${run.target_id}\`)`,
    '',
    `- **Evaluated citations in v3 ledger**: ${citeRows.results.length}`,
    `- **R2-hosted pre-1931 WebP proof scans**: ${citeRows.results.filter((r) => r.scan_hosted_path).length}`,
    `- **Run ID**: \`${params.run_id}\``,
    '',
    'Automated CI (`validate-site.mjs`) will verify schema v3 integrity, bidirectional `CERT-...` references, pre-1931 scan rights, and R2 manifest hashes before merge.',
  ].join('\n');

  const pr = await githubApi(env, '/pulls', {
    method: 'POST',
    body: JSON.stringify({
      title: commitTitle,
      head: branchName,
      base: baseBranch,
      body: prBody,
      draft: params.draft ?? true,
    }),
  });

  return await recordPullRequest(pr, filesToCommit.map((f) => f.path));
  } finally {
    await env.DB.prepare(`DELETE FROM pipeline_meta WHERE key = ? AND value = ?`).bind(prLockKey, lockOwner).run();
  }
}

async function opSearchCorpus(
  env: Env,
  params: { query?: string; case_slug?: string; record_type?: string; verification_level?: string; limit?: number }
) {
  const clauses: string[] = ['1 = 1'];
  const binds: unknown[] = [];
  if (params.case_slug) {
    clauses.push('case_slug = ?');
    binds.push(params.case_slug.toLowerCase());
  }
  if (params.record_type) {
    clauses.push('record_type = ?');
    binds.push(params.record_type);
  }
  if (params.verification_level) {
    clauses.push('verification_level = ?');
    binds.push(params.verification_level);
  }
  if (params.query) {
    clauses.push('(headword LIKE ? OR attested_form LIKE ? OR record_json LIKE ?)');
    const pat = `%${params.query}%`;
    binds.push(pat, pat, pat);
  }
  const limit = Math.min(Math.max(Number(params.limit || 25), 1), 100);
  binds.push(limit);

  const sql = `SELECT id, target_id, case_slug, headword, attested_form, record_type, verification_level, publication_year, sort_date, source_url, scan_hosted_path
               FROM citations WHERE ${clauses.join(' AND ')} ORDER BY sort_date ASC, id ASC LIMIT ?`;
  const res = await env.DB.prepare(sql).bind(...binds).all();
  return { count: res.results.length, results: res.results };
}

// ============================================================================
// 5. MCP Tool Definitions & Stateless JSON-RPC 2.0 Handler (/mcp)
// ============================================================================

const READ_ONLY_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE_ANNOTATIONS = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const READ_SECURITY_META = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:read'] }] };
const WRITE_SECURITY_META = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:write'] }] };

const MCP_TOOLS = [
  ...ASSIGNMENT_TOOLS,
  ...RETRIEVAL_TOOLS,
  ...ARTICLE_TOOLS,
  {
    name: 'get_profile',
    description:
      "Return the authenticated DRAgNEt coordinator profile represented by this connection's credentials.",
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    outputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        id: { type: 'string', minLength: 1, pattern: '\\S' },
        name: { type: 'string' },
        nickname: { type: 'string' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: READ_ONLY_ANNOTATIONS,
    securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:read'] }],
    _meta: { 'openai/profile': true, ...READ_SECURITY_META },
  },
  {
    name: 'get_pipeline_status',
    annotations: READ_ONLY_ANNOTATIONS,
    _meta: READ_SECURITY_META,
    description:
      'Return total_targets, queue counts, all active Proposer/Red-Team runs (active_runs), next_open_block, and top queued headwords. Independent targets can run concurrently.',
    inputSchema: {
      type: 'object',
      properties: {
        queue_limit: { type: 'integer', description: 'Number of upcoming queued targets to list (default 10).' },
      },
    },
  },
  {
    name: 'get_target_brief',
    annotations: READ_ONLY_ANNOTATIONS,
    _meta: READ_SECURITY_META,
    description:
      'Fetch complete target brief, consonant skeleton, dirty-OCR regex, pre-cutoff Chronicling America & Internet Archive search queries, existing citations/dead ends, and DRAgNEt Trap A-D rules. Pass blind_audit=true at the start of Pass 2 Red-Team to verify primary scans and mastheads blindly without Pass 1 prose conclusions.',
    inputSchema: {
      type: 'object',
      required: ['slug_or_id'],
      properties: {
        slug_or_id: { type: 'string', description: "Target ID (e.g. 'TGT-029') or slug (e.g. 'doozy')." },
        blind_audit: {
          type: 'boolean',
          description:
            'When true, omit Pass 1 dossier_markdown, notes, short_gloss, linguistic_note, and analysis_notes so Pass 2 Red-Team checks scans/mastheads independently first.',
        },
      },
    },
  },
  {
    name: 'claim_next_target',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Atomically claim a QUEUED target for Pass 1 Proposer discovery, allocate a unique 100-slot block, and return its full brief. Concurrent claims on different targets are supported; a target can have only one active run. The legacy force flag does not bypass target status.',
    inputSchema: {
      type: 'object',
      properties: {
        target_id: { type: 'string', description: 'Optional specific target_id to claim instead of queue head (or AUTO for off-board words).' },
        slug: { type: 'string', description: 'Optional case slug (e.g. "spondulicks"); auto-registers an OFF_BOARD target if absent from D1.' },
        headword: { type: 'string', description: 'Optional display headword when claiming an off-board word.' },
        category: { type: 'string', description: 'Optional lexical category for off-board words (default "vernacular_slang").' },
        etymology_status: { type: 'string', description: 'Optional initial status for off-board words (default "origin_unknown").' },
        baseline_year: { type: 'integer', description: 'Optional prior-art baseline year for off-board words.' },
        baseline_region: { type: 'string' },
        baseline_summary: { type: 'string' },
        open_question: { type: 'string' },
        agent_name: { type: 'string', description: 'Identifier of the calling AI model/agent.' },
        force: { type: 'boolean', description: 'Legacy compatibility flag; concurrent runs need no override, and this flag does not bypass target status.' },
      },
    },
  },
  {
    name: 'resume_phase2_run',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Reopen an existing NEEDS_PHASE_2 run in place (preserving its block_number and CERT-XXXX-* citations and clearing redteam_agent) while other runs continue independently.',
    inputSchema: {
      type: 'object',
      required: ['run_id_or_slug', 'agent_name'],
      properties: {
        run_id_or_slug: {
          type: 'string',
          description: "Existing NEEDS_PHASE_2 run_id (e.g. 'RUN-3000-doozy'), slug ('doozy'), or target_id ('TGT-029').",
        },
        agent_name: {
          type: 'string',
          description: 'Identifier of the Proposer agent resuming discovery (e.g. "dot-proposer").',
        },
      },
    },
  },
  {
    name: 'score_phonetics_and_variants',
    annotations: READ_ONLY_ANNOTATIONS,
    _meta: READ_SECURITY_META,
    description:
      'Run deterministic DRAgNEt articulatory consonant-skeleton contact scoring, OCR variant expansion, phonetic variant expansion, and column-wrap regex generation.',
    inputSchema: {
      type: 'object',
      required: ['english_headword'],
      properties: {
        english_headword: { type: 'string' },
        donor_form: { type: 'string', description: 'Optional candidate donor word to score against english_headword.' },
        donor_attested_year: { type: 'integer' },
        english_baseline_year: { type: 'integer' },
      },
    },
  },
  {
    name: 'upload_proof_scan',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Upload a pre-1931 composite WebP proof scan (full page + masthead + zoomed ink crop, <= 5 MB) to Cloudflare R2 and return its canonical hosted_path and SHA-256.',
    inputSchema: {
      type: 'object',
      required: ['case_slug', 'cert_id', 'publication_year'],
      properties: {
        case_slug: { type: 'string' },
        cert_id: { type: 'string', description: 'Citation ID, e.g. CERT-2900-101.' },
        publication_year: { type: 'integer' },
        rights_cleared: { type: 'boolean' },
        image_base64: { type: 'string', description: 'Base64-encoded WebP image bytes.' },
        fetch_from_url: { type: 'string', description: 'HTTPS URL of a WebP image to fetch directly.' },
      },
    },
  },
  {
    name: 'upsert_citations',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Validate and upsert schema v3.0 CitationRecord entries into D1. Pass 1 (role="proposer", requires CLAIMING_DISCOVERY) records are clamped to verification_level="discovered"; Pass 2 (role="redteam", requires active AUDITING_REDTEAM lock) promotes verified survivors to "agent_verified" or reclassifies myths as "rejected_lead".',
    inputSchema: {
      type: 'object',
      required: ['target_id', 'role', 'citations'],
      properties: {
        target_id: { type: 'string' },
        run_id: { type: 'string' },
        agent_name: {
          type: 'string',
          description: 'Caller agent identifier matching proposer_agent or the locked redteam_agent.',
        },
        role: { type: 'string', enum: ['proposer', 'redteam', 'human'] },
        citations: { type: 'array', items: { type: 'object' } },
      },
    },
  },
  {
    name: 'save_run_artifacts_and_advance',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Store Markdown artifacts and atomically advance a run with per-run Compare-And-Swap reviewer locking (CLAIMING_DISCOVERY -> AWAITING_AUDIT -> AUDITING_REDTEAM -> STAGE_B_PACK_READY or NEEDS_PHASE_2). AUDITING_REDTEAM requires a unique agent_name != proposer_agent for that run; other runs can proceed concurrently.',
    inputSchema: {
      type: 'object',
      required: ['run_id', 'next_status'],
      properties: {
        run_id: { type: 'string' },
        next_status: {
          type: 'string',
          enum: ['CLAIMING_DISCOVERY', 'AWAITING_AUDIT', 'AUDITING_REDTEAM', 'STAGE_B_PACK_READY', 'NEEDS_PHASE_2'],
        },
        agent_name: {
          type: 'string',
          description:
            'Required for AUDITING_REDTEAM, STAGE_B_PACK_READY, and NEEDS_PHASE_2; must match the redteam_agent lock holder and differ from proposer_agent.',
        },
        dossier_markdown: { type: 'string' },
        monograph_markdown: { type: 'string' },
        audit_report_markdown: { type: 'string' },
        case_markdown: { type: 'string' },
        article_markdown: { type: 'string', description: 'Audited Word Story saved with STAGE_B_PACK_READY for immediate or deferred publication.' },
        oed_slips_markdown: { type: 'string' },
        claims_json: { type: 'object' },
        prior_art_baselines: { type: 'object' },
        corpus_search_summary: { type: 'object' },
        best_verified_year: { type: 'integer' },
        notes: { type: 'string' },
      },
    },
  },
  ...['citation', 'claim'].map(kind => ({
    name: `open_${kind}_editorial_pull_request`,
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description: `Open a draft PR for a validated ${kind} editorial batch pushed by the outbox poller.`,
    inputSchema: {
      type: 'object', required: ['batch', 'commit', 'flags'],
      properties: {
        batch: { type: 'string' }, commit: { type: 'string' }, flags: { type: 'array', items: { type: 'string' } },
      },
    },
  })),
  {
    name: 'open_case_pull_request',
    annotations: WRITE_ANNOTATIONS,
    _meta: WRITE_SECURITY_META,
    description:
      'Assemble public/ledgers/{slug}.json, src/content/cases/{slug}.md, open-questions.json, and public/data/r2-scan-manifests/{slug}.json from D1 for a STAGE_B_PACK_READY run and open an automated Draft GitHub Pull Request on dragnet-etymology.',
    inputSchema: {
      type: 'object',
      required: ['run_id'],
      properties: {
        run_id: { type: 'string' },
        agent_name: { type: 'string', description: 'Optional reviewer agent_name matching redteam_agent.' },
        pr_title: { type: 'string' },
        draft: { type: 'boolean', description: 'Open as a GitHub Draft PR (default true so coordinator controls merge).' },
        article_markdown: {
          type: 'string',
          description: 'Optional plain-English Word Story Markdown (src/content/articles/{slug}.md) to validate and include in the Case PR.',
        },
      },
    },
  },
  {
    name: 'search_corpus',
    annotations: READ_ONLY_ANNOTATIONS,
    _meta: READ_SECURITY_META,
    description: 'Search across all stored D1 citations by keyword, case_slug, record_type, or verification_level.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        case_slug: { type: 'string' },
        record_type: { type: 'string' },
        verification_level: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
  },
];

const COORDINATOR_PROFILE = {
  id: 'prf_dragnet_coordinator_01',
  name: 'Joshua Callahan',
  nickname: 'DRAgNEt Coordinator (@radbot44)',
};

async function dispatchToolCall(name: string, args: Record<string, any>, env: Env): Promise<unknown> {
  if (ASSIGNMENT_TOOLS.some(tool => tool.name === name)) return dispatchAssignmentTool(name, args, env);
  if (isArticleTool(name)) return dispatchArticleTool(name, args, env);
  switch (name) {
    case 'get_profile':
      return COORDINATOR_PROFILE;
    case 'get_pipeline_status':
      return opGetPipelineStatus(env, Number(args.queue_limit || 10));
    case 'get_target_brief':
      return opGetTargetBrief(env, String(args.slug_or_id || ''), { blind_audit: Boolean(args.blind_audit) });
    case 'claim_next_target':
      return opClaimNextTarget(env, args);
    case 'resume_phase2_run':
      return opResumePhase2Run(env, args as any);
    case 'score_phonetics_and_variants': {
      const hw = String(args.english_headword || '');
      if (!hw) throw new Error('english_headword is required.');
      return {
        english_headword: hw,
        consonant_skeleton: consonantSkeleton(hw),
        dirty_ocr_regex: compileDirtyOcrRegexPattern(hw),
        phonetic_orthographic_regex: compileOrthographicVariantRegex(hw),
        ocr_variants: generateOcrVariants(hw, 50),
        phonetic_variants: generatePhoneticVariants(hw, 50),
        donor_comparison: args.donor_form
          ? scorePhonologicalContact(
              hw,
              String(args.donor_form),
              args.donor_attested_year ?? null,
              args.english_baseline_year ?? null
            )
          : null,
      };
    }
    case 'upload_proof_scan':
      return opUploadProofScan(env, args as any);
    case 'upsert_citations':
      return opUpsertCitations(env, args as any);
    case 'save_run_artifacts_and_advance':
      return opSaveRunArtifactsAndAdvance(env, args as any);
    case 'open_citation_editorial_pull_request':
      return openEditorialDraft(env, 'citation', args as any);
    case 'open_claim_editorial_pull_request':
      return openEditorialDraft(env, 'claim', args as any);
    case 'open_case_pull_request':
      return opOpenCasePullRequest(env, args as any);
    case 'search_corpus':
      return opSearchCorpus(env, args);
    default:
      throw new Error(`Unknown DRAgNEt tool '${name}'.`);
  }
}

async function handleSingleJsonRpc(msg: Record<string, any>, env: Env): Promise<Record<string, unknown> | null> {
  const id = msg.id;
  const isNotification = id === undefined || id === null;
  const method = String(msg.method || '');
  const params = (msg.params || {}) as Record<string, any>;

  if (isNotification) return null;

  try {
    if (method === 'initialize') {
      const requested = String(params.protocolVersion || '');
      const negotiated = SUPPORTED_MCP_VERSIONS.includes(requested) ? requested : '2025-11-25';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiated,
          capabilities: {
            tools: {},
            resources: {},
            prompts: {},
          },
          serverInfo: {
            name: 'dragnet-etymology-hub',
            version: '3.5.0',
          },
          instructions: DRAGNET_CONSTITUTION,
        },
      };
    }
    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }
    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }
    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const toolArgs = (params.arguments || {}) as Record<string, any>;
      try {
        if (isRetrievalTool(toolName)) {
          const ret = await dispatchRetrievalTool(toolName, toolArgs, env);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: ret.mcpContent,
              isError: Boolean(ret.isError),
            },
          };
        }
        const out = await dispatchToolCall(toolName, toolArgs, env);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
            ...(toolName === 'get_profile' ? { structuredContent: out } : {}),
            isError: false,
          },
        };
      } catch (toolErr: any) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `ERROR: ${toolErr?.message || String(toolErr)}` }],
            isError: true,
          },
        };
      }
    }
    if (method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: 'dragnet://constitution/agents',
              name: 'DRAgNEt Verification Constitution (Traps A-D & v3 Schema)',
              mimeType: 'text/plain',
            },
            {
              uri: 'dragnet://pipeline/status',
              name: 'Live DRAgNEt Queue & Active Run Status',
              mimeType: 'application/json',
            },
          ],
        },
      };
    }
    if (method === 'resources/read') {
      const uri = String(params.uri || '');
      if (uri === 'dragnet://constitution/agents') {
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'text/plain', text: DRAGNET_CONSTITUTION }] },
        };
      }
      if (uri === 'dragnet://pipeline/status') {
        const st = await opGetPipelineStatus(env, 15);
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(st, null, 2) }] },
        };
      }
      throw new Error(`Unknown resource URI '${uri}'.`);
    }
    if (method === 'prompts/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          prompts: [
            {
              name: 'proposer_pass1',
              description: 'Claim the next queued DRAgNEt word and execute Pass 1 Proposer archival discovery.',
            },
            {
              name: 'redteam_pass2',
              description: 'Execute Pass 2 Adversarial Red-Team scan audit on a selected AWAITING_AUDIT run and open a GitHub PR.',
            },
          ],
        },
      };
    }
    if (method === 'prompts/get') {
      const pName = String(params.name || '');
      const text =
        pName === 'proposer_pass1'
          ? 'Call claim_next_target, calibrate modern scholarly baselines first, sweep newspapers/serials/cant/hinges, upload composite pre-1931 WebP proof plates via upload_proof_scan, upsert candidates via upsert_citations with role="proposer", and advance status to AWAITING_AUDIT with dossier_markdown.'
          : 'Call get_pipeline_status and select a specific AWAITING_AUDIT run from active_runs. Acquire that run\'s single-reviewer lock via save_run_artifacts_and_advance (next_status="AUDITING_REDTEAM", distinct agent_name); other runs remain available to other agents. Call get_target_brief with blind_audit=true to verify primary scans and mastheads against Traps A-D before reading that run\'s Pass 1 dossier prose, update records via upsert_citations with role="redteam", lock the evidence, and have a dedicated writer draft the Word Story. After independent Pass 3 checks of both manuscripts, save case_markdown, claims_json and article_markdown together via save_run_artifacts_and_advance (STAGE_B_PACK_READY). Call open_case_pull_request (draft=true) only for publication-ready, non-embargoed cases.';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          description: pName,
          messages: [{ role: 'user', content: { type: 'text', text } }],
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err: any) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err?.message || String(err) },
    };
  }
}

async function handleMcpRequest(request: Request, url: URL, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  const authErr = await checkBearerAuth(request, env, url);
  if (authErr) return authErr;

  if (request.method !== 'POST') {
    return jsonResponse(
      { error: 'Stateless Streamable HTTP MCP endpoint accepts POST JSON-RPC 2.0 requests.' },
      405,
      { Allow: 'POST, OPTIONS' }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
  }

  if (Array.isArray(payload)) {
    const responses = (await Promise.all(payload.map((item) => handleSingleJsonRpc(item, env)))).filter(Boolean);
    if (responses.length === 0) return new Response(null, { status: 202, headers: corsHeaders() });
    return jsonResponse(responses, 200);
  }

  if (payload && typeof payload === 'object') {
    const res = await handleSingleJsonRpc(payload as Record<string, any>, env);
    if (!res) return new Response(null, { status: 202, headers: corsHeaders() });
    return jsonResponse(res, 200);
  }

  return jsonResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, 400);
}

// ============================================================================
// 6. OpenAPI 3.1 Spec & REST Router (/api/v1/*) for ChatGPT Actions & Gemini
// ============================================================================

function buildOpenApiSpec(origin: string) {
  const citationItemSchema = {
    type: 'object',
    required: [
      'id',
      'case_slug',
      'headword',
      'attested_form',
      'record_type',
      'verification_level',
      'date_display',
      'sort_date',
      'short_gloss',
      'source_publication',
      'source_archive',
      'source_url',
      'page_and_column',
      'verbatim_quote',
      'masthead_date_verified',
    ],
    properties: {
      id: { type: 'string', description: 'Citation ID (e.g. CERT-2900-101)' },
      slug: { type: 'string' },
      case_slug: { type: 'string' },
      headword: { type: 'string' },
      attested_form: { type: 'string' },
      record_type: { type: 'string', enum: ['attestation', 'contextual_evidence', 'hypothesis', 'rejected_lead'] },
      record_subtype: { type: 'string', nullable: true },
      verification_level: {
        type: 'string',
        enum: ['discovered', 'agent_verified', 'human_verified', 'externally_recognized'],
      },
      verified_by_agent: { type: 'string', nullable: true },
      human_verified_by: { type: 'string', nullable: true },
      human_verified_date: { type: 'string', nullable: true },
      external_recognition: { type: 'string', nullable: true },
      publication_year: { type: 'integer', nullable: true },
      date_display: { type: 'string' },
      sort_date: { type: 'string', description: 'YYYY-MM-DD sort key' },
      short_gloss: { type: 'string' },
      source_publication: { type: 'string' },
      source_archive: { type: 'string' },
      source_url: { type: 'string' },
      page_and_column: { type: 'string' },
      verbatim_quote: { type: 'string' },
      masthead_date_verified: { type: 'boolean' },
      source_check: { type: 'object', additionalProperties: true,
        description: 'Independent source observations per docs/review-workflow.md, required for verified attestations and hosted evidence.' },
      catalog_year: { type: 'integer', nullable: true },
      masthead_year: { type: 'integer', nullable: true },
      linguistic_note: { type: 'string' },
      analysis_notes: { type: 'string' },
      scan: {
        type: 'object',
        properties: {
          hosted_path: { type: 'string', nullable: true },
          rights_status: { type: 'string' },
          rights_note: { type: 'string' },
          rights_cleared: { type: 'boolean' },
        },
      },
    },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: 'DRAgNEt Historical Lexicography Hub API',
      version: '3.5.0',
      description:
        'Unified REST interface mirroring the DRAgNEt MCP server for ChatGPT Custom GPT Actions, Gemini scheduled tasks, and CLI scripts.',
    },
    servers: [{ url: `${origin}/api/v1` }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' },
      },
      schemas: {
        CitationRecord: citationItemSchema,
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      ...Object.fromEntries(ASSIGNMENT_TOOLS.map(tool => [
        '/assignments/' + tool.name,
        { post: {
          operationId: tool.name,
          summary: tool.description,
          'x-openai-isConsequential': !tool.annotations.readOnlyHint,
          requestBody: { required: true, content: { 'application/json': { schema: tool.inputSchema } } },
          responses: { '200': { description: 'Assignment workspace response' } },
        }},
      ])),
      '/status': {
        get: {
          operationId: 'getPipelineStatus',
          summary: 'Get queue counts, all active runs, next_open_block, and upcoming queued targets.',
          'x-openai-isConsequential': false,
          security: [],
          parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }],
          responses: { '200': { description: 'Pipeline status JSON' } },
        },
      },
      '/targets/{slugOrId}': {
        get: {
          operationId: 'getTargetBrief',
          summary: 'Fetch target metadata, phonetic skeleton, OCR regex, pre-cutoff archive queries, and Trap A-D rules (pass blind=true for blind Red-Team scan check).',
          'x-openai-isConsequential': false,
          parameters: [
            { name: 'slugOrId', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'blind', in: 'query', required: false, schema: { type: 'boolean', default: false } },
          ],
          responses: { '200': { description: 'Complete target brief' } },
        },
      },
      '/runs/claim': {
        post: {
          operationId: 'claimNextTarget',
          summary: 'Atomically claim a QUEUED word for Pass 1 Proposer discovery; concurrent runs on different targets are supported.',
          'x-openai-isConsequential': false,
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    target_id: { type: 'string' },
                    agent_name: { type: 'string' },
                    force: {
                      type: 'boolean',
                      description: 'Legacy compatibility flag; does not bypass target status and is not needed for concurrent runs.',
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Claimed run and target brief' } },
        },
      },
      '/runs/resume': {
        post: {
          operationId: 'resumePhase2Run',
          summary: 'Reopen a NEEDS_PHASE_2 run in place while preserving its block_number and CERT IDs; other runs may remain active.',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['run_id_or_slug', 'agent_name'],
                  properties: {
                    run_id_or_slug: { type: 'string' },
                    agent_name: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Resumed run and target brief' } },
        },
      },
      '/phonetics/score': {
        post: {
          operationId: 'scorePhoneticsAndVariants',
          summary: 'Score consonant-skeleton phonological contact and generate OCR/phonetic search variants.',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['english_headword'],
                  properties: {
                    english_headword: { type: 'string' },
                    donor_form: { type: 'string' },
                    donor_attested_year: { type: 'integer' },
                    english_baseline_year: { type: 'integer' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Phonological contact score and variants' } },
        },
      },
      '/scans/upload': {
        post: {
          operationId: 'uploadProofScan',
          summary: 'Upload a pre-1931 WebP composite proof plate to Cloudflare R2.',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['case_slug', 'cert_id', 'publication_year'],
                  properties: {
                    case_slug: { type: 'string' },
                    cert_id: { type: 'string' },
                    publication_year: { type: 'integer' },
                    rights_cleared: { type: 'boolean' },
                    image_base64: { type: 'string' },
                    fetch_from_url: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Uploaded R2 scan metadata' } },
        },
      },
      '/citations/upsert': {
        post: {
          operationId: 'upsertCitations',
          summary: 'Validate and upsert v3.0 CitationRecords into D1 (proposer clamped to discovered; redteam promotes verified).',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['target_id', 'role', 'citations'],
                  properties: {
                    target_id: { type: 'string' },
                    run_id: { type: 'string' },
                    role: { type: 'string', enum: ['proposer', 'redteam', 'human'] },
                    citations: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/CitationRecord' },
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Upsert confirmation' } },
        },
      },
      '/runs/advance': {
        post: {
          operationId: 'saveRunArtifactsAndAdvance',
          summary: 'Save Markdown deliverables and transition run state (AWAITING_AUDIT, STAGE_B_PACK_READY, NEEDS_PHASE_2).',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['run_id', 'next_status'],
                  properties: {
                    run_id: { type: 'string' },
                    next_status: {
                      type: 'string',
                      enum: ['CLAIMING_DISCOVERY', 'AWAITING_AUDIT', 'AUDITING_REDTEAM', 'STAGE_B_PACK_READY', 'NEEDS_PHASE_2'],
                    },
                    agent_name: { type: 'string' },
                    dossier_markdown: { type: 'string' },
                    monograph_markdown: { type: 'string' },
                    audit_report_markdown: { type: 'string' },
                    case_markdown: { type: 'string' },
                    article_markdown: { type: 'string' },
                    claims_json: { type: 'object', additionalProperties: true },
                    oed_slips_markdown: { type: 'string' },
                    prior_art_baselines: {
                      type: 'object',
                      properties: { summary: { type: 'string' } },
                      additionalProperties: true,
                    },
                    corpus_search_summary: {
                      type: 'object',
                      properties: { summary: { type: 'string' } },
                      additionalProperties: true,
                    },
                    best_verified_year: { type: 'integer' },
                    notes: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Updated run state' } },
        },
      },
      '/runs/open-pr': {
        post: {
          operationId: 'openCasePullRequest',
          summary: 'Open an automated GitHub Pull Request on dragnet-etymology with the verified Case File and v3 JSON ledger.',
          'x-openai-isConsequential': true,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['run_id'],
                  properties: {
                    run_id: { type: 'string' },
                    pr_title: { type: 'string' },
                    agent_name: { type: 'string' },
                    draft: { type: 'boolean' },
                    article_markdown: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Created GitHub Pull Request details' } },
        },
      },
      '/search': {
        get: {
          operationId: 'searchCorpus',
          summary: 'Search stored citations in D1.',
          'x-openai-isConsequential': false,
          parameters: [
            { name: 'query', in: 'query', schema: { type: 'string' } },
            { name: 'case_slug', in: 'query', schema: { type: 'string' } },
            { name: 'record_type', in: 'query', schema: { type: 'string' } },
            { name: 'verification_level', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 25 } },
          ],
          responses: { '200': { description: 'Matching citations' } },
        },
      },
      ...buildArticleOpenApiPaths(),
      ...buildRetrievalOpenApiPaths(),
    },
  };
}

async function handleRestApi(request: Request, url: URL, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  const sub = url.pathname.replace(/^\/api\/v1\/?/, '');
  const origin = resolveServiceOrigin(url, env) || LEGACY_SERVICE_ORIGIN;

  try {
    if (request.method === 'GET' && (sub === 'health' || sub === '')) {
      return jsonResponse({ ok: true, service: 'dragnet-etymology-hub', version: '3.6.0' });
    }
    if (request.method === 'GET' && sub === 'openapi.json') {
      return jsonResponse(buildOpenApiSpec(origin));
    }
    if (request.method === 'GET' && sub === 'status') {
      const limit = Number(url.searchParams.get('limit') || 10);
      return jsonResponse(await opGetPipelineStatus(env, limit));
    }
    if (request.method === 'GET' && sub === 'queue/next') {
      const metaRow = await env.DB.prepare(
        "SELECT value FROM pipeline_meta WHERE key = 'next_open_block'"
      ).first<{ value: string }>();
      const nextOpenBlock = Number(metaRow?.value || 3000);
      const nextTarget = await env.DB.prepare(
        "SELECT target_id, slug, headword, queue_rank, priority_band, baseline_year FROM targets WHERE status = 'QUEUED' AND priority_band != 'OFF_BOARD' ORDER BY queue_rank ASC LIMIT 1"
      ).first<{ target_id: string; slug: string; headword: string; queue_rank: number; priority_band: string; baseline_year: number }>();
      if (!nextTarget) {
        return jsonResponse({ next_open_block: nextOpenBlock, queued_target: null, brief: null });
      }
      const brief = await opGetTargetBrief(env, nextTarget.target_id, { blind_audit: false });
      return jsonResponse({
        next_open_block: nextOpenBlock,
        provisional_run_id: `RUN-${nextOpenBlock}-${nextTarget.slug}`,
        certificate_id_prefix: `CERT-${nextOpenBlock}-`,
        queued_target: nextTarget,
        brief,
      });
    }
    if (request.method === 'GET' && sub === 'runs/awaiting-audit') {
      const blindParam = (url.searchParams.get('blind') ?? url.searchParams.get('blind_audit') ?? '1').toLowerCase();
      const blindAudit = !(blindParam === '0' || blindParam === 'false');
      const awaitingRun = await env.DB.prepare(
        `SELECT run_id, block_number, target_id, slug, headword, status, proposer_agent, updated_at
         FROM runs WHERE status = 'AWAITING_AUDIT' ORDER BY updated_at ASC, block_number ASC LIMIT 1`
      ).first<{ run_id: string; block_number: number; target_id: string; slug: string; headword: string; status: string; proposer_agent: string; updated_at: string }>();
      if (!awaitingRun) {
        return jsonResponse({ blind_audit: blindAudit, awaiting_run: null, brief: null });
      }
      const brief = await opGetTargetBrief(env, awaitingRun.target_id, { blind_audit: blindAudit });
      return jsonResponse({ blind_audit: blindAudit, awaiting_run: awaitingRun, brief });
    }
    if (request.method === 'GET' && /^runs\/[^/]+\/brief$/.test(sub)) {
      const runKey = decodeURIComponent(sub.slice('runs/'.length, -'/brief'.length)).trim();
      const blindParam = (url.searchParams.get('blind') ?? url.searchParams.get('blind_audit') ?? '1').toLowerCase();
      const blindAudit = !(blindParam === '0' || blindParam === 'false');
      const runRow = await env.DB.prepare(
        `SELECT run_id, block_number, target_id, slug, headword, status, proposer_agent, redteam_agent, pr_url, updated_at
         FROM runs WHERE run_id = ? OR UPPER(target_id) = ? OR LOWER(slug) = ?
         ORDER BY block_number DESC LIMIT 1`
      )
        .bind(runKey, runKey.toUpperCase(), runKey.toLowerCase())
        .first<{ run_id: string; block_number: number; target_id: string; slug: string; headword: string; status: string }>();
      if (!runRow) {
        return jsonResponse({ error: `Run '${runKey}' not found.` }, 404);
      }
      const brief = await opGetTargetBrief(env, runRow.target_id, { blind_audit: blindAudit });
      return jsonResponse({ blind_audit: blindAudit, run: runRow, brief });
    }
    if (request.method === 'GET' && sub.startsWith('targets/')) {
      const slugOrId = decodeURIComponent(sub.slice('targets/'.length));
      const blindParam = (url.searchParams.get('blind') || url.searchParams.get('blind_audit') || '').toLowerCase();
      const blindAudit = blindParam === '1' || blindParam === 'true';
      return jsonResponse(await opGetTargetBrief(env, slugOrId, { blind_audit: blindAudit }));
    }
    if (request.method === 'GET' && sub === 'slips') {
      return jsonResponse(await handleSlipsRestQuery(url, env));
    }
    if (request.method === 'GET' && /^articles\/[^/]+\/brief$/.test(sub)) {
      const slugKey = decodeURIComponent(sub.slice('articles/'.length, -'/brief'.length)).trim();
      return jsonResponse(await opGetArticleBrief(env, slugKey));
    }
    if (request.method === 'GET' && sub === 'search') {
      return jsonResponse(
        await opSearchCorpus(env, {
          query: url.searchParams.get('query') || undefined,
          case_slug: url.searchParams.get('case_slug') || undefined,
          record_type: url.searchParams.get('record_type') || undefined,
          verification_level: url.searchParams.get('verification_level') || undefined,
          limit: Number(url.searchParams.get('limit') || 25),
        })
      );
    }

    // All mutating POST endpoints and archival-retrieval proxy endpoints require authentication
    const authErr = await checkBearerAuth(request, env, url);
    if (authErr) return authErr;
    // Optional Vigrid Archival Retrieval REST endpoints (authenticated via checkBearerAuth above)
    if (request.method === 'GET' && sub === 'retrieval/status') {
      const ret = await dispatchRetrievalTool('get_retrieval_status', {}, env);
      return jsonResponse(ret.data, 200);
    }
    if (request.method === 'GET' && sub.startsWith('retrieval/artifacts/')) {
      const artifactId = decodeURIComponent(sub.slice('retrieval/artifacts/'.length));
      return proxyRetrievalArtifact(artifactId, env, corsHeaders());
    }
    if (request.method === 'POST' && sub.startsWith('retrieval/')) {
      const body = (await request.json().catch(() => ({}))) as Record<string, any>;
      const restMap: Record<string, string> = {
        'retrieval/search': 'search_archive',
        'retrieval/pages/fetch': 'fetch_archive_page',
        'retrieval/pages/ocr': 'get_page_ocr',
        'retrieval/ocr/search-variants': 'search_ocr_variants',
        'retrieval/scans/extract-region': 'extract_scan_region',
        'retrieval/source-access-requests': 'request_source_access',
      };
      const toolName = restMap[sub];
      if (toolName) {
        const ret = await dispatchRetrievalTool(toolName, body, env);
        const status = ret.isError
          ? ret.data.status === 'unconfigured' || ret.data.status === 'offline'
            ? 503
            : Number(ret.data.upstream_status || 400)
          : 200;
        return jsonResponse(ret.data, status);
      }
    }

    if (request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, any>;
      if (sub.startsWith('assignments/')) {
        const toolName = sub.slice('assignments/'.length);
        if (ASSIGNMENT_TOOLS.some(tool => tool.name === toolName)) return jsonResponse(await dispatchAssignmentTool(toolName, body, env));
      }
      if (sub === 'runs/claim') return jsonResponse(await opClaimNextTarget(env, body));
      if (sub === 'runs/resume') return jsonResponse(await opResumePhase2Run(env, body as any));
      if (sub === 'phonetics/score') return jsonResponse(await dispatchToolCall('score_phonetics_and_variants', body, env));
      if (sub === 'scans/upload') return jsonResponse(await opUploadProofScan(env, body as any));
      if (sub === 'citations/upsert') return jsonResponse(await opUpsertCitations(env, body as any));
      if (sub === 'runs/advance') return jsonResponse(await opSaveRunArtifactsAndAdvance(env, body as any));
      if (sub === 'runs/open-pr') return jsonResponse(await opOpenCasePullRequest(env, body as any));
      if (sub === 'articles/publish') return jsonResponse(await opPublishArticles(env, body as any));
    }

    return jsonResponse({ error: `Unknown endpoint: ${request.method} ${url.pathname}` }, 404);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || String(err) }, 400);
  }
}

// ============================================================================
// 7. Edge-Cached Proof-Scan Handler (/scans/* -> R2 first, Static Assets fallback)
// ============================================================================

async function handleScanRequest(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  const cache = (caches as unknown as { default?: Cache }).default;
  // Only one fixed derivative per public scan. Ignore arbitrary cache busters
  // so variants cannot trigger repeated resizes or poison the original.
  const thumb = url.searchParams.get('thumb') === '1';
  const key = new URL(url);
  key.search = thumb ? '?thumb=1' : '';
  const cacheKey = new Request(key, { method: 'GET' });
  if (cache && request.method === 'GET') {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const r2Key = url.pathname.replace(/^\/+/, '');
  const obj = await env.SCANS.get(r2Key);
  if (thumb) {
    // The same derivative applies to R2 and locally bundled plates. Never
    // send the full scan as a fallback for a failed thumbnail request.
    const source = obj ?? await env.ASSETS.fetch(new Request(url.origin + url.pathname));
    if (source instanceof Response && !source.ok) return source;
    try {
      const { thumbnail } = await import('./scan-thumbnail.ts');
      const jpeg = thumbnail(url.pathname, new Uint8Array(await source.arrayBuffer()));
      if (!jpeg) return new Response(null, { status: 422 });
      const response = new Response(jpeg, { headers: {
        'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800',
      } });
      if (cache) ctx.waitUntil(cache.put(cacheKey, response.clone()));
      return request.method === 'HEAD' ? new Response(null, response) : response;
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  if (obj) {
    const headers = new Headers({
      'Content-Type': obj.httpMetadata?.contentType || 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: obj.httpEtag,
    });
    const resp = new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers });
    if (cache && request.method === 'GET') {
      ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    }
    return resp;
  }

  // Fallback to bundled static assets during incremental migration
  return env.ASSETS.fetch(request);
}


// ============================================================================
// 5B. Stateless OAuth 2.1 + PKCE + DCR Discovery & Consent Flow (ChatGPT & Claude MCP)
// ============================================================================

const SUPPORTED_OAUTH_SCOPES = ['dragnet:read', 'dragnet:write', 'offline_access'];

function buildProtectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    scopes_supported: SUPPORTED_OAUTH_SCOPES,
    bearer_methods_supported: ['header'],
    resource_documentation: `${origin}/protocols/`,
  };
}

function buildAuthServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_response_iss_parameter_supported: true,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    client_id_metadata_document_supported: true,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: SUPPORTED_OAUTH_SCOPES,
  };
}

function renderAuthorizePage(params: {
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  resource: string;
  errorMsg?: string;
}): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize DRAgNEt MCP</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f6f4ef; color: #1c1917; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 1rem; }
    .card { background: #fff; border: 1px solid #d6d3cd; border-radius: 10px; max-width: 420px; width: 100%; padding: 1.5rem; box-shadow: 0 6px 20px rgba(0,0,0,0.06); }
    .kicker { font-family: ui-monospace, monospace; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: #7c2d12; font-weight: 700; }
    h1 { font-size: 1.25rem; margin: 0.35rem 0 0.6rem; }
    p { font-size: 0.9rem; color: #57534e; line-height: 1.45; margin: 0 0 1rem; word-break: break-word; }
    .meta { background: #faf8f5; border: 1px solid #e7e5e4; border-radius: 6px; padding: 0.65rem 0.75rem; font-family: ui-monospace, monospace; font-size: 0.78rem; margin-bottom: 1rem; color: #44403c; }
    label { display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 0.35rem; }
    input[type="password"] { width: 100%; box-sizing: border-box; padding: 0.6rem 0.75rem; border: 1px solid #a8a29e; border-radius: 6px; font-size: 0.95rem; margin-bottom: 1rem; }
    .err { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 0.6rem 0.75rem; border-radius: 6px; font-size: 0.85rem; margin-bottom: 1rem; }
    .actions { display: flex; gap: 0.6rem; }
    button { flex: 1; padding: 0.65rem 0.9rem; border-radius: 6px; font-size: 0.9rem; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
    .btn-primary { background: #7c2d12; color: #fff; }
    .btn-secondary { background: #f5f5f4; color: #44403c; border-color: #d6d3cd; }
  </style>
</head>
<body>
  <div class="card">
    <div class="kicker">DRAgNEt · MCP OAuth 2.1</div>
    <h1>Authorize MCP Client</h1>
    <p>Enter your <code>DRAGNET_API_KEY</code> once to issue a scoped OAuth 2.1 session for this MCP connector.</p>
    <div class="meta">
      <div><strong>Client:</strong> ${escapeHtml(params.clientId)}</div>
      <div><strong>Callback:</strong> ${escapeHtml(new URL(params.redirectUri).host)}</div>
      <div><strong>Scopes:</strong> ${escapeHtml(params.scope || 'dragnet:read dragnet:write offline_access')}</div>
    </div>
    ${params.errorMsg ? `<div class="err">${escapeHtml(params.errorMsg)}</div>` : ''}
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}" />
      <input type="hidden" name="scope" value="${escapeHtml(params.scope)}" />
      <input type="hidden" name="state" value="${escapeHtml(params.state)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}" />
      <input type="hidden" name="resource" value="${escapeHtml(params.resource)}" />
      <label for="api_key">Coordinator API Key</label>
      <input id="api_key" name="api_key" type="password" required autofocus autocomplete="current-password" />
      <div class="actions">
        <button type="submit" name="decision" value="deny" class="btn-secondary" formnovalidate>Cancel</button>
        <button type="submit" name="decision" value="allow" class="btn-primary">Authorize</button>
      </div>
    </form>
  </div>
</body>
</html>`;
  return new Response(html, {
    status: params.errorMsg ? 401 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    },
  });
}

async function handleOAuthAndDiscovery(request: Request, url: URL, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  const origin = resolveServiceOrigin(url, env);
  if (!origin) return jsonResponse({ error: 'Not Found' }, 404);
  const audience = `${origin}/mcp`;
  const configured = (env.DRAGNET_API_KEY || '').trim();

  if (request.method === 'GET' && url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
    return jsonResponse(buildProtectedResourceMetadata(origin), 200, { 'Cache-Control': 'no-store' });
  }
  if (
    request.method === 'GET' &&
    (url.pathname.startsWith('/.well-known/oauth-authorization-server') ||
      url.pathname.startsWith('/.well-known/openid-configuration'))
  ) {
    return jsonResponse(buildAuthServerMetadata(origin), 200, { 'Cache-Control': 'no-store' });
  }

  // RFC 7591 Dynamic Client Registration (DCR)
  if (request.method === 'POST' && url.pathname === '/oauth/register') {
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
    if (redirectUris.length === 0 || !redirectUris.every(isAllowedOAuthRedirectUri)) {
      return jsonResponse(
        { error: 'invalid_redirect_uri', error_description: 'Redirect URI must be an approved ChatGPT, Claude, Gemini, or localhost callback.' },
        400
      );
    }
    const rand = new Uint8Array(12);
    crypto.getRandomValues(rand);
    const clientId = `dragnet_client_${base64UrlEncodeBytes(rand)}`;
    const requestedMethod = String(body.token_endpoint_auth_method || 'none');
    const authMethod = ['none', 'client_secret_post', 'client_secret_basic'].includes(requestedMethod)
      ? requestedMethod
      : 'none';
    const resp: Record<string, unknown> = {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: String(body.client_name || 'MCP Client'),
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: authMethod,
    };
    if (authMethod !== 'none' && configured) {
      resp.client_secret = await signOAuthJwt({ token_use: 'client_secret', client_id: clientId, exp: Math.floor(Date.now() / 1000) + 315360000 }, configured);
      resp.client_secret_expires_at = 0;
    }
    return jsonResponse(resp, 201, { 'Cache-Control': 'no-store' });
  }

  // OAuth 2.1 Authorization Endpoint (GET renders consent card, POST validates DRAGNET_API_KEY & issues PKCE code)
  if (url.pathname === '/oauth/authorize') {
    if (!configured) {
      return jsonResponse({ error: 'server_error', error_description: 'DRAGNET_API_KEY secret is not configured.' }, 500);
    }
    if (request.method === 'GET') {
      const clientId = url.searchParams.get('client_id') || '';
      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const responseType = url.searchParams.get('response_type') || 'code';
      const scope = url.searchParams.get('scope') || SUPPORTED_OAUTH_SCOPES.join(' ');
      const state = url.searchParams.get('state') || '';
      const codeChallenge = url.searchParams.get('code_challenge') || '';
      const codeChallengeMethod = url.searchParams.get('code_challenge_method') || 'S256';
      const resource = url.searchParams.get('resource') || audience;

      if (resource !== audience) {
        return jsonResponse({ error: 'invalid_target', error_description: 'Resource must match this host’s MCP endpoint.' }, 400);
      }
      if (!clientId || !redirectUri || !isAllowedOAuthRedirectUri(redirectUri)) {
        return jsonResponse({ error: 'invalid_request', error_description: 'Missing client_id or unapproved redirect_uri.' }, 400);
      }
      if (responseType !== 'code' || !codeChallenge || codeChallengeMethod !== 'S256') {
        const cb = new URL(redirectUri);
        cb.searchParams.set('error', 'invalid_request');
        cb.searchParams.set('error_description', 'PKCE S256 and response_type=code are required.');
        if (state) cb.searchParams.set('state', state);
        cb.searchParams.set('iss', origin);
        return Response.redirect(cb.toString(), 302);
      }
      return renderAuthorizePage({
        clientId,
        redirectUri,
        scope,
        state,
        codeChallenge,
        codeChallengeMethod,
        resource,
      });
    }

    if (request.method === 'POST') {
      const form = await request.formData();
      const clientId = String(form.get('client_id') || '');
      const redirectUri = String(form.get('redirect_uri') || '');
      const scope = String(form.get('scope') || SUPPORTED_OAUTH_SCOPES.join(' '));
      const state = String(form.get('state') || '');
      const codeChallenge = String(form.get('code_challenge') || '');
      const codeChallengeMethod = String(form.get('code_challenge_method') || 'S256');
      const resource = String(form.get('resource') || audience);
      const decision = String(form.get('decision') || '');
      const apiKey = String(form.get('api_key') || '').trim();

      if (resource !== audience) {
        return jsonResponse({ error: 'invalid_target', error_description: 'Resource must match this host’s MCP endpoint.' }, 400);
      }
      if (!clientId || !redirectUri || !isAllowedOAuthRedirectUri(redirectUri)) {
        return jsonResponse({ error: 'invalid_request', error_description: 'Invalid redirect_uri or client_id.' }, 400);
      }
      if (decision !== 'allow') {
        const cb = new URL(redirectUri);
        cb.searchParams.set('error', 'access_denied');
        cb.searchParams.set('error_description', 'User cancelled authorization.');
        if (state) cb.searchParams.set('state', state);
        cb.searchParams.set('iss', origin);
        return Response.redirect(cb.toString(), 302);
      }
      if (!apiKey || !timingSafeEqualString(apiKey, configured)) {
        return renderAuthorizePage({
          clientId,
          redirectUri,
          scope,
          state,
          codeChallenge,
          codeChallengeMethod,
          resource,
          errorMsg: 'Invalid DRAGNET_API_KEY. Check your Worker secret and try again.',
        });
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const code = await signOAuthJwt(
        {
          token_use: 'auth_code',
          iss: origin,
          client_id: clientId,
          redirect_uri: redirectUri,
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          scope,
          resource,
          iat: nowSec,
          exp: nowSec + 300,
        },
        configured
      );
      const cb = new URL(redirectUri);
      cb.searchParams.set('code', code);
      if (state) cb.searchParams.set('state', state);
      cb.searchParams.set('iss', origin);
      return Response.redirect(cb.toString(), 302);
    }
  }

  // OAuth 2.1 Token Endpoint (authorization_code + PKCE S256 & refresh_token)
  if (request.method === 'POST' && url.pathname === '/oauth/token') {
    if (!configured) {
      return jsonResponse({ error: 'server_error', error_description: 'DRAGNET_API_KEY secret is not configured.' }, 500);
    }
    const ct = (request.headers.get('Content-Type') || '').toLowerCase();
    let params: Record<string, string> = {};
    if (ct.includes('application/json')) {
      const jb = (await request.json().catch(() => ({}))) as Record<string, any>;
      for (const [k, v] of Object.entries(jb)) if (v != null) params[k] = String(v);
    } else {
      const text = await request.text();
      new URLSearchParams(text).forEach((v, k) => { params[k] = v; });
    }

    const grantType = params.grant_type || '';
    const nowSec = Math.floor(Date.now() / 1000);

    if (grantType === 'authorization_code') {
      const code = params.code || '';
      const verifier = params.code_verifier || '';
      const clientId = params.client_id || '';
      const redirectUri = params.redirect_uri || '';

      const claims = await verifyOAuthJwt(code, configured);
      if (!claims || claims.token_use !== 'auth_code' || claims.iss !== origin) {
        return jsonResponse({ error: 'invalid_grant', error_description: 'Authorization code is invalid or expired.' }, 400, { 'Cache-Control': 'no-store' });
      }
      if (clientId && claims.client_id !== clientId) {
        return jsonResponse({ error: 'invalid_grant', error_description: 'client_id mismatch.' }, 400, { 'Cache-Control': 'no-store' });
      }
      if (redirectUri && claims.redirect_uri !== redirectUri) {
        return jsonResponse({ error: 'invalid_grant', error_description: 'redirect_uri mismatch.' }, 400, { 'Cache-Control': 'no-store' });
      }
      if (!verifier) {
        return jsonResponse({ error: 'invalid_request', error_description: 'Missing PKCE code_verifier.' }, 400, { 'Cache-Control': 'no-store' });
      }
      const computedChallenge = await pkceChallengeS256(verifier);
      if (!timingSafeEqualString(computedChallenge, String(claims.code_challenge || ''))) {
        return jsonResponse({ error: 'invalid_grant', error_description: 'PKCE S256 verification failed.' }, 400, { 'Cache-Control': 'no-store' });
      }

      if (claims.resource !== audience || (params.resource && params.resource !== audience)) {
        return jsonResponse({ error: 'invalid_target', error_description: 'Resource must match this host’s MCP endpoint.' }, 400, { 'Cache-Control': 'no-store' });
      }
      const scope = String(claims.scope || SUPPORTED_OAUTH_SCOPES.join(' '));
      const accessToken = await signOAuthJwt(
        {
          token_use: 'access',
          iss: origin,
          aud: audience,
          sub: COORDINATOR_PROFILE.id,
          client_id: claims.client_id,
          scope,
          iat: nowSec,
          exp: nowSec + 43200,
        },
        configured
      );
      const refreshToken = await signOAuthJwt(
        {
          token_use: 'refresh',
          iss: origin,
          aud: audience,
          sub: COORDINATOR_PROFILE.id,
          client_id: claims.client_id,
          scope,
          iat: nowSec,
          exp: nowSec + 7776000,
        },
        configured
      );
      return jsonResponse(
        {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: 43200,
          refresh_token: refreshToken,
          scope,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (grantType === 'refresh_token') {
      const rt = params.refresh_token || '';
      const claims = await verifyOAuthJwt(rt, configured);
      if (!claims || claims.token_use !== 'refresh' || claims.iss !== origin) {
        return jsonResponse({ error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.' }, 400, { 'Cache-Control': 'no-store' });
      }
      if (claims.aud !== audience || (params.resource && params.resource !== audience)) {
        return jsonResponse({ error: 'invalid_target', error_description: 'Resource must match this host’s MCP endpoint.' }, 400, { 'Cache-Control': 'no-store' });
      }
      const scope = String(claims.scope || SUPPORTED_OAUTH_SCOPES.join(' '));
      const accessToken = await signOAuthJwt(
        {
          token_use: 'access',
          iss: origin,
          aud: audience,
          sub: COORDINATOR_PROFILE.id,
          client_id: claims.client_id,
          scope,
          iat: nowSec,
          exp: nowSec + 43200,
        },
        configured
      );
      const nextRefresh = await signOAuthJwt(
        {
          token_use: 'refresh',
          iss: origin,
          aud: audience,
          sub: COORDINATOR_PROFILE.id,
          client_id: claims.client_id,
          scope,
          iat: nowSec,
          exp: nowSec + 7776000,
        },
        configured
      );
      return jsonResponse(
        {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: 43200,
          refresh_token: nextRefresh,
          scope,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    return jsonResponse({ error: 'unsupported_grant_type', error_description: `Unsupported grant_type '${grantType}'.` }, 400, { 'Cache-Control': 'no-store' });
  }

  return jsonResponse({ error: 'Not Found' }, 404);
}

// ============================================================================
// 8. Worker Entrypoint
// ============================================================================

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/.well-known/') || url.pathname.startsWith('/oauth/')) {
      return handleOAuthAndDiscovery(request, url, env);
    }
    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) {
      return handleMcpRequest(request, url, env);
    }
    if (url.pathname.startsWith('/api/v1')) {
      return handleRestApi(request, url, env);
    }
    if (url.pathname.startsWith('/scans/')) {
      return handleScanRequest(request, url, env, ctx);
    }
    if (
      url.pathname.startsWith('/slips/') ||
      url.pathname.startsWith('/citations/cert-') ||
      url.pathname.startsWith('/claims/clm-')
    ) {
      const slipResp = await maybeHandleSlipEdgeRoute(
        request,
        url,
        env,
        resolveCanonicalOrigin(url, env)
      );
      if (slipResp) return slipResp;
    }
    return env.ASSETS.fetch(request);
  },
};
