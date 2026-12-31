#!/usr/bin/env node
/**
 * validate-slips.mjs (DRAgNEt Scalable Citation & Antedating Slip Repository v1.0)
 * --------------------------------------------------------------------------------
 * Zero-dependency Node.js validator and compact catalog compiler for block-sharded
 * slip packs (`public/slips/packs/pack-*.json`, `slip_number >= 20000`).
 *
 * Enforces:
 *   1. Block Arithmetic: `pack-<block_start>.json` with `block_start >= 20000`,
 *      `block_start % 100 === 0`, `block_end === block_start + 99`, and unique
 *      monotonic `slip_number` values inside `[block_start, block_end]`.
 *   2. Workspace & Editorial Sanitization: Zero Google Drive/Docs links or raw IDs,
 *      zero `/working_dir/` paths, zero raw 4-decimal float confidence scores,
 *      zero percentage confidence strings, and zero decimal-year strings.
 *   3. Citation Schema v3.0 & Pre-1931 Proof-Plate Floor: Scoped `CERT-<slip_number>-<NNN>`,
 *      valid `record_type` / `verification_level`, HTTPS `source_url`, pre-1931 rights gate,
 *      and mandatory R2 proof plate (`r2-scan-manifests/pack-<block_start>.json`) on every
 *      pre-1931 verified `attestation` in a `published_slip` entry.
 *   4. Cross-Tier Disjointness: Zero slug, `CERT-*`, `CLM-*`, or `target_id` collisions
 *      against published Case Files (`src/content/cases/*.md`) or embargoed targets.
 *   5. Compact Catalog Compilation (`public/slips/catalog.min.json`): Deterministic
 *      ~140-byte-per-slip index powering instant client-side filtering on `/slips/`
 *      and $O(1)$ Cloudflare Worker edge SSR permalink routing at `/slips/<slug>/`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewIssues, scholarlyIssues } from '../src/lib/reviewPolicy.mjs';
import { readScanManifest } from '../src/lib/scan-fingerprints.mjs';
import {
  canonicalJson,
  sha256Hex,
  computeChronologicalAdvance,
  parseHistoricalDateByPrecision,
  compareCodePoints,
  findWorkspaceOrDriveLeak,
  isValidIsoCalendarDate,
} from './validate-claims.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PACK_ID_RE = /^pack-(\d{5,})$/;
const SLIP_ID_RE = /^SLIP-(\d{5,})$/;
const TARGET_ID_RE = /^TGT-\d{3,}$/;
const CERT_ID_EXACT_RE = /^CERT-(\d{5,})-(\d{3}[A-Za-z]?)$/;
const DECIMAL_YEAR_RE = /(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)/i;
const RAW_SCORE_RE =
  /\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity|confidence(?:_score)?)\s*(?:=|:)\s*\d\.\d{2,4}\b/i;
const PCT_CONFIDENCE_RE = /\b\d{1,3}(?:\.\d+)?%\s*(?:confidence|certain|probability|likely)\b/i;
const FORBIDDEN_SCORE_KEY_RE =
  /(?:confidence|probability|likelihood|certainty_score|bayesian|posterior|prior_score|slpl_score|jw_score)/i;

const VALID_SLIP_STATUSES = new Set(['published_slip', 'staged_candidate', 'withdrawn']);
const VALID_POS = new Set(['noun', 'verb', 'adj', 'adv', 'int', 'phrase', 'prefix', 'suffix']);
const VALID_RECORD_TYPES = new Set(['attestation', 'contextual_evidence', 'hypothesis', 'rejected_lead']);
const VALID_VER_LEVELS = new Set(['discovered', 'agent_verified', 'human_verified', 'externally_recognized']);
const VERIFIED_VER_LEVELS = new Set(['agent_verified', 'human_verified', 'externally_recognized']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ALLOWED_PACK_KEYS = new Set([
  'schema_version',
  'pack_id',
  'block_start',
  'block_end',
  'updated_at',
  'summary_note',
  'entries',
]);

const ALLOWED_ENTRY_KEYS = new Set([
  'slip_number',
  'slip_id',
  'slug',
  'target_id',
  'headword',
  'pos',
  'sense_gloss',
  'status',
  'promoted_to_case_slug',
  'discovery_cohort',
  'updated_at',
  'staircase_telemetry',
  'prior_art_baselines',
  'citations',
  'claims',
]);

const ALLOWED_TELEMETRY_KEYS = new Set([
  'corpus_partition',
  'pre1931_rungs',
  'second_witness_date',
  'breakout_year',
  'continuity_note',
]);

const ALLOWED_BASELINE_KEYS = new Set([
  'authority',
  'entry',
  'edition_or_revision',
  'baseline_date',
  'url',
  'checked_date',
  'note',
]);

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function checkUnknownKeys(obj, allowedSet, label, errors) {
  for (const k of Object.keys(obj)) {
    if (!allowedSet.has(k)) {
      errors.push(`${label}: Disallowed or unknown property '${k}'`);
    }
  }
}

function scanSlipNodeForLeaks(node, pathLabel, fileLabel, errors, parentKey = '') {
  if (node === null || node === undefined) return;
  if (typeof node === 'string') {
    const leak = findWorkspaceOrDriveLeak(node);
    if (leak) {
      errors.push(`${fileLabel} (${pathLabel}): Workspace/private leak '${leak}'`);
    }
    if (DECIMAL_YEAR_RE.test(node)) {
      const m = node.match(DECIMAL_YEAR_RE);
      errors.push(`${fileLabel} (${pathLabel}): Uses decimal years ('${m[0]}'); use calendar years, months, and days`);
    }
    if (RAW_SCORE_RE.test(node)) {
      const m = node.match(RAW_SCORE_RE);
      errors.push(`${fileLabel} (${pathLabel}): Contains raw numerical harness/confidence score ('${m[0]}')`);
    }
    if (PCT_CONFIDENCE_RE.test(node)) {
      const m = node.match(PCT_CONFIDENCE_RE);
      errors.push(`${fileLabel} (${pathLabel}): Contains numerical percentage confidence ('${m[0]}')`);
    }
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) =>
      scanSlipNodeForLeaks(item, `${pathLabel}[${idx}]`, fileLabel, errors, parentKey)
    );
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (parentKey !== 'evidence_fingerprints_at_review' && FORBIDDEN_SCORE_KEY_RE.test(k)) {
        errors.push(`${fileLabel} (${pathLabel}.${k}): Numerical confidence/probability key '${k}' is forbidden`);
      }
      if (k === 'is_stale') {
        errors.push(`${fileLabel} (${pathLabel}.is_stale): 'is_stale' must not be serialized on disk`);
      }
      scanSlipNodeForLeaks(v, `${pathLabel}.${k}`, fileLabel, errors, k);
    }
  }
}

// The baseline's named source is authoritative. Pack keys can be historical
// placeholders, and notes after a semicolon can discuss a different dictionary.
function authorityGroup(authority) {
  const name = String(authority).split(';')[0].trim();
  const oed = /^oed(?:\d+)?\b|^oxford english dictionary\b/i.test(name);
  const mw = /^merriam[- ]webster\b|^m-w\b/i.test(name);
  if (oed && /[&/]\s*(?:merriam[- ]webster|m-w)\b/i.test(name)) return 'both';
  return oed ? 'oed' : mw ? 'mw' : 'other';
}

function dateMatches(prior, ab) {
  const normalize = date => ab.baseline_date_precision === 'circa'
    ? String(date).replace(/^c\.\s*/, '') : date;
  return normalize(prior) === normalize(ab.baseline_date);
}

function versionSpecified(value) {
  return isNonEmptyString(value) && !/^(?:unknown|unspecified|latest|none|n\/a|default|placeholder)$/i.test(value.trim());
}

function checkDictionary(b, label, errors, comparison = false) {
  const group = authorityGroup(b.authority);
  const url = URL.canParse(b.url) ? new URL(b.url) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    errors.push(label + ': invalid dictionary URL');
    return;
  }
  const host = { oed: 'oed.com', mw: 'merriam-webster.com' }[group];
  if (group === 'both' || (host && url.hostname.replace(/^www\./, '') !== host)) {
    errors.push(label + ': provide one URL matching each named dictionary');
  }
  if (host && url.pathname.startsWith('/dictionary/')) {
    const key = text => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
    let target;
    try { target = decodeURIComponent(url.pathname.slice(12)).split('_')[0]; } catch { target = ''; }
    if (!target || key(target) !== key(String(b.entry).split(',')[0])) {
      errors.push(label + ': dictionary URL does not identify the supplied entry');
    }
  } else if (host && comparison) {
    errors.push(label + ': a dictionary comparison requires the entry URL, not a search page');
  }
}

export function checkSlipResearch(entry, { submission = false } = {}) {
  const errors = [];
  const claims = Array.isArray(entry.claims) ? entry.claims.filter(c => c?.lifecycle_status === 'active') : [];
  const prior = Object.values(entry.prior_art_baselines ?? {}).filter(Boolean);
  const strict = submission || claims.some(c => Array.isArray(c.revision_history) &&
    c.revision_history.some(r => r?.model_version || r?.prompt_version));
  if (!claims.length && entry.status === 'published_slip') errors.push('missing active claim');
  if (strict) for (const b of prior) checkDictionary(b, String(b.authority), errors);
  if (strict) for (const cit of entry.citations ?? []) {
    if (cit.record_type !== 'attestation') continue;
    if (!isValidIsoCalendarDate(cit.sort_date) || Number(cit.sort_date.slice(0, 4)) !== cit.publication_year)
      errors.push(cit.id + ': publication year and citation date disagree');
    const words = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\s\u00ad-]+/gu, '');
    if (!words(cit.attested_form) || !words(cit.verbatim_quote).includes(words(cit.attested_form)))
      errors.push(cit.id + ': the quotation must contain the attested form');
  }
  const hasComparison = claims.some(c => c.type === 'antedating' && c.assessment === 'supported');
  const assertsAdvance = /\b(?:antedates?|predates?)\b|\b\d+\s+(?:calendar\s+)?years?(?:\(s\))?\s+(?:earlier|before|ahead)\b/i;
  if (!hasComparison && [entry.sense_gloss, ...(entry.citations ?? []).map(c => c.linguistic_note)]
      .some(s => assertsAdvance.test(s))) errors.push('unsubstantiated advance in attestation prose');

  for (const c of claims) {
    const fail = message => errors.push(c.id + ': ' + message);
    const ab = c.antedating_baseline;
    if (submission && Array.isArray(c.reviews)) {
      for (const review of c.reviews) {
        for (const issue of scholarlyIssues(c, review)) fail(issue);
        if (review.claim_revision === c.revision && review.recommendation === 'uphold' &&
            c.type === 'antedating' && String(review.review_checks?.comparison?.witness_pos).trim().toLowerCase()
              !== String(entry.pos).trim().toLowerCase()) fail('comparison must match the slip part of speech');
      }
    }
    if (strict) {
      const author = c.revision_history?.at(-1);
      if (![author?.model_version, author?.prompt_version].every(versionSpecified))
        fail('missing proposer model_version or prompt_version');
      if (entry.status === 'published_slip') {
        const contested = (c.reviews ?? []).some(r =>
          r.claim_revision === c.revision && r.recommendation !== 'uphold');
        const context = sha256Hex(canonicalJson([entry.headword, entry.pos, entry.sense_gloss,
          entry.prior_art_baselines, entry.citations, author]));
        const approved = (c.reviews ?? []).some(r =>
          r.slip_context_fingerprint_at_review === context &&
          r.claim_id === c.id && r.claim_revision === c.revision && r.recommendation === 'uphold' &&
          r.material_fingerprint_at_review === c.content_fingerprint &&
          r.reviewer_id?.trim().toLowerCase() !== author?.author?.trim().toLowerCase() &&
          (r.reviewer_kind === 'human' || (r.reviewer_kind === 'independent_agent' &&
            versionSpecified(r.model_version) && versionSpecified(r.prompt_version))) &&
          !contested && !reviewIssues(c, r).length &&
          c.evidence?.some(e => e.relationship === 'supports'));
        if (!approved) fail('requires independent review of the current revision, context fingerprint, supporting evidence and applicable scopes');
      }
    }
    if (c.type === 'attestation') {
      if (assertsAdvance.test(c.statement)) fail('attestation asserts a dictionary advance');
      if (ab && (strict || ab.comparison_kind !== 'earliest_in_search_scope' ||
          ab.baseline_date !== ab.attested_date?.slice(0, 4))) fail('omit antedating_baseline for an attestation');
    }
    if (!ab) {
      if (c.type === 'antedating') fail('missing comparison');
      continue;
    }
    // Legacy summaries include editorial date bounds. Require an actual year
    // even there, and an exact single-source match for new submissions.
    const source = prior.find(b => b.authority === ab.authority && b.url === ab.source_url_or_ref &&
      b.checked_date === ab.checked_date && (strict ? dateMatches(b.baseline_date, ab) :
        String(b.baseline_date).match(/\d{4}/)?.[0] === String(ab.baseline_date).match(/\d{4}/)?.[0] &&
        /\d{4}/.test(b.baseline_date)));
    if (!source) fail('comparison disagrees with prior authority, entry URL, date or inspection date');
    const cit = entry.citations?.find(t => t.id === ab.advancing_citation_ref);
    if (!cit || !ab.attested_date || !cit.sort_date?.startsWith(ab.attested_date))
      fail('attested date must agree with the cited witness at the stated precision');
    if (c.type !== 'antedating') continue;
    if (ab.comparison_kind === 'earliest_in_search_scope') fail('scope-only evidence is not an antedating');
    if (!strict || !source) continue;
    checkDictionary(source, c.id, errors, true);
    const sense = ab.entry_and_sense?.slice(source.entry?.length).replace(/^[\s,.:—(\-]+/, '').trim();
    if (ab.inspection_mode !== 'directly_inspected' || !ab.entry_and_sense?.startsWith(source.entry) ||
        !sense || ab.edition_or_revision !== source.edition_or_revision)
      fail('provide the directly inspected edition, exact entry and sense');
    if (cit?.record_type !== 'attestation' || !cit.masthead_date_verified ||
        !c.evidence?.some(e => e.ref === cit.id && e.relationship === 'supports'))
      fail('comparison requires a supporting dated attestation');
    const advance = computeChronologicalAdvance(ab.attested_date, ab.attested_date_precision,
      ab.baseline_date, ab.baseline_date_precision);
    if (!advance.isStrictlyEarlier || ab.computed_advance_display !== advance.canonicalDisplay)
      fail('comparison must give the precise calculated advance');
  }
  return errors;
}

function summarizeComparisons(claims) {
  const comparisons = [];
  for (const claim of claims) {
    const ab = claim.antedating_baseline;
    if (claim.type !== 'antedating' || claim.assessment !== 'supported' ||
        !ab || ab.comparison_kind === 'earliest_in_search_scope') continue;
    const adv = computeChronologicalAdvance(ab.attested_date, ab.attested_date_precision,
      ab.baseline_date, ab.baseline_date_precision);
    if (!adv.isStrictlyEarlier) continue;
    let years = adv.years;
    if (adv.effectivePrecision === 'circa') {
      const from = parseHistoricalDateByPrecision(ab.attested_date, ab.attested_date_precision);
      const to = parseHistoricalDateByPrecision(ab.baseline_date, ab.baseline_date_precision);
      years = to.year - (from.endYear ?? from.year);
    }
    comparisons.push({
      group: authorityGroup(ab.authority),
      authority: ab.authority,
      baseline_date: ab.baseline_date,
      attested_date: ab.attested_date,
      years,
      advance_display: adv.canonicalDisplay,
      claim_id: claim.id,
      citation_id: ab.advancing_citation_ref,
    });
  }
  return comparisons.sort((a, b) => b.years - a.years);
}

export function buildCatalogObjectFromPacks(parsedPacks, latestDateOverride = null) {
  const rows = [];
  let publishedSlips = 0;
  let stagedCandidates = 0;
  let withdrawnSlips = 0;
  let totalCitations = 0;
  let totalClaims = 0;
  let hostedScans = 0;
  let oedAntedatings = 0;
  let mwAntedatings = 0;
  let maxYearsSaved = 0;
  let cumulativeMaxYearsSaved = 0;
  let latestUpdated = '1970-01-01';

  for (const { data } of parsedPacks) {
    if (typeof data.updated_at === 'string' && data.updated_at > latestUpdated) {
      latestUpdated = data.updated_at;
    }
    for (const entry of data.entries ?? []) {
      if (typeof entry.updated_at === 'string' && entry.updated_at > latestUpdated) {
        latestUpdated = entry.updated_at;
      }
      if (entry.status === 'staged_candidate') {
        stagedCandidates += 1;
        continue;
      }
      if (entry.status === 'withdrawn') {
        withdrawnSlips += 1;
        continue;
      }
      if (entry.status !== 'published_slip') continue;

      publishedSlips += 1;
      const cits = Array.isArray(entry.citations) ? entry.citations : [];
      const clms = Array.isArray(entry.claims) ? entry.claims : [];
      totalCitations += cits.length;
      const activeClms = clms.filter((c) => c.lifecycle_status === 'active');
      totalClaims += activeClms.length;
      for (const c of cits) {
        if (c?.scan?.hosted_path) hostedScans += 1;
      }

      const comparisons = summarizeComparisons(activeClms);
      const oed = comparisons.find(c => c.group === 'oed' || c.group === 'both');
      const mw = comparisons.find(c => c.group === 'mw' || c.group === 'both');
      const other = comparisons.find(c => c.group === 'other');
      if (oed?.years > 0) oedAntedatings += 1;
      if (mw?.years > 0) mwAntedatings += 1;

      const principalClaim =
        activeClms.find((c) => c.is_principal && c.type === 'antedating') ??
        activeClms.find((c) => c.is_principal) ??
        activeClms[0] ??
        null;

      const primaryCertId =
        principalClaim?.antedating_baseline?.advancing_citation_ref ??
        oed?.citation_id ??
        mw?.citation_id ??
        cits.find((c) => c.record_type === 'attestation')?.id ??
        cits[0]?.id ??
        '';
      const primaryCit = cits.find((c) => c.id === primaryCertId) ?? cits[0] ?? {};

      const bestYrs = comparisons[0]?.years ?? 0;
      const bestAuth = !comparisons.length ? 'Attestation'
        : other?.years === bestYrs ? other.authority
        : oed?.years === bestYrs && mw?.years === bestYrs ? 'OED & M-W'
        : oed?.years === bestYrs ? 'OED' : 'M-W';

      if (bestYrs > maxYearsSaved) maxYearsSaved = bestYrs;
      cumulativeMaxYearsSaved += bestYrs;

      const prior = Object.values(entry.prior_art_baselines ?? {});
      const priorDate = group => prior.find(b => authorityGroup(b.authority) === group)?.baseline_date ?? null;

      rows.push({
        n: entry.slip_number,
        slug: entry.slug,
        hw: entry.headword,
        pos: entry.pos,
        form: String(primaryCit.attested_form ?? entry.headword),
        gloss: entry.sense_gloss,
        date: String(primaryCit.sort_date ?? ''),
        date_disp: String(primaryCit.date_display ?? ''),
        year: typeof primaryCit.publication_year === 'number' ? primaryCit.publication_year : null,
        pub: String(primaryCit.source_publication ?? ''),
        page: String(primaryCit.page_and_column ?? ''),
        quote: String(primaryCit.verbatim_quote ?? '').slice(0, 220),
        src_url: String(primaryCit.source_url ?? ''),
        oed_base: oed?.baseline_date ?? priorDate('oed'),
        oed_adv: oed?.advance_display ?? null,
        oed_yrs: oed?.years ?? null,
        mw_base: mw?.baseline_date ?? priorDate('mw'),
        mw_adv: mw?.advance_display ?? null,
        mw_yrs: mw?.years ?? null,
        best_yrs: bestYrs,
        best_auth: bestAuth,
        comparisons,
        rungs: entry.staircase_telemetry?.pre1931_rungs ?? null,
        cohort: entry.discovery_cohort,
        ver: String(primaryCit.verification_level ?? 'agent_verified'),
        rev: String(principalClaim?.review_status ?? 'unreviewed'),
        cert: String(primaryCit.id ?? ''),
        clm: String(principalClaim?.id ?? ''),
        scan: primaryCit?.scan?.hosted_path ?? null,
        pack: data.pack_id,
      });
    }
  }

  rows.sort((a, b) => b.best_yrs - a.best_yrs || compareCodePoints(a.date, b.date) || a.n - b.n);

  return {
    schema_version: '1.0',
    generated_at: latestDateOverride || (latestUpdated === '1970-01-01' ? '2026-12-11' : latestUpdated),
    counts: {
      packs: parsedPacks.length,
      published_slips: publishedSlips,
      staged_candidates: stagedCandidates,
      withdrawn_slips: withdrawnSlips,
      citations: totalCitations,
      claims: totalClaims,
      hosted_scans: hostedScans,
      oed_antedatings: oedAntedatings,
      mw_antedatings: mwAntedatings,
      max_years_saved: maxYearsSaved,
      cumulative_max_years_saved: cumulativeMaxYearsSaved,
    },
    slips: rows,
  };
}

export function validateSlips(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? DEFAULT_ROOT);
  const publicDir = path.resolve(options.publicDir ?? path.join(rootDir, 'public'));
  const slipsDir = path.resolve(options.slipsDir ?? path.join(publicDir, 'slips'));
  const packsDir = path.resolve(options.packsDir ?? path.join(slipsDir, 'packs'));
  const catalogPath = path.resolve(options.catalogPath ?? path.join(slipsDir, 'catalog.min.json'));
  const casesDir = path.resolve(options.casesDir ?? path.join(rootDir, 'src', 'content', 'cases'));
  const openQPath = path.resolve(options.openQuestionsPath ?? path.join(publicDir, 'data', 'open-questions.json'));
  const writeCatalog = Boolean(options.writeCatalog);
  const checkCatalog = options.checkCatalog !== false;

  const errors = [];
  const r2Manifest = options.r2Manifest ?? readScanManifest(publicDir);
  const existingCaseSlugs =
    options.existingCaseSlugs ??
    new Set(
      fs.existsSync(casesDir)
        ? fs
            .readdirSync(casesDir)
            .filter((f) => f.endsWith('.md'))
            .map((f) => path.basename(f, '.md'))
        : []
    );
  const existingCertIds = options.existingCertIds ?? new Set();
  const existingCaseTargetIds = options.existingCaseTargetIds ?? new Map();

  const embargoedTargetIds = new Set();
  const embargoedSlugs = new Set();
  if (fs.existsSync(openQPath)) {
    try {
      const oq = JSON.parse(fs.readFileSync(openQPath, 'utf-8'));
      for (const t of oq.targets ?? []) {
        if (t.status === 'under_review' && !t.case_slug) {
          if (t.target_id) embargoedTargetIds.add(String(t.target_id));
          if (t.headword) embargoedSlugs.add(String(t.headword).toLowerCase().trim());
        }
      }
    } catch {
      // open-questions.json errors are reported by validate-site.mjs / validate-claims.mjs
    }
  }

  const packFiles = fs.existsSync(packsDir)
    ? fs
        .readdirSync(packsDir)
        .filter((f) => f.endsWith('.json'))
        .sort(compareCodePoints)
    : [];

  const parsedPacks = [];
  const seenSlipNumbers = new Map();
  const seenSlipSlugs = new Map();
  const seenSlipTargetIds = new Map();
  const seenSlipCertIds = new Map();
  let publishedSlips = 0;
  let stagedCandidates = 0;
  let withdrawnSlips = 0;
  let slipCitations = 0;
  let slipHostedScans = 0;

  for (const fileName of packFiles) {
    const fullPath = path.join(packsDir, fileName);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
    } catch (err) {
      errors.push(`slips/packs/${fileName}: Invalid JSON (${err.message})`);
      continue;
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      errors.push(`slips/packs/${fileName}: Root JSON value must be an object`);
      continue;
    }

    const packLabel = `slips/packs/${fileName}`;
    checkUnknownKeys(data, ALLOWED_PACK_KEYS, packLabel, errors);
    scanSlipNodeForLeaks(data, '$', packLabel, errors);

    if (data.schema_version !== '1.0') {
      errors.push(`${packLabel}: Expected schema_version '1.0', got '${data.schema_version}'`);
    }

    const expectedStem = path.basename(fileName, '.json');
    const packMatch = PACK_ID_RE.exec(String(data.pack_id ?? ''));
    if (!packMatch || data.pack_id !== expectedStem) {
      errors.push(`${packLabel}: pack_id '${data.pack_id}' must match filename stem '${expectedStem}' ('pack-NNNNN')`);
    }

    const blockStart = data.block_start;
    const blockEnd = data.block_end;
    if (!Number.isInteger(blockStart) || blockStart < 20000 || blockStart % 100 !== 0) {
      errors.push(`${packLabel}: block_start '${blockStart}' must be an integer >= 20000 divisible by 100`);
    } else if (packMatch && Number(packMatch[1]) !== blockStart) {
      errors.push(`${packLabel}: pack_id '${data.pack_id}' must match block_start ${blockStart}`);
    }
    if (!Number.isInteger(blockEnd) || blockEnd !== blockStart + 99) {
      errors.push(`${packLabel}: block_end '${blockEnd}' must equal block_start + 99 (${blockStart + 99})`);
    }
    if (!isValidIsoCalendarDate(String(data.updated_at ?? ''))) {
      errors.push(`${packLabel}: updated_at '${data.updated_at}' must be YYYY-MM-DD`);
    }
    if (data.summary_note !== undefined && data.summary_note !== null && typeof data.summary_note !== 'string') {
      errors.push(`${packLabel}: summary_note must be string or null`);
    }

    if (!Array.isArray(data.entries) || data.entries.length === 0 || data.entries.length > 100) {
      errors.push(`${packLabel}: entries must be an array of 1..100 slip entries`);
      continue;
    }

    let prevSlipNum = -1;
    for (let idx = 0; idx < data.entries.length; idx++) {
      const entry = data.entries[idx];
      const eLabel = `${packLabel} [entries[${idx}]]`;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`${eLabel}: Entry must be an object`);
        continue;
      }
      checkUnknownKeys(entry, ALLOWED_ENTRY_KEYS, eLabel, errors);
      if (Array.isArray(entry.citations) && Array.isArray(entry.claims)) {
        for (const error of checkSlipResearch(entry, { submission: options.submission }))
          errors.push(`${eLabel} (${entry.slug}): ${error}`);
      }

      const n = entry.slip_number;
      if (!Number.isInteger(n) || n < blockStart || n > blockEnd) {
        errors.push(`${eLabel}: slip_number '${n}' must lie within [${blockStart}, ${blockEnd}]`);
      } else {
        if (n <= prevSlipNum) {
          errors.push(`${eLabel}: entries must be sorted strictly ascending by slip_number (${n} <= ${prevSlipNum})`);
        }
        prevSlipNum = n;
        if (seenSlipNumbers.has(n)) {
          errors.push(`${eLabel}: Duplicate slip_number ${n} (already in ${seenSlipNumbers.get(n)})`);
        } else {
          seenSlipNumbers.set(n, fileName);
        }
      }

      const slipIdMatch = SLIP_ID_RE.exec(String(entry.slip_id ?? ''));
      if (!slipIdMatch || Number(slipIdMatch[1]) !== n) {
        errors.push(`${eLabel}: slip_id '${entry.slip_id}' must equal 'SLIP-${n}'`);
      }

      const slug = String(entry.slug ?? '');
      if (!SLUG_RE.test(slug)) {
        errors.push(`${eLabel}: Invalid kebab-case slug '${slug}'`);
      } else {
        if (seenSlipSlugs.has(slug)) {
          errors.push(`${eLabel}: Duplicate slip slug '${slug}' (already in ${seenSlipSlugs.get(slug)})`);
        } else {
          seenSlipSlugs.set(slug, fileName);
        }
        if (existingCaseSlugs.has(slug) && !(entry.status === 'withdrawn' && entry.promoted_to_case_slug === slug)) {
          errors.push(
            `${eLabel}: Slip slug '${slug}' collides with published Case File src/content/cases/${slug}.md (mark slip status='withdrawn' and promoted_to_case_slug='${slug}' when promoting)`
          );
        }
      }

      const tid = String(entry.target_id ?? '');
      if (!TARGET_ID_RE.test(tid)) {
        errors.push(`${eLabel}: target_id '${tid}' must match 'TGT-NNN'`);
      } else {
        if (seenSlipTargetIds.has(tid)) {
          errors.push(`${eLabel}: Duplicate slip target_id '${tid}' (already in ${seenSlipTargetIds.get(tid)})`);
        } else {
          seenSlipTargetIds.set(tid, fileName);
        }
        if (existingCaseTargetIds.has(tid) && entry.status !== 'withdrawn') {
          errors.push(
            `${eLabel}: target_id '${tid}' is already claimed by Case File ${existingCaseTargetIds.get(tid)}.md`
          );
        }
      }

      if (embargoedTargetIds.has(tid) || embargoedSlugs.has(slug)) {
        errors.push(`${eLabel}: Target '${tid}' / '${slug}' is marked 'under_review' (embargoed) in open-questions.json`);
      }

      if (!isNonEmptyString(entry.headword)) {
        errors.push(`${eLabel}: Missing non-empty headword`);
      }
      if (!VALID_POS.has(entry.pos)) {
        errors.push(`${eLabel}: Invalid pos '${entry.pos}'`);
      }
      if (!isNonEmptyString(entry.sense_gloss) || entry.sense_gloss.length > 320) {
        errors.push(`${eLabel}: sense_gloss must be 1..320 characters`);
      }
      if (!VALID_SLIP_STATUSES.has(entry.status)) {
        errors.push(`${eLabel}: Invalid status '${entry.status}'`);
      } else if (entry.status === 'published_slip') {
        publishedSlips += 1;
      } else if (entry.status === 'staged_candidate') {
        stagedCandidates += 1;
      } else if (entry.status === 'withdrawn') {
        withdrawnSlips += 1;
      }

      if (
        entry.promoted_to_case_slug !== undefined &&
        entry.promoted_to_case_slug !== null &&
        (!SLUG_RE.test(String(entry.promoted_to_case_slug)) || entry.status !== 'withdrawn')
      ) {
        errors.push(`${eLabel}: promoted_to_case_slug requires status='withdrawn' and a valid kebab-case slug`);
      }
      if (!isNonEmptyString(entry.discovery_cohort)) {
        errors.push(`${eLabel}: Missing non-empty discovery_cohort`);
      }
      if (!isValidIsoCalendarDate(String(entry.updated_at ?? ''))) {
        errors.push(`${eLabel}: updated_at '${entry.updated_at}' must be YYYY-MM-DD`);
      }

      if (entry.staircase_telemetry !== undefined && entry.staircase_telemetry !== null) {
        const st = entry.staircase_telemetry;
        if (typeof st !== 'object' || Array.isArray(st)) {
          errors.push(`${eLabel}.staircase_telemetry: Must be an object or null`);
        } else {
          checkUnknownKeys(st, ALLOWED_TELEMETRY_KEYS, `${eLabel}.staircase_telemetry`, errors);
          if (!isNonEmptyString(st.corpus_partition)) {
            errors.push(`${eLabel}.staircase_telemetry: corpus_partition must be a non-empty string`);
          }
          if (st.pre1931_rungs !== undefined && st.pre1931_rungs !== null) {
            if (!Number.isInteger(st.pre1931_rungs) || st.pre1931_rungs < 1) {
              errors.push(`${eLabel}.staircase_telemetry: pre1931_rungs must be an integer >= 1 or null`);
            }
          }
        }
      }

      if (
        !entry.prior_art_baselines ||
        typeof entry.prior_art_baselines !== 'object' ||
        Array.isArray(entry.prior_art_baselines) ||
        Object.keys(entry.prior_art_baselines).length === 0
      ) {
        errors.push(`${eLabel}: prior_art_baselines must be a non-empty object map`);
      } else {
        for (const [bKey, bVal] of Object.entries(entry.prior_art_baselines)) {
          const bLabel = `${eLabel}.prior_art_baselines.${bKey}`;
          if (!bVal || typeof bVal !== 'object' || Array.isArray(bVal)) {
            errors.push(`${bLabel}: Must be an object`);
            continue;
          }
          checkUnknownKeys(bVal, ALLOWED_BASELINE_KEYS, bLabel, errors);
          for (const reqK of ['authority', 'entry', 'baseline_date']) {
            if (!isNonEmptyString(bVal[reqK])) {
              errors.push(`${bLabel}: '${reqK}' must be a non-empty string`);
            }
          }
          if (!String(bVal.url ?? '').startsWith('https://')) {
            errors.push(`${bLabel}: url '${bVal.url}' must start with 'https://'`);
          }
          if (!isValidIsoCalendarDate(String(bVal.checked_date ?? ''))) {
            errors.push(`${bLabel}: checked_date '${bVal.checked_date}' must be YYYY-MM-DD`);
          }
        }
      }

      if (!Array.isArray(entry.citations) || entry.citations.length === 0) {
        errors.push(`${eLabel}: citations must be a non-empty array`);
      } else {
        let hasVerifiedPlatedAttestation = false;
        for (const c of entry.citations) {
          const cid = String(c?.id ?? '');
          const cLabel = `${eLabel} [${cid || 'citation'}]`;
          const cm = CERT_ID_EXACT_RE.exec(cid);
          if (!cm || Number(cm[1]) !== n) {
            errors.push(`${cLabel}: Citation id '${cid}' must match 'CERT-${n}-<NNN>'`);
          }
          if (seenSlipCertIds.has(cid)) {
            errors.push(`${cLabel}: Duplicate slip citation id '${cid}' (already in ${seenSlipCertIds.get(cid)})`);
          } else if (existingCertIds.has(cid)) {
            errors.push(`${cLabel}: Citation id '${cid}' collides with public/ledgers/*.json`);
          } else if (cid) {
            seenSlipCertIds.set(cid, fileName);
          }

          if (c.slug !== cid.toLowerCase()) {
            errors.push(`${cLabel}: Citation slug '${c.slug}' must equal '${cid.toLowerCase()}'`);
          }
          if (c.case_slug !== slug) {
            errors.push(`${cLabel}: case_slug '${c.case_slug}' must equal slip slug '${slug}'`);
          }
          if (!VALID_RECORD_TYPES.has(c.record_type)) {
            errors.push(`${cLabel}: Invalid record_type '${c.record_type}'`);
          }
          if (!VALID_VER_LEVELS.has(c.verification_level)) {
            errors.push(`${cLabel}: Invalid verification_level '${c.verification_level}'`);
          }
          if (
            (c.record_type === 'attestation' || c.record_type === 'hypothesis') &&
            !String(c.source_url ?? '').startsWith('https://')
          ) {
            errors.push(`${cLabel}: ${c.record_type} requires an https:// source_url`);
          }

          if (!c.scan || typeof c.scan !== 'object' || Array.isArray(c.scan)) {
            errors.push(`${cLabel}: scan must be an object`);
            continue;
          }

          const hosted = c.scan.hosted_path;
          const pubYr = c.publication_year;
          if (hosted && (!Number.isInteger(pubYr) || pubYr < 1000 || pubYr > 2999)) {
            errors.push(`${cLabel}: Hosted scans require an explicit publication_year`);
          }
          if (hosted) {
            const expectedPrefix = `/scans/slips/${data.pack_id}/${cid}`;
            if (!String(hosted).startsWith(expectedPrefix) || !String(hosted).endsWith('.webp')) {
              errors.push(
                `${cLabel}: scan.hosted_path '${hosted}' must start with '${expectedPrefix}' and end with '.webp'`
              );
            }
            const diskPath = path.join(publicDir, String(hosted).replace(/^\/+/, ''));
            const r2Entry = r2Manifest[hosted];
            if (fs.existsSync(diskPath)) {
              const sz = fs.statSync(diskPath).size;
              if (sz > MAX_IMAGE_BYTES) {
                errors.push(`${cLabel}: Hosted scan '${hosted}' exceeds 5 MB (${sz} bytes)`);
              }
              if (entry.status === 'published_slip') slipHostedScans += 1;
            } else if (r2Entry && typeof r2Entry.bytes === 'number') {
              if (r2Entry.bytes > MAX_IMAGE_BYTES) {
                errors.push(`${cLabel}: R2-hosted scan '${hosted}' exceeds 5 MB (${r2Entry.bytes} bytes)`);
              }
              if (entry.status === 'published_slip') slipHostedScans += 1;
            } else {
              errors.push(
                `${cLabel}: Missing hosted scan '${hosted}' (not in public/scans/ or public/data/r2-scan-manifests/${data.pack_id}.json)`
              );
            }
            if (typeof pubYr === 'number' && pubYr > 1930 && c.scan.rights_cleared !== true) {
              errors.push(
                `${cLabel}: Post-1930 work (${pubYr}) may not bundle hosted scan '${hosted}' without rights_cleared=true`
              );
            }
          } else if (
            entry.status === 'published_slip' &&
            c.record_type === 'attestation' &&
            VERIFIED_VER_LEVELS.has(c.verification_level) &&
            typeof pubYr === 'number' &&
            pubYr <= 1930
          ) {
            errors.push(
              `${cLabel}: Published pre-1931 verified attestation (${pubYr}) requires an R2 proof plate (scan.hosted_path); keep entry status='staged_candidate' until plated`
            );
          }

          if (
            c.record_type === 'attestation' &&
            VERIFIED_VER_LEVELS.has(c.verification_level) &&
            c.masthead_date_verified === true &&
            (typeof pubYr !== 'number' || pubYr > 1930 || Boolean(hosted))
          ) {
            hasVerifiedPlatedAttestation = true;
          }
          if (entry.status === 'published_slip') {
            slipCitations += 1;
          }
        }

        if (entry.status === 'published_slip' && !hasVerifiedPlatedAttestation) {
          errors.push(
            `${eLabel} (${slug}): status='published_slip' requires at least 1 verified attestation with masthead_date_verified=true and R2 proof plate`
          );
        }
      }

      if (!Array.isArray(entry.claims) || entry.claims.length === 0) {
        errors.push(`${eLabel}: claims must be a non-empty array`);
      } else if (entry.status === 'published_slip') {
        const activeReviewsOk = entry.claims
          .filter((clm) => clm?.lifecycle_status === 'active')
          .every(
            (clm) =>
              clm.review_status === 'independently_agent_reviewed' || clm.review_status === 'human_reviewed'
          );
        if (!activeReviewsOk) {
          errors.push(
            `${eLabel} (${slug}): All active claims on a 'published_slip' entry must be 'independently_agent_reviewed' or 'human_reviewed'`
          );
        }
      }
    }

    parsedPacks.push({ fullPath, fileName, data });
  }

  let catalog = null;
  if (packFiles.length > 0 || writeCatalog || fs.existsSync(catalogPath)) {
    catalog = buildCatalogObjectFromPacks(parsedPacks);
    const serialized = JSON.stringify(catalog, null, 2) + '\n';
    if (writeCatalog && !errors.length) {
      fs.mkdirSync(path.dirname(catalogPath), { recursive: true });
      fs.writeFileSync(catalogPath, serialized, 'utf-8');
    } else if (checkCatalog && packFiles.length > 0) {
      if (!fs.existsSync(catalogPath)) {
        errors.push(
          `Missing public/slips/catalog.min.json (run 'node scripts/validate-slips.mjs --write-catalog' to compile)`
        );
      } else {
        const onDisk = fs.readFileSync(catalogPath, 'utf-8');
        if (onDisk !== serialized) {
          errors.push(
            `public/slips/catalog.min.json is out of sync with public/slips/packs/pack-*.json (run 'node scripts/validate-slips.mjs --write-catalog')`
          );
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    catalog,
    stats: {
      packs: parsedPacks.length,
      publishedSlips,
      stagedCandidates,
      withdrawnSlips,
      slipCitations,
      slipHostedScans,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const writeCatalog = args.includes('--write-catalog');
  const checkCatalog = !args.includes('--no-check-catalog');
  const rootIdx = args.indexOf('--root');
  const rootDir = rootIdx !== -1 && args[rootIdx + 1] ? path.resolve(args[rootIdx + 1]) : DEFAULT_ROOT;

  const res = validateSlips({ rootDir, writeCatalog, checkCatalog, submission: args.includes('--submission') });
  if (!res.ok) {
    console.error(`SLIP_PACK_VALIDATION_FAILED with ${res.errors.length} error(s):`);
    for (const e of res.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(
    `SLIP_PACK_CHECKS_PASSED (${res.stats.packs} pack(s), ${res.stats.publishedSlips} published slip(s), ${res.stats.stagedCandidates} staged candidate(s), ${res.stats.slipCitations} citations, ${res.stats.slipHostedScans} R2 proof scan(s)${writeCatalog ? '; catalog.min.json updated' : ''}).`
  );
}
