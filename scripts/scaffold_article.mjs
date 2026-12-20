#!/usr/bin/env node
/**
 * scaffold_article.mjs (DRAgNEt Pass 4 Editorial Desk Helper)
 * -----------------------------------------------------------
 * Generates a closed-world editorial brief (and optional frontmatter stub) from an existing
 * verified DRAgNEt Case File (`src/content/cases/<slug>.md`), its claim ledger
 * (`public/claims/<slug>.json`), and its citation ledger (`public/ledgers/<slug>.json`)
 * so Pass 4 article rewrites stay 100% locked to verified quotes, dates, and R2 proof plates.
 *
 * Usage:
 *   node scripts/scaffold_article.mjs <case-slug> [--out <brief.json>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function main() {
  const args = process.argv.slice(2);
  const slug = args.find((a) => !a.startsWith('--'));
  if (!slug) {
    console.error('Usage: node scripts/scaffold_article.mjs <case-slug> [--out <brief.json>]');
    process.exit(2);
  }
  const outIdx = args.indexOf('--out');
  const outPath = outIdx !== -1 ? args[outIdx + 1] : null;

  const casePath = path.join(ROOT, 'src', 'content', 'cases', `${slug}.md`);
  const ledgerPath = path.join(ROOT, 'public', 'ledgers', `${slug}.json`);
  const claimsPath = path.join(ROOT, 'public', 'claims', `${slug}.json`);

  if (!fs.existsSync(casePath)) throw new Error(`Missing case file: ${casePath}`);
  if (!fs.existsSync(ledgerPath)) throw new Error(`Missing citation ledger: ${ledgerPath}`);
  if (!fs.existsSync(claimsPath)) throw new Error(`Missing claim ledger: ${claimsPath}`);

  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf-8'));
  const claimsData = JSON.parse(fs.readFileSync(claimsPath, 'utf-8'));
  const activeClaims = (claimsData.claims || []).filter((c) => c.lifecycle_status === 'active');

  const verifiedCitations = (ledger.citations || []).filter((c) =>
    ['agent_verified', 'human_verified', 'externally_recognized'].includes(c.verification_level)
  );
  const platedAttestations = verifiedCitations.filter(
    (c) => c.record_type === 'attestation' && c.scan && c.scan.hosted_path
  );
  const rejectedLeads = verifiedCitations.filter((c) => c.record_type === 'rejected_lead');

  const brief = {
    case_slug: slug,
    headword: ledger.headword,
    case_number: ledger.case_number,
    target_id: ledger.target_id,
    editorial_rules: [
      'Write smooth, plain-English magazine prose without raw CERT-* or CLM-* identifiers in visible sentences.',
      'Link every primary source inline using lowercase /citations/cert-xxxx-nnn/ Markdown links.',
      'Quote verbatim substrings strictly from verified_citations[].verbatim_quote; invent zero scene details beyond physical ink.',
      'Express chronological advances in natural years, months, and days (never decimal years).',
      'Select heroCertId and featuredCertIds exclusively from plated_candidates (non-null hosted_path).',
    ],
    active_claim_ids: activeClaims.map((c) => c.id),
    active_claims: activeClaims.map((c) => ({
      id: c.id,
      type: c.type,
      assessment: c.assessment,
      short_label: c.short_label,
      establishes: c.evidence_boundary?.establishes,
      does_not_establish: c.evidence_boundary?.does_not_establish,
      antedating_baseline: c.antedating_baseline,
    })),
    plated_candidates: platedAttestations.map((c) => ({
      id: c.id,
      inline_url: `/citations/${c.slug}/`,
      date_display: c.date_display,
      attested_form: c.attested_form,
      source_publication: c.source_publication,
      page_and_column: c.page_and_column,
      short_gloss: c.short_gloss,
      verbatim_quote: c.verbatim_quote,
      hosted_path: c.scan.hosted_path,
    })),
    rejected_myths_and_ghosts: rejectedLeads.map((c) => ({
      id: c.id,
      inline_url: `/citations/${c.slug}/`,
      date_display: c.date_display,
      attested_form: c.attested_form,
      short_gloss: c.short_gloss,
      verbatim_quote: c.verbatim_quote,
      hosted_path: c.scan?.hosted_path ?? null,
    })),
    all_verified_citations_index: verifiedCitations.map((c) => ({
      id: c.id,
      inline_url: `/citations/${c.slug}/`,
      record_type: c.record_type,
      date_display: c.date_display,
      attested_form: c.attested_form,
      short_gloss: c.short_gloss,
      has_scan: Boolean(c.scan?.hosted_path),
    })),
  };

  const json = JSON.stringify(brief, null, 2) + '\n';
  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, json, 'utf-8');
    console.log(`Wrote closed-world Pass 4 editorial brief for '${slug}' to ${outPath}`);
  } else {
    process.stdout.write(json);
  }
}

main();
