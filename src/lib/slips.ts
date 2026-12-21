import fs from 'node:fs';
import path from 'node:path';
import type { CitationRecord } from './ledgers';
import type { ClaimRecord } from './claims';

export type SlipStatus = 'published_slip' | 'staged_candidate' | 'withdrawn';
export type SlipPos = 'noun' | 'verb' | 'adj' | 'adv' | 'int' | 'phrase' | 'prefix' | 'suffix';

export interface SlipBaselineEntry {
  authority: string;
  entry: string;
  edition_or_revision?: string | null;
  baseline_date: string;
  url: string;
  checked_date: string;
  note?: string | null;
}

export interface SlipStaircaseTelemetry {
  corpus_partition: string;
  pre1931_rungs?: number | null;
  second_witness_date?: string | null;
  breakout_year?: number | null;
  continuity_note?: string | null;
}

export interface SlipEntry {
  slip_number: number;
  slip_id: string;
  slug: string;
  target_id: string;
  headword: string;
  pos: SlipPos;
  sense_gloss: string;
  status: SlipStatus;
  promoted_to_case_slug?: string | null;
  discovery_cohort: string;
  updated_at: string;
  staircase_telemetry?: SlipStaircaseTelemetry | null;
  prior_art_baselines: Record<string, SlipBaselineEntry>;
  citations: CitationRecord[];
  claims: ClaimRecord[];
}

export interface SlipPack {
  schema_version: '1.0';
  pack_id: string;
  block_start: number;
  block_end: number;
  updated_at: string;
  summary_note?: string | null;
  entries: SlipEntry[];
}

export interface SlipComparison {
  group: 'oed' | 'mw' | 'both' | 'other';
  authority: string;
  baseline_date: string;
  attested_date: string;
  years: number;
  advance_display: string;
  claim_id: string;
  citation_id: string;
}

export interface SlipCatalogRow {
  n: number;
  slug: string;
  hw: string;
  pos: SlipPos;
  form: string;
  gloss: string;
  date: string;
  date_disp: string;
  year: number | null;
  pub: string;
  page: string;
  quote: string;
  src_url: string;
  oed_base: string | null;
  oed_adv: string | null;
  oed_yrs: number | null;
  mw_base: string | null;
  mw_adv: string | null;
  mw_yrs: number | null;
  best_yrs: number;
  best_auth: string;
  comparisons: SlipComparison[];
  rungs: number | null;
  cohort: string;
  ver: string;
  rev: string;
  cert: string;
  clm: string;
  scan: string | null;
  pack: string;
}

export interface SlipCatalogCounts {
  packs: number;
  published_slips: number;
  staged_candidates: number;
  withdrawn_slips: number;
  citations: number;
  claims: number;
  hosted_scans: number;
  oed_antedatings: number;
  mw_antedatings: number;
  max_years_saved: number;
  cumulative_max_years_saved: number;
}

export interface SlipCatalog {
  schema_version: '1.0';
  generated_at: string;
  counts: SlipCatalogCounts;
  slips: SlipCatalogRow[];
}

const CATALOG_PATH = path.resolve(process.cwd(), 'public/slips/catalog.min.json');

const EMPTY_CATALOG: SlipCatalog = {
  schema_version: '1.0',
  generated_at: '2026-12-11',
  counts: {
    packs: 0,
    published_slips: 0,
    staged_candidates: 0,
    withdrawn_slips: 0,
    citations: 0,
    claims: 0,
    hosted_scans: 0,
    oed_antedatings: 0,
    mw_antedatings: 0,
    max_years_saved: 0,
    cumulative_max_years_saved: 0,
  },
  slips: [],
};

let _catalogCache: SlipCatalog | null = null;

export function getSlipCatalog(): SlipCatalog {
  if (_catalogCache) return _catalogCache;
  if (!fs.existsSync(CATALOG_PATH)) return EMPTY_CATALOG;
  _catalogCache = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf-8')) as SlipCatalog;
  return _catalogCache;
}

export function getAllPublishedSlipRows(): SlipCatalogRow[] {
  return getSlipCatalog().slips;
}

export function getPublishedSlipEntries(): SlipEntry[] {
  const files = new Set(getAllPublishedSlipRows().map(row => row.pack));
  return [...files].flatMap(file => {
    const packPath = path.join(path.dirname(CATALOG_PATH), 'packs', file + '.json');
    const pack: SlipPack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
    return pack.entries.filter(entry => entry.status === 'published_slip');
  });
}

export const POS_LABELS: Record<SlipPos, string> = {
  noun: 'noun',
  verb: 'verb',
  adj: 'adj.',
  adv: 'adv.',
  int: 'int.',
  phrase: 'phrase',
  prefix: 'prefix',
  suffix: 'suffix',
};
