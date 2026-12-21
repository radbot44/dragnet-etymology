import type { SlipCatalogRow, SlipEntry, SlipComparison } from './slips';
import type { CitationRecord } from './ledgers';
import type { ClaimRecord } from './claims';

export type SlipSource = Pick<SlipCatalogRow, 'slug' | 'pack' | 'cert' | 'comparisons'>;

export interface Witness {
  citation: CitationRecord;
  comparisons: SlipComparison[];
  claims: ClaimRecord[];
  needsReview: boolean;
}

// Some glosses are research summaries, including proposed advances that the
// structured claims do not substantiate. Keep those in the research record.
export function meaning(gloss: string) {
  return /^(?:primary.ink|early primary|attested use of)|\b(?:antedat|predat)\w*/i.test(gloss) ? '' : gloss;
}

export function witnesses(entry: SlipEntry, source: SlipSource): Witness[] {
  const active = entry.claims.filter(c => c.lifecycle_status === 'active');
  return entry.citations.map(citation => {
    const claims = active.filter(c => c.antedating_baseline
      ? c.antedating_baseline.advancing_citation_ref === citation.id
      : c.evidence.some(edge => edge.ref === citation.id));
    const comparisons = source.comparisons.filter(item => item.citation_id === citation.id &&
      claims.some(c => c.id === item.claim_id));
    const needsReview = citation.record_type === 'attestation' && !comparisons.length &&
      [entry.sense_gloss, citation.linguistic_note, ...claims.map(c => c.statement)]
        .some(text => /\b(?:antedat|predat)\w*|\d+ (?:calendar )?years? (?:earlier|before)/i.test(text));
    return { citation, comparisons, claims, needsReview };
  }).sort((a, b) => Number(a.citation.record_type !== 'attestation') - Number(b.citation.record_type !== 'attestation')
    || a.citation.sort_date.localeCompare(b.citation.sort_date));
}

export function formats(entry: SlipEntry, witness: Witness, url: string) {
  const { citation: c, claims, comparisons } = witness;
  const notes = comparisons.map(item => {
    const ab = claims.find(claim => claim.id === item.claim_id)!.antedating_baseline!;
    return `${item.authority} (${ab.entry_and_sense}, baseline ${item.baseline_date}): ${item.advance_display} [${item.claim_id}]`;
  }).join('; ') || 'No earlier date established for this quotation';
  const quotation = c.verbatim_quote;
  const submission = c.record_type === 'attestation' ? [
    `Box 1 (Word or phrase): ${entry.headword}, ${entry.pos} (attested form: "${c.attested_form}")`,
    `Box 2 (Date of quotation): ${c.date_display} (${c.sort_date})`,
    `Box 3 (Full text of quotation): "${quotation}"`,
    `Box 4 (Bibliographical details): ${c.source_publication}, ${c.date_display}, ${c.page_and_column}. Archival scan: ${c.source_url}`,
    `Box 5 (Notes & baseline comparison): ${notes}. ${c.masthead_date_verified ? 'Printed date verified' : 'Catalog date'} in DRAgNEt (${entry.slip_id} / ${c.id}; permalink: ${url}).`,
  ].join('\n') : '';
  const bibtex = [
    `@misc{dragnet_${entry.slug.replace(/-/g, '_')}_${c.id.replace(/-/g, '_')},`,
    '  author = {Callahan, Joshua},',
    `  title = {{DRAgNEt ${entry.slip_id}: ${entry.headword} (${c.date_display})}},`,
    `  year = {${entry.updated_at.slice(0, 4)}},`,
    `  note = {${c.source_publication}, ${c.date_display}, ${c.page_and_column}. ${c.id}},`,
    `  url = {${url}}`,
    '}',
  ].join('\n');
  return { quotation, submission, bibtex };
}
