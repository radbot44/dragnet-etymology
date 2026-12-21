import { publishedRecords } from './publishedRecords.ts';
import { recordClippings } from './recordClippings.ts';
import { claimPresentation, witnesses } from './claimEvidence.ts';
import { publishedCopy } from './claimEditorial.mjs';
import { publishedCopy as citationCopy } from './citationEditorial.mjs';
import { previewPackKey } from './referencePreview.ts';
import type { IndexKind, SearchRow, Result, Link } from './researchSearch.ts';

// Curate the opening spread by permanent ID. Never copy a quotation, headline,
// verdict or date into this list. Unpublished selections simply drop out.
const picks = {
  citations: [
    'CERT-1100-207',
    'CERT-7400-217',
    'CERT-20440-001',
    'CERT-3300-107',
    'CERT-4100-116',
    'CERT-1700-127',
    'CERT-7400-418',
    'CERT-900-204',
    'CERT-900-102',
    'CERT-1600-107',
  ],
  claims: [
    'CLM-1100-006',
    'CLM-1100-012',
    'CLM-20440-001',
    'CLM-12400-005',
    'CLM-4100-002',
    'CLM-3300-002',
    'CLM-7400-004',
    'CLM-7400-010',
  ],
};

function buildCatalog() {
  const { citationById, activeClaims, slipIds } = publishedRecords();
  const clippings = recordClippings(citationById);
  const excerpts = new Map([...clippings].map(([id, c]) => [id, c.excerpt]));
  const copy = publishedCopy(process.cwd());
  const glosses = citationCopy(process.cwd(), citationById);
  const rows: Record<IndexKind, SearchRow[]> = { claims: [], citations: [] };
  const packs = new Map<string, Record<string, Result>>();
  const backlinks = new Map<string, Link[]>();

  function add(kind: IndexKind, row: SearchRow, detail: Result, terms: unknown[]) {
    const key = previewPackKey(row.id.toLowerCase());
    if (!packs.has(key)) packs.set(key, {});
    packs.get(key)![row.id] = detail;
    // Keep the searchable prose once. Browsing metadata excludes scans, raw
    // ledgers, evidence notes and review histories.
    row.text = [...new Set(terms.filter(Boolean))].join(' ');
    rows[kind].push(row);
  }

  for (const c of activeClaims) {
    const edit = copy.get(c.id);
    const { selected, sources } = witnesses(c, citationById, edit, excerpts);
    const { title, intro, open } = claimPresentation(c, selected[0]?.source, edit);
    const image = [...selected, ...sources].find((w) => w.source.scan.hosted_path)?.source;
    const baseline = c.antedating_baseline;
    const earlier =
      c.type === 'antedating' &&
      c.assessment === 'supported' &&
      baseline &&
      baseline.comparison_kind !== 'earliest_in_search_scope' &&
      baseline.computed_advance_display;
    const links: Link[] = [];
    for (const { source, edge } of sources) {
      if (links.some((l) => l.id === source.id)) continue;
      const role = edge.relationship;
      links.push({ id: source.id, role, label: source.date_display + ' · ' + source.source_publication });
      if (!backlinks.has(source.id)) backlinks.set(source.id, []);
      backlinks.get(source.id)!.push({ id: c.id, role, label: title });
    }
    const slip = slipIds.has(c.id);
    const refs = [...new Set(c.evidence.map((e) => e.ref))];
    add(
      'claims',
      {
        id: c.id,
        word: c.headword,
        parent: c.case_slug,
        type: c.type,
        status: c.assessment,
        review: c.review_status,
        slip,
        refs,
        count: links.length,
        earlier: !!earlier,
        principal: c.is_principal,
        external: !!c.external_recognition.length,
      },
      {
        kind: 'claims',
        id: c.id,
        word: c.headword,
        type: c.type,
        status: c.assessment,
        slip,
        review: c.review_status,
        stale: c.has_stale_reviews,
        title,
        intro,
        open,
        links,
        scan: image?.scan.hosted_path,
        statement: c.statement,
        limit: c.evidence_boundary.does_not_establish,
        reasoning: edit?.reasoning,
        disputed: edit?.disputed_reading,
        advance: earlier || undefined,
        principal: c.is_principal,
        external: !!c.external_recognition.length,
      },
      [
        title,
        intro,
        edit?.reasoning,
        edit?.disputed_reading,
        open,
        c.short_label,
        c.target_lexeme,
        c.statement,
        c.rationale,
        c.evidence_boundary.establishes,
        c.evidence_boundary.does_not_establish,
        ...c.resolution_criteria,
      ],
    );
  }
  for (const c of citationById.values()) {
    const links = backlinks.get(c.id) || [];
    const slip = slipIds.has(c.id);
    const edit = glosses.get(c.id);
    const gloss = edit?.short_gloss ?? c.short_gloss;
    const note = edit?.show_note ? (edit.linguistic_note ?? c.linguistic_note) : undefined;
    const scan = c.scan.hosted_path;
    add(
      'citations',
      {
        id: c.id,
        word: c.headword,
        parent: c.case_slug,
        type: c.record_type,
        status: c.verification_level,
        slip,
        refs: links.map((l) => l.id),
        count: links.length,
        scan: !!scan,
        year: c.publication_year,
        date: c.sort_date || String(c.publication_year || ''),
      },
      {
        kind: 'citations',
        id: c.id,
        word: c.headword,
        type: c.record_type,
        status: c.verification_level,
        slip,
        scan,
        links,
        date: c.date_display,
        form: c.attested_form,
        publication: c.source_publication,
        credit: clippings.get(c.id)?.credit?.replace(/, \d{4}$/, ''),
        page: c.page_and_column,
        quote: c.verbatim_quote,
        gloss,
        note,
        archive: c.source_url,
      },
      [
        c.attested_form,
        c.date_display,
        c.publication_year,
        c.source_publication,
        c.page_and_column,
        c.short_gloss,
        gloss,
        note,
        c.verbatim_quote,
      ],
    );
  }

  for (const kind of ['citations', 'claims'] as const) {
    const rank = (id: string) => picks[kind].indexOf(id) + 1 || Infinity;
    rows[kind].sort(
      (a, b) => rank(a.id) - rank(b.id) || a.word.localeCompare(b.word, 'en') || a.id.localeCompare(b.id),
    );
  }
  return { rows, packs };
}

let catalog: ReturnType<typeof buildCatalog>;
export function researchCatalog() {
  return (catalog ??= buildCatalog());
}
