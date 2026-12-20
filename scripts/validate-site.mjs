#!/usr/bin/env node
/**
 * validate-site.mjs (DRAgNEt v3 + Claim Architecture v1.0 + Article View v4.3.1)
 * ------------------------------------------------------------------------------
 * Zero-dependency Node.js validator executed automatically before/during `astro build`
 * (including inside Cloudflare Workers Builds, GitHub Actions, and local `npm run build`).
 *
 * Enforces:
 *   1. Workspace Sanitization: Zero Google Drive/Docs links or internal IDs in src/, docs/, schemas/, public/, research-system/.
 *   2. Ledger Schema v3.0 & Reprint Stemmas: Valid record_type & 4-level verification_level, non-duplicate IDs,
 *      mandatory human_verified_by/date on 'human_verified', external_recognition on 'externally_recognized',
 *      and acyclic/resolved 'reprint_of' + kebab-case 'stemma_cluster_id' lineage metadata.
 *   3. Evidence & Image-Rights Gate: HTTPS source_url on attestations/hypotheses; hosted_path exists (<= 5 MB);
 *      works with publication_year > 1930 cannot bundle scans in public/scans/ unless rights_cleared === true.
 *   4. Astro Case Frontmatter & Bidirectional Cross-Referencing: Every CERT-... and CLM-... ID in a Case File's frontmatter or body exists
 *      (and every prose-referenced CLM-... has lifecycle_status === 'active'), and every published Case File is
 *      synchronized with public/data/open-questions.json when present.
 *   5. Editorial Lint & Plain-English Articles (src/content/articles/*.md): 'Last, First' authorCitation; zero raw
 *      4-decimal harness scores or decimal-year strings; 1-to-1 case pairing, verified R2 hero/featured scans,
 *      resolved inline /citations/cert-.../ links, active claimRefs, and zero raw CERT-... or CLM-... codes in article prose.
 *   6. Claim-Level Architecture v1.0: Delegates to validateClaims() across public/claims/*.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findWorkspaceOrDriveLeak, validateClaims } from './validate-claims.mjs';
import { validateSlips } from './validate-slips.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const VALID_RECORD_TYPES = new Set(['attestation', 'contextual_evidence', 'hypothesis', 'rejected_lead']);
const VALID_VER_LEVELS = new Set(['discovered', 'agent_verified', 'human_verified', 'externally_recognized']);
const VALID_PUB_STATUSES = new Set([
  'working_paper',
  'manuscript_in_preparation',
  'under_review',
  'published_article',
  'dictionary_submitted',
]);
const REQUIRED_ASTRO_TOP_KEYS = [
  'title',
  'subtitle',
  'headword',
  'targetId',
  'caseNumber',
  'ledgerSlug',
  'publicationStatus',
  'publicationStatusNote',
  'pubDate',
  'priorArtSummary',
  'earliestKnownAttestation',
  'earliestNewDiscovery',
  'establishedFacts',
  'originHypothesis',
  'chronologyTimeline',
  'featuredScanIds',
  'rejectedLeadIds',
  'reuseKit',
];
const REQUIRED_NESTED_OBJECT_KEYS = {
  earliestKnownAttestation: ['form', 'dateDisplay', 'year', 'source', 'citedIn', 'url'],
  earliestNewDiscovery: ['form', 'dateDisplay', 'year', 'source', 'location', 'antedatingSummary', 'archiveUrl', 'certId'],
  originHypothesis: ['label', 'summary', 'boundaryNote'],
  reuseKit: ['wikipediaPrimaryRef', 'wikipediaGuidance', 'wiktionaryQuote', 'adsLDispatch', 'oedSlipSummary'],
};
const VERIFIED_LEVELS = new Set(['agent_verified', 'human_verified', 'externally_recognized']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const WORKSPACE_LEAK_RE = new RegExp(
  [
    'drive[.]google[.]com',
    'docs[.]google[.]com',
    'googledrive[:][/][/]',
    'workspace[_]drive[_]folder[_]id',
    'evidence[_]scans[_]folder[_]id',
    'scan[_]evidence[_]drive[_]id',
    '\\bDrive\\s+ID\\b',
    '[/]working[_]dir[/]',
    '[/]home[/]spark[/]',
    'artifacts[/]file[_]generation',
    '\\bwt-agent-\\d+\\b',
    '\\bc_[0-9a-f]{12,}\\b',
  ].join('|'),
  'i'
);
const RAW_SCORE_RE = /\b(?:SLPL|JW|jaro[_ -]?winkler|skeleton_similarity)\s*=\s*\d\.\d{3,4}\b/i;
const DECIMAL_YEAR_RE = /(?:-?\b\d+\.\d+\s*(?:yrs?|years?)\b)/i;
const CERT_ID_RE = /\bCERT-\d{3,}-\d{3}[A-Za-z]?\b/g;
const CERT_ID_EXACT_RE = /^CERT-\d{3,}-\d{3}[A-Za-z]?$/;
const CLAIM_ID_RE = /\bCLM-\d{3,}-\d{3}\b/g;
const INLINE_CERT_URL_RE = /\/citations\/(cert-\d{3,}-\d{3}[a-z]?)\//gi;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__pycache__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function extractFrontmatterField(fmText, key) {
  const re = new RegExp(`^${key}:[ \\t]*(.+)$`, 'm');
  const m = fmText.match(re);
  if (!m) return '';
  return m[1].trim().replace(/^['"]|['"]$/g, '');
}

function extractTopLevelBlock(fmText, topKey) {
  const lines = fmText.split(/\r?\n/);
  let inBlock = false;
  const collected = [];
  for (const line of lines) {
    if (!inBlock) {
      if (new RegExp(`^${topKey}:(?:[ \\t]|$)`).test(line)) {
        inBlock = true;
        collected.push(line);
      }
      continue;
    }
    if (/^[A-Za-z0-9_]+:(?:[ \t]|$)/.test(line)) {
      break;
    }
    collected.push(line);
  }
  return inBlock ? collected.join('\n') : null;
}

export function validateAstroFrontmatterText(fmText, cf) {
  const errs = [];
  for (const key of REQUIRED_ASTRO_TOP_KEYS) {
    const keyRe = new RegExp(`^${key}:(?:[ \\t]|$)`, 'm');
    if (!keyRe.test(fmText)) {
      errs.push(`${cf}: Missing required Astro frontmatter field '${key}'`);
    }
  }
  const pubStatus = extractFrontmatterField(fmText, 'publicationStatus');
  if (pubStatus && !VALID_PUB_STATUSES.has(pubStatus)) {
    errs.push(`${cf}: Invalid Astro frontmatter publicationStatus '${pubStatus}'`);
  }
  for (const [parentKey, subKeys] of Object.entries(REQUIRED_NESTED_OBJECT_KEYS)) {
    const block = extractTopLevelBlock(fmText, parentKey);
    if (!block) continue;
    const inlinePayload = block.replace(new RegExp(`^${parentKey}:[ \\t]*`), '').trim();
    if (inlinePayload.startsWith('{')) {
      let parsedInline = null;
      try {
        parsedInline = JSON.parse(inlinePayload);
      } catch {
        parsedInline = null;
      }
      for (const sk of subKeys) {
        if (parsedInline && typeof parsedInline === 'object') {
          const val = parsedInline[sk];
          if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
            errs.push(`${cf}: Missing or empty required Astro frontmatter field '${parentKey}.${sk}'`);
          }
        } else {
          const flowRe = new RegExp(`['"]?${sk}['"]?[ \\t]*:[ \\t]*(?!['"]{2}[ \\t]*[,}])\\S`);
          if (!flowRe.test(inlinePayload)) {
            errs.push(`${cf}: Missing or empty required Astro frontmatter field '${parentKey}.${sk}'`);
          }
        }
      }
      continue;
    }
    for (const sk of subKeys) {
      const skRe = new RegExp(`^[ \\t]+${sk}:(?:[ \\t]*(?!['"]{2}[ \\t]*$)\\S|[ \\t]*\\r?\\n[ \\t]{3,}\\S)`, 'm');
      if (!skRe.test(block)) {
        errs.push(`${cf}: Missing or empty required Astro frontmatter field '${parentKey}.${sk}'`);
      }
    }
  }
  return errs;
}

function extractFrontmatterList(fmText, key) {
  const lines = fmText.split(/\r?\n/);
  const out = [];
  let inList = false;
  for (const line of lines) {
    if (!inList) {
      const m = line.match(new RegExp(`^${key}:\\s*(.*)$`));
      if (m) {
        const inline = m[1].trim();
        if (inline.startsWith('[') && inline.endsWith(']')) {
          const inner = inline.slice(1, -1).trim();
          if (inner) {
            for (const part of inner.split(',')) {
              const cleaned = part.trim().replace(/^['"]|['"]$/g, '');
              if (cleaned) out.push(cleaned);
            }
          }
          return out;
        }
        inList = true;
      }
      continue;
    }
    if (/^\s*-\s+/.test(line)) {
      const item = line.replace(/^\s*-\s+/, '').trim().replace(/^['"]|['"]$/g, '');
      if (item && !item.includes(':')) out.push(item);
    } else if (/^\S/.test(line)) {
      break;
    }
  }
  return out;
}

export function detectReprintCycles(reprintParentByCertId) {
  const cycles = [];
  const seen = new Set();
  for (const startId of Array.from(reprintParentByCertId.keys()).sort()) {
    const visited = [];
    let cur = startId;
    while (cur && reprintParentByCertId.has(cur)) {
      if (visited.includes(cur)) {
        const idx = visited.indexOf(cur);
        const loop = [...visited.slice(idx), cur];
        const sig = loop.slice(0, -1).sort().join('->');
        if (!seen.has(sig)) {
          seen.add(sig);
          cycles.push(loop);
        }
        break;
      }
      visited.push(cur);
      cur = reprintParentByCertId.get(cur);
    }
  }
  return cycles;
}

export function validateSite(rootDir = ROOT) {
  const errors = [];
  const casesDir = path.join(rootDir, 'src', 'content', 'cases');
  const articlesDir = path.join(rootDir, 'src', 'content', 'articles');
  const ledgersDir = path.join(rootDir, 'public', 'ledgers');
  const claimsDir = path.join(rootDir, 'public', 'claims');
  const publicDir = path.join(rootDir, 'public');
  const r2ManifestPath = path.join(publicDir, 'data', 'r2-scan-manifest.json');
  const r2ManifestDir = path.join(publicDir, 'data', 'r2-scan-manifests');
  const r2Manifest = {};
  if (fs.existsSync(r2ManifestPath)) {
    const baseEntries = JSON.parse(fs.readFileSync(r2ManifestPath, 'utf-8'));
    for (const [hostedPath, entry] of Object.entries(baseEntries)) {
      if (typeof entry?.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.sha256)) {
        errors.push(`r2-scan-manifest.json [${hostedPath}]: Expected a SHA-256 digest`);
      }
      r2Manifest[hostedPath] = entry;
    }
  }
  if (fs.existsSync(r2ManifestDir)) {
    const seenPerCase = new Map();
    for (const file of fs.readdirSync(r2ManifestDir).filter((f) => f.endsWith('.json')).sort()) {
      const filePath = path.join(r2ManifestDir, file);
      let entries;
      try {
        entries = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      } catch (err) {
        errors.push(`r2-scan-manifests/${file}: Invalid JSON (${err.message})`);
        continue;
      }
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
        errors.push(`r2-scan-manifests/${file}: Expected a JSON object`);
        continue;
      }
      for (const [hostedPath, entry] of Object.entries(entries)) {
        if (typeof entry?.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.sha256)) {
          errors.push(`r2-scan-manifests/${file} [${hostedPath}]: Expected a SHA-256 digest`);
        }
        const prev = seenPerCase.get(hostedPath);
        if (prev && prev !== file) {
          errors.push(`r2-scan-manifests/${file} [${hostedPath}]: Duplicate scan entry already defined in r2-scan-manifests/${prev}`);
        }
        seenPerCase.set(hostedPath, file);
        r2Manifest[hostedPath] = entry;
      }
    }
  }

  // 1. Check workspace identifiers
  const checkExts = new Set(['.json', '.md', '.astro', '.ts', '.js', '.mjs', '.py']);
  for (const sub of ['src', 'docs', 'schemas']) {
    for (const f of walkFiles(path.join(rootDir, sub), checkExts)) {
      const txt = fs.readFileSync(f, 'utf-8');
      const hit = findWorkspaceOrDriveLeak(txt);
      if (hit) {
        errors.push(`Workspace identifier/URL '${hit}' in ${path.relative(rootDir, f)}`);
      }
    }
  }
  for (const sub of ['public', 'research-system']) {
    for (const f of walkFiles(path.join(rootDir, sub), checkExts)) {
      const txt = fs.readFileSync(f, 'utf-8');
      const m = txt.match(WORKSPACE_LEAK_RE);
      if (m) {
        errors.push(`Workspace identifier/URL '${m[0]}' in ${path.relative(rootDir, f)}`);
      }
    }
  }

  // 2. Validate ledgers & collect global CERT-* index + reprint_of edges
  const ledgerMap = new Map();
  const ledgerRecordsBySlug = new Map();
  const globalCertFileMap = new Map();
  const pendingCertReprintTargets = [];
  const reprintParentByCertId = new Map();
  const citationSlugs = new Set();
  const ledgerFiles = fs.existsSync(ledgersDir)
    ? fs.readdirSync(ledgersDir).filter((f) => f.endsWith('.json')).sort()
    : [];
  if (ledgerFiles.length === 0) {
    errors.push('No JSON ledgers found in public/ledgers/');
  }

  let totalCitations = 0;
  let totalHostedScans = 0;

  for (const lf of ledgerFiles) {
    const lp = path.join(ledgersDir, lf);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(lp, 'utf-8'));
    } catch (err) {
      errors.push(`${lf}: Invalid JSON (${err.message})`);
      continue;
    }

    if (data.schema_version !== '3.0') {
      errors.push(`${lf}: Expected schema_version '3.0', got '${data.schema_version}'`);
    }
    if (!Array.isArray(data.citations) || data.citations.length === 0) {
      errors.push(`${lf}: Missing or empty 'citations' array`);
      continue;
    }

    const seenIds = new Set();
    const recordMap = new Map();
    for (const c of data.citations) {
      const cid = String(c.id || '');
      if (!cid) {
        errors.push(`${lf}: Citation record missing 'id'`);
        continue;
      }
      if (seenIds.has(cid)) {
        errors.push(`${lf}: Duplicate citation id '${cid}'`);
      }
      seenIds.add(cid);
      recordMap.set(cid, c);
      globalCertFileMap.set(cid, lf);

      if (c.slug !== cid.toLowerCase()) {
        errors.push(`${lf} [${cid}]: Citation slug must be '${cid.toLowerCase()}'`);
      } else if (citationSlugs.has(c.slug)) {
        errors.push(`${lf} [${cid}]: Duplicate citation route '${c.slug}'`);
      }
      citationSlugs.add(c.slug);

      if (!VALID_RECORD_TYPES.has(c.record_type)) {
        errors.push(`${lf} [${cid}]: Invalid record_type '${c.record_type}'`);
      }
      if (!VALID_VER_LEVELS.has(c.verification_level)) {
        errors.push(`${lf} [${cid}]: Invalid verification_level '${c.verification_level}'`);
      }
      if (c.verification_level === 'human_verified' && (!c.human_verified_by || !c.human_verified_date)) {
        errors.push(`${lf} [${cid}]: 'human_verified' requires human_verified_by and human_verified_date`);
      }
      if (c.verification_level === 'externally_recognized' && !c.external_recognition) {
        errors.push(`${lf} [${cid}]: 'externally_recognized' requires external_recognition`);
      }
      if (
        (c.record_type === 'attestation' || c.record_type === 'hypothesis') &&
        !String(c.source_url || '').startsWith('https://')
      ) {
        errors.push(`${lf} [${cid}]: ${c.record_type} requires an https:// source_url`);
      }

      if (c.reprint_of !== undefined && c.reprint_of !== null) {
        if (typeof c.reprint_of !== 'string' || c.reprint_of.trim().length === 0) {
          errors.push(`${lf} [${cid}]: reprint_of must be a non-empty string or null`);
        } else {
          const rep = c.reprint_of.trim();
          if (rep === cid) {
            errors.push(`${lf} [${cid}]: Self-referential reprint_of '${rep}' is forbidden`);
          } else if (/^cert-/i.test(rep)) {
            if (!CERT_ID_EXACT_RE.test(rep)) {
              errors.push(`${lf} [${cid}]: Invalid CERT-* reprint_of identifier '${rep}'`);
            } else {
              pendingCertReprintTargets.push({ lf, cid, targetId: rep });
              reprintParentByCertId.set(cid, rep);
            }
          }
        }
      }

      if (c.stemma_cluster_id !== undefined && c.stemma_cluster_id !== null) {
        if (typeof c.stemma_cluster_id !== 'string' || !SLUG_RE.test(c.stemma_cluster_id)) {
          errors.push(
            `${lf} [${cid}]: stemma_cluster_id '${c.stemma_cluster_id}' must be a lowercase kebab-case slug or null`
          );
        }
      }

      if (!c.scan || typeof c.scan !== 'object' || Array.isArray(c.scan)) {
        errors.push(`${lf} [${cid}]: Scan metadata must be an object`);
        continue;
      }
      const hosted = c.scan.hosted_path;
      const pubYr = c.publication_year;
      if (hosted) {
        const diskPath = path.join(publicDir, String(hosted).replace(/^\/+/, ''));
        const r2Entry = r2Manifest[hosted];
        if (fs.existsSync(diskPath)) {
          const sz = fs.statSync(diskPath).size;
          if (sz > MAX_IMAGE_BYTES) {
            errors.push(`${lf} [${cid}]: Hosted scan '${hosted}' exceeds 5 MB (${sz} bytes)`);
          }
          totalHostedScans += 1;
        } else if (r2Entry && typeof r2Entry.bytes === 'number') {
          if (r2Entry.bytes > MAX_IMAGE_BYTES) {
            errors.push(`${lf} [${cid}]: R2-hosted scan '${hosted}' exceeds 5 MB (${r2Entry.bytes} bytes)`);
          }
          totalHostedScans += 1;
        } else {
          errors.push(`${lf} [${cid}]: Missing hosted scan file '${hosted}' (not in public/scans/, r2-scan-manifest.json, or r2-scan-manifests/)`);
        }
        if (typeof pubYr === 'number' && pubYr > 1930 && c.scan.rights_cleared !== true) {
          errors.push(
            `${lf} [${cid}]: Post-1930 work (${pubYr}) may not bundle hosted scan '${hosted}' without rights_cleared=true`
          );
        }
      }
    }

    const lSlug = path.basename(lf, '.json');
    ledgerMap.set(lSlug, seenIds);
    ledgerRecordsBySlug.set(lSlug, recordMap);
    totalCitations += seenIds.size;
  }

  for (const { lf, cid, targetId } of pendingCertReprintTargets) {
    if (!globalCertFileMap.has(targetId)) {
      errors.push(`${lf} [${cid}]: reprint_of target '${targetId}' does not exist in public/ledgers/*.json`);
    }
  }
  for (const cyc of detectReprintCycles(reprintParentByCertId)) {
    errors.push(`Citation reprint_of cycle detected: ${cyc.join(' -> ')}`);
  }

  const claimFiles = fs.existsSync(claimsDir)
    ? fs.readdirSync(claimsDir).filter((f) => f.endsWith('.json')).sort()
    : [];
  const globalClaimStatusById = new Map();
  for (const clmFile of claimFiles) {
    try {
      const cData = JSON.parse(fs.readFileSync(path.join(claimsDir, clmFile), 'utf-8'));
      for (const clm of cData.claims ?? []) {
        if (clm && typeof clm.id === 'string') {
          globalClaimStatusById.set(clm.id, {
            file: clmFile,
            case_slug: cData.case_slug || path.basename(clmFile, '.json'),
            lifecycle_status: clm.lifecycle_status,
          });
        }
      }
    } catch {
      // JSON parse errors are reported by validateClaims() below
    }
  }

  const caseFiles = fs.existsSync(casesDir)
    ? fs.readdirSync(casesDir).filter((f) => f.endsWith('.md')).sort()
    : [];
  if (caseFiles.length === 0) {
    errors.push('No Case File Markdown files found in src/content/cases/');
  }

  const openQuestionsPath = path.join(publicDir, 'data', 'open-questions.json');
  let openTargetsById = null;
  if (fs.existsSync(openQuestionsPath)) {
    try {
      const oqData = JSON.parse(fs.readFileSync(openQuestionsPath, 'utf-8'));
      if (Array.isArray(oqData.targets)) {
        openTargetsById = new Map(oqData.targets.map((t) => [String(t.target_id || t.id || ''), t]));
      }
    } catch (err) {
      errors.push(`open-questions.json: Invalid JSON (${err.message})`);
    }
  }

  const caseLedgerBySlug = new Map();
  const seenCaseTargetIds = new Map();
  for (const cf of caseFiles) {
    const cp = path.join(casesDir, cf);
    const caseSlug = path.basename(cf, '.md');
    const raw = fs.readFileSync(cp, 'utf-8');
    if (!raw.startsWith('---')) {
      errors.push(`${cf}: Missing YAML frontmatter block`);
      continue;
    }
    const endIdx = raw.indexOf('\n---', 3);
    if (endIdx === -1) {
      errors.push(`${cf}: Unclosed YAML frontmatter block`);
      continue;
    }
    const fmText = raw.slice(4, endIdx);
    const ledgerSlug = extractFrontmatterField(fmText, 'ledgerSlug');
    if (!ledgerMap.has(ledgerSlug)) {
      errors.push(`${cf}: ledgerSlug '${ledgerSlug}' has no matching public/ledgers/${ledgerSlug}.json`);
      continue;
    }
    caseLedgerBySlug.set(caseSlug, ledgerSlug);

    errors.push(...validateAstroFrontmatterText(fmText, cf));

    const targetId = extractFrontmatterField(fmText, 'targetId');
    const publicationStatus = extractFrontmatterField(fmText, 'publicationStatus');
    if (!targetId) {
      errors.push(`${cf}: Missing YAML frontmatter field 'targetId'`);
    } else {
      const prevCase = seenCaseTargetIds.get(targetId);
      if (prevCase && prevCase !== caseSlug) {
        errors.push(`${cf}: Duplicate targetId '${targetId}' already claimed by ${prevCase}.md`);
      } else {
        seenCaseTargetIds.set(targetId, caseSlug);
      }
      if (openTargetsById && publicationStatus !== 'under_review') {
        const tgt = openTargetsById.get(targetId);
        if (tgt && (tgt.status !== 'published_case' || tgt.case_slug !== caseSlug)) {
          errors.push(
            `${cf}: open-questions.json targetId '${targetId}' must have status='published_case' and case_slug='${caseSlug}' (got status='${tgt.status}', case_slug='${tgt.case_slug}')`
          );
        }
      }
    }

    const authorCite = extractFrontmatterField(fmText, 'authorCitation');
    if (!authorCite.includes(',')) {
      errors.push(`${cf}: authorCitation '${authorCite}' must use 'Last, First' format`);
    }

    if (RAW_SCORE_RE.test(raw)) {
      errors.push(`${cf}: Contains raw 4-decimal harness score; remove uncalibrated string scores from public prose`);
    }
    if (DECIMAL_YEAR_RE.test(raw)) {
      const m = raw.match(DECIMAL_YEAR_RE);
      errors.push(`${cf}: Uses decimal years ('${m[0]}'); express antedatings in years, months, and days`);
    }

    const validIds = ledgerMap.get(ledgerSlug);
    const mentioned = new Set(raw.match(CERT_ID_RE) || []);
    for (const refId of [...mentioned].sort()) {
      if (!validIds.has(refId)) {
        errors.push(`${cf}: References citation '${refId}' which is absent from ${ledgerSlug}.json`);
      }
    }

    if (claimFiles.length > 0) {
      const mentionedClaims = new Set(raw.match(CLAIM_ID_RE) || []);
      for (const clmId of [...mentionedClaims].sort()) {
        const clmMeta = globalClaimStatusById.get(clmId);
        if (!clmMeta) {
          errors.push(`${cf}: References claim '${clmId}' which is absent from public/claims/*.json`);
        } else if (clmMeta.lifecycle_status !== 'active') {
          errors.push(
            `${cf}: References non-active claim '${clmId}' (lifecycle_status='${clmMeta.lifecycle_status}' in ${clmMeta.file})`
          );
        }
      }
    }
  }

  // 5b. Validate companion plain-English Articles (src/content/articles/*.md)
  const articleFiles = fs.existsSync(articlesDir)
    ? fs.readdirSync(articlesDir).filter((f) => f.endsWith('.md')).sort()
    : [];
  for (const af of articleFiles) {
    const ap = path.join(articlesDir, af);
    const artSlug = path.basename(af, '.md');
    const label = `articles/${af}`;
    const raw = fs.readFileSync(ap, 'utf-8');
    if (!raw.startsWith('---')) {
      errors.push(`${label}: Missing YAML frontmatter block`);
      continue;
    }
    const endIdx = raw.indexOf('\n---', 3);
    if (endIdx === -1) {
      errors.push(`${label}: Unclosed YAML frontmatter block`);
      continue;
    }
    const fmText = raw.slice(4, endIdx);
    const bodyText = raw.slice(endIdx + 4);
    const caseSlug = extractFrontmatterField(fmText, 'caseSlug');
    if (caseSlug !== artSlug) {
      errors.push(`${label}: caseSlug '${caseSlug}' must match filename slug '${artSlug}'`);
      continue;
    }
    const ledgerSlug = caseLedgerBySlug.get(caseSlug);
    if (!ledgerSlug || !ledgerRecordsBySlug.has(ledgerSlug)) {
      errors.push(`${label}: caseSlug '${caseSlug}' has no matching Case File in src/content/cases/${caseSlug}.md`);
      continue;
    }
    const recordMap = ledgerRecordsBySlug.get(ledgerSlug);

    const authorCite = extractFrontmatterField(fmText, 'authorCitation');
    if (!authorCite.includes(',')) {
      errors.push(`${label}: authorCitation '${authorCite}' must use 'Last, First' format`);
    }
    if (RAW_SCORE_RE.test(raw)) {
      errors.push(`${label}: Contains raw 4-decimal harness score; remove uncalibrated string scores from public prose`);
    }
    if (DECIMAL_YEAR_RE.test(raw)) {
      const m = raw.match(DECIMAL_YEAR_RE);
      errors.push(`${label}: Uses decimal years ('${m[0]}'); express antedatings in years, months, and days`);
    }

    // Prose cleanliness gate: article body must not leak raw CERT-* or CLM-* identifiers into visible sentences
    const bodyCertLeaks = bodyText.match(CERT_ID_RE) || [];
    if (bodyCertLeaks.length > 0) {
      errors.push(
        `${label}: Article prose body contains raw citation ID '${bodyCertLeaks[0]}'; use quiet lowercase /citations/cert-.../ inline links instead`
      );
    }
    const bodyClaimLeaks = bodyText.match(CLAIM_ID_RE) || [];
    if (bodyClaimLeaks.length > 0) {
      errors.push(
        `${label}: Article prose body contains raw claim ID '${bodyClaimLeaks[0]}'; keep CLM-* references in frontmatter claimRefs`
      );
    }

    const heroCertId = extractFrontmatterField(fmText, 'heroCertId');
    if (!heroCertId) {
      errors.push(`${label}: Missing frontmatter field 'heroCertId'`);
    } else {
      const hc = recordMap.get(heroCertId);
      if (!hc) {
        errors.push(`${label}: heroCertId '${heroCertId}' does not exist in ${ledgerSlug}.json`);
      } else {
        if (!VERIFIED_LEVELS.has(hc.verification_level)) {
          errors.push(`${label}: heroCertId '${heroCertId}' must be verified (got '${hc.verification_level}')`);
        }
        if (!hc.scan?.hosted_path) {
          errors.push(`${label}: heroCertId '${heroCertId}' must have a hosted pre-1931 R2 scan`);
        }
      }
    }

    const featuredCertIds = extractFrontmatterList(fmText, 'featuredCertIds');
    for (const fcid of featuredCertIds) {
      const fc = recordMap.get(fcid);
      if (!fc) {
        errors.push(`${label}: featuredCertIds entry '${fcid}' does not exist in ${ledgerSlug}.json`);
      } else {
        if (!VERIFIED_LEVELS.has(fc.verification_level)) {
          errors.push(`${label}: featuredCertIds entry '${fcid}' must be verified (got '${fc.verification_level}')`);
        }
        if (!fc.scan?.hosted_path) {
          errors.push(`${label}: featuredCertIds entry '${fcid}' must have a hosted pre-1931 R2 scan`);
        }
      }
    }

    const fmCertIds = new Set(fmText.match(CERT_ID_RE) || []);
    for (const cid of [...fmCertIds].sort()) {
      const rec = recordMap.get(cid);
      if (!rec) {
        errors.push(`${label}: Frontmatter references citation '${cid}' absent from ${ledgerSlug}.json`);
      } else if (!VERIFIED_LEVELS.has(rec.verification_level)) {
        errors.push(`${label}: Frontmatter citation '${cid}' must be verified (got '${rec.verification_level}')`);
      }
    }

    const inlineUrlMatches = [...bodyText.matchAll(INLINE_CERT_URL_RE)];
    if (inlineUrlMatches.length < 3) {
      errors.push(`${label}: Article body must include at least 3 inline /citations/cert-.../ source links`);
    }
    for (const m of inlineUrlMatches) {
      const cid = m[1].toUpperCase();
      const rec = recordMap.get(cid);
      if (!rec) {
        errors.push(`${label}: Inline link '${m[0]}' does not resolve to a citation in ${ledgerSlug}.json`);
      } else if (!VERIFIED_LEVELS.has(rec.verification_level)) {
        errors.push(`${label}: Inline-linked citation '${cid}' must be verified (got '${rec.verification_level}')`);
      }
    }

    const claimRefs = extractFrontmatterList(fmText, 'claimRefs');
    if (claimRefs.length === 0) {
      errors.push(`${label}: Frontmatter 'claimRefs' must list at least 1 active CLM-* proposition`);
    }
    for (const clmId of claimRefs) {
      const clmMeta = globalClaimStatusById.get(clmId);
      if (!clmMeta) {
        errors.push(`${label}: claimRefs entry '${clmId}' is absent from public/claims/*.json`);
      } else if (clmMeta.case_slug !== caseSlug) {
        errors.push(`${label}: claimRefs entry '${clmId}' belongs to '${clmMeta.case_slug}', not '${caseSlug}'`);
      } else if (clmMeta.lifecycle_status !== 'active') {
        errors.push(`${label}: claimRefs entry '${clmId}' is not active (lifecycle_status='${clmMeta.lifecycle_status}')`);
      }
    }
  }

  const allowEmptyClaims = caseFiles.length < 18 && claimFiles.length === 0;
  const claimRes = validateClaims({
    rootDir,
    allowEmpty: allowEmptyClaims,
    requireAllCases: caseFiles.length >= 18,
  });
  if (!claimRes.ok) {
    for (const ce of claimRes.errors) {
      errors.push(`[claims] ${ce}`);
    }
  }

  const slipRes = validateSlips({
    rootDir,
    publicDir,
    r2Manifest,
    existingCaseSlugs: new Set(caseFiles.map((cf) => path.basename(cf, '.md'))),
    existingCertIds: new Set(globalCertFileMap.keys()),
    existingCaseTargetIds: seenCaseTargetIds,
  });
  if (!slipRes.ok) {
    for (const se of slipRes.errors) {
      errors.push(`[slips] ${se}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      cases: caseFiles.length,
      articles: articleFiles.length,
      ledgers: ledgerFiles.length,
      citations: totalCitations,
      hostedScans: totalHostedScans,
      claimLedgers: claimRes.stats?.claimLedgers ?? 0,
      claims: claimRes.stats?.totalClaims ?? 0,
      slipPacks: slipRes.stats?.packs ?? 0,
      publishedSlips: slipRes.stats?.publishedSlips ?? 0,
      stagedSlips: slipRes.stats?.stagedCandidates ?? 0,
      slipCitations: slipRes.stats?.slipCitations ?? 0,
      slipHostedScans: slipRes.stats?.slipHostedScans ?? 0,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = validateSite(ROOT);
  if (!res.ok) {
    console.error(`VALIDATION FAILED with ${res.errors.length} error(s):`);
    for (const e of res.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(
    `STRUCTURAL_AND_SCHEMA_CHECKS_PASSED (${res.stats.cases} case files [${res.stats.articles} articles], ${res.stats.citations} ledger citations, ${res.stats.claims} claims across ${res.stats.claimLedgers} claim ledgers, ${res.stats.hostedScans} case scans + ${res.stats.publishedSlips} published slips [${res.stats.slipCitations} slip citations, ${res.stats.slipHostedScans} slip scans] verified; diplomatic transcription accuracy still requires human philological inspection).`
  );
}
