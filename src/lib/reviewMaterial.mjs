// Canonical material shared by offline validators and the publication Worker.
const WHITESPACE_COLLAPSE_RE = /[\t\n\v\f\r \u00a0\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;

export function normalizeText(value) {
  return String(value ?? '').normalize('NFC').replace(WHITESPACE_COLLAPSE_RE, ' ').trim();
}

export function compareCodePoints(a, b) {
  if (a === b) return 0;
  const pa = Array.from(a);
  const pb = Array.from(b);
  const len = Math.min(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const ca = pa[i].codePointAt(0);
    const cb = pb[i].codePointAt(0);
    if (ca !== cb) return ca - cb;
  }
  return pa.length - pb.length;
}

export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Non-finite number in canonicalJson: ${value}`);
    return String(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort(compareCodePoints);
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  throw new Error(`Unsupported value type in canonicalJson: ${typeof value}`);
}

export function citationMaterial(citation, fileSha256) {
  const hostedPath = citation?.scan?.hosted_path
    ? normalizeText(String(citation.scan.hosted_path))
    : null;
  const rightsStatus = citation?.scan?.rights_status
    ? normalizeText(String(citation.scan.rights_status))
    : null;


  const payload = {
    schema: 'dragnet-citation-material-v1',
    id: normalizeText(String(citation.id ?? '')),
    case_slug: normalizeText(String(citation.case_slug ?? '')),
    attested_form: normalizeText(String(citation.attested_form ?? '')),
    record_type: normalizeText(String(citation.record_type ?? '')),
    publication_year: citation.publication_year ?? null,
    date_display: normalizeText(String(citation.date_display ?? '')),
    sort_date: normalizeText(String(citation.sort_date ?? '')),
    source_publication: normalizeText(String(citation.source_publication ?? '')),
    source_url: normalizeText(String(citation.source_url ?? '')),
    page_and_column: normalizeText(String(citation.page_and_column ?? '')),
    verbatim_quote: normalizeText(String(citation.verbatim_quote ?? '')),
    masthead_date_verified: citation.masthead_date_verified === true,
    // Existing frozen ledgers predate this attestation. A new one is material.
    ...(citation.source_check === undefined ? {} : {source_check: citation.source_check}),
    catalog_year: citation.catalog_year == null ? null : normalizeText(String(citation.catalog_year)),
    masthead_year:
      citation.masthead_year == null ? null : normalizeText(String(citation.masthead_year)),
    scan: {
      hosted_path: hostedPath,
      rights_status: rightsStatus,
      file_sha256: fileSha256,
    },
  };

  return payload;
}

export function claimMaterial(claim) {
  const normalizedEvidence = Array.isArray(claim.evidence)
    ? claim.evidence
        .filter((e) => e && typeof e === 'object')
        .map((e) => ({
          ref: normalizeText(String(e.ref ?? '')),
          relationship: normalizeText(String(e.relationship ?? '')),
          directness: normalizeText(String(e.directness ?? '')),
          reason: normalizeText(String(e.reason ?? '')),
          witness_note: e.witness_note == null ? null : normalizeText(String(e.witness_note)),
        }))
        .sort(
          (a, b) => compareCodePoints(a.ref, b.ref) || compareCodePoints(a.relationship, b.relationship)
        )
    : [];

  const ab =
    claim.antedating_baseline && typeof claim.antedating_baseline === 'object'
      ? claim.antedating_baseline
      : null;
  const normalizedAntedating = ab
    ? {
        authority: normalizeText(String(ab.authority ?? '')),
        entry_and_sense: normalizeText(String(ab.entry_and_sense ?? '')),
        edition_or_revision: normalizeText(String(ab.edition_or_revision ?? '')),
        baseline_date: normalizeText(String(ab.baseline_date ?? '')),
        baseline_date_precision: normalizeText(String(ab.baseline_date_precision ?? '')),
        source_url_or_ref: normalizeText(String(ab.source_url_or_ref ?? '')),
        checked_date: normalizeText(String(ab.checked_date ?? '')),
        comparison_kind: normalizeText(String(ab.comparison_kind ?? '')),
        advancing_citation_ref: normalizeText(String(ab.advancing_citation_ref ?? '')),
        attested_date: normalizeText(String(ab.attested_date ?? '')),
        attested_date_precision: normalizeText(String(ab.attested_date_precision ?? '')),
        computed_advance_display: normalizeText(String(ab.computed_advance_display ?? '')),
        inspection_mode: normalizeText(String(ab.inspection_mode ?? '')),
      }
    : null;

  const neb =
    claim.negative_evidence_bounds && typeof claim.negative_evidence_bounds === 'object'
      ? claim.negative_evidence_bounds
      : null;
  const normalizedNegativeBounds = neb
    ? {
        corpus_identity: normalizeText(String(neb.corpus_identity ?? '')),
        search_date: normalizeText(String(neb.search_date ?? '')),
        search_period: normalizeText(String(neb.search_period ?? '')),
        query_terms: Array.isArray(neb.query_terms)
          ? neb.query_terms.map((q) => normalizeText(String(q))).sort(compareCodePoints)
          : [],
        search_method: normalizeText(String(neb.search_method ?? '')),
        corpus_coverage:
          neb.corpus_coverage == null ? null : normalizeText(String(neb.corpus_coverage)),
        known_limitations: Array.isArray(neb.known_limitations)
          ? neb.known_limitations.map((k) => normalizeText(String(k))).sort(compareCodePoints)
          : [],
        qualifying_results_count:
          typeof neb.qualifying_results_count === 'number' ? neb.qualifying_results_count : null,
      }
    : null;

  const eb =
    claim.evidence_boundary && typeof claim.evidence_boundary === 'object'
      ? claim.evidence_boundary
      : {};

  const payload = {
    schema: 'dragnet-claim-intrinsic-v1',
    id: normalizeText(String(claim.id ?? '')),
    case_slug: normalizeText(String(claim.case_slug ?? '')),
    headword: normalizeText(String(claim.headword ?? '')),
    target_lexeme: claim.target_lexeme == null ? null : normalizeText(String(claim.target_lexeme)),
    type: normalizeText(String(claim.type ?? '')),
    assessment: normalizeText(String(claim.assessment ?? '')),
    statement: normalizeText(String(claim.statement ?? '')),
    rationale: normalizeText(String(claim.rationale ?? '')),
    lifecycle_status: normalizeText(String(claim.lifecycle_status ?? '')),
    supersedes: Array.isArray(claim.supersedes)
      ? claim.supersedes.map((s) => normalizeText(String(s))).sort(compareCodePoints)
      : [],
    superseded_by: claim.superseded_by == null ? null : normalizeText(String(claim.superseded_by)),
    evidence_boundary: {
      establishes: normalizeText(String(eb.establishes ?? '')),
      does_not_establish: normalizeText(String(eb.does_not_establish ?? '')),
      remaining_uncertainty: normalizeText(String(eb.remaining_uncertainty ?? '')),
    },
    limitations: Array.isArray(claim.limitations)
      ? claim.limitations.map((s) => normalizeText(String(s))).sort(compareCodePoints)
      : [],
    resolution_criteria: Array.isArray(claim.resolution_criteria)
      ? claim.resolution_criteria.map((s) => normalizeText(String(s))).sort(compareCodePoints)
      : [],
    evidence: normalizedEvidence,
    antedating_baseline: normalizedAntedating,
    negative_evidence_bounds: normalizedNegativeBounds,
  };

  return payload;
}

export function contentMaterial(intrinsicFp, evidenceFps) {
  return {
    schema: 'dragnet-claim-content-v1',
    intrinsic_fingerprint: intrinsicFp,
    evidence_fingerprints: evidenceFps,
  };
}
