// Evidence decisions must be reproducible from the submitted record alone.
// A named actor is a provenance check, not proof of a different model session.
export function actorKey(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase()
    .replace(/\s*\(https:\/\/orcid\.org\/[^)]+\)$/, '').replace(/\s+/gu, ' ');
}

export function requiredScopes(claim) {
  switch (claim.type) {
    case 'antedating': return ['archival', 'transcription', 'baseline'];
    case 'attestation':
    case 'source_relationship': return ['archival', 'transcription'];
    case 'negative_evidence': return ['archival', 'structural'];
    default: return ['archival', 'linguistic_argument'];
  }
}

export const reviewerKinds = new Set(['agent', 'independent_agent', 'human']);
export const reviewScopes = new Set(['structural', 'transcription', 'archival', 'baseline', 'linguistic_argument']);
export const recommendations = new Set([
  'uphold', 'revise', 'downgrade', 'contradict', 'withdraw', 'needs_human_review',
]);

// Apply to newly appended decisions. Published reviews predate these fields,
// and a superseded revision may no longer have the same evidence graph.
export function scholarlyIssues(claim, review) {
  if (review.claim_revision !== claim.revision) return [];
  const issues = [];
  const approval = review.recommendation === 'uphold';
  const baseline = claim.antedating_baseline;
  const required = {
    comparison: approval && (claim.type === 'antedating' || !!baseline?.advancing_citation_ref),
    absence: approval && (claim.type === 'negative_evidence' || !!claim.negative_evidence_bounds),
    counterexample: review.recommendation === 'contradict' || (approval &&
      (claim.assessment === 'contradicted' || (claim.type === 'rebuttal' && claim.assessment === 'supported'))),
  };
  const checks = review.review_checks === undefined ? {} : review.review_checks;
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  const text = v => typeof v === 'string' && !!v.trim();
  const key = v => String(v).normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ');
  if (!object(checks)) return ['review_checks must be an object'];
  for (const name of Object.keys(checks))
    if (!Object.hasOwn(required, name)) issues.push('unknown review check ' + name);
  function section(name, fields) {
    const value = checks[name];
    if (value === undefined && !required[name]) return;
    if (!object(value) || fields.some(k => !text(value[k])) ||
        Object.keys(value).some(k => !fields.includes(k) && !(name === 'absence' && k === 'forms'))) {
      issues.push('review_checks.' + name + ' requires ' + fields.join(', '));
      return;
    }
    return value;
  }
  function inspected(ref, roles) {
    return /^CERT-\d{3,}-\d{3}[A-Za-z]?$/.test(ref) && Array.isArray(review.inspected_evidence_refs) &&
      review.inspected_evidence_refs.includes(ref) && Array.isArray(claim.evidence) &&
      claim.evidence.some(e => e?.ref === ref && e.directness === 'direct' && roles.includes(e.relationship));
  }
  const match = section('comparison', ['citation', 'witness_pos', 'baseline_pos', 'witness_sense', 'baseline_sense', 'basis']);
  if (match && approval) {
    if (baseline?.inspection_mode !== 'directly_inspected')
      issues.push('inspect the dictionary entry before approving an advance');
    if (match.citation !== baseline?.advancing_citation_ref || !inspected(match.citation, ['supports']))
      issues.push('comparison requires the inspected direct advancing witness');
    if (key(match.witness_pos) !== key(match.baseline_pos) || key(match.witness_sense) !== key(match.baseline_sense))
      issues.push('cannot uphold an advance across different grammatical categories or senses');
  }
  const absence = section('absence', ['typography', 'scope']);
  if (absence) {
    const forms = Array.isArray(absence.forms) && absence.forms.every(text)
      ? new Set(absence.forms.map(key)) : new Set();
    if (forms.size < 2) issues.push('absence requires distinct literal and normalized or variant forms');
    for (const form of forms) {
      // These are search probes only. Keep diplomatic transcriptions untouched.
      const normalized = form.normalize('NFKD').replace(/[\p{M}\u00ad]/gu, '');
      if (!forms.has(normalized)) issues.push('missing normalized search form ' + normalized);
    }
  }
  const counter = section('counterexample', ['citation', 'observation', 'conflict']);
  if (counter) {
    const rebuttal = approval && claim.type === 'rebuttal' && claim.assessment === 'supported';
    if (!inspected(counter.citation, rebuttal ? ['supports'] : ['contradicts']))
      issues.push('counterexample requires an inspected direct citation ' +
        (rebuttal ? 'supporting the rebuttal' : 'contradicting the claim'));
    if (/^(?:no (?:hits?|matches|results?|evidence|attestations?|examples?)\b|zero hits?\b|not found\b|absent\b)/iu.test(counter.observation.trim()))
      issues.push('search silence is not affirmative counterevidence');
  }
  return issues;
}

export function reviewIssues(claim, review, { submission = false } = {}) {
  const issues = [];
  const author = claim.revision_history?.[review.claim_revision - 1]?.author;
  if (!actorKey(author) || !actorKey(review.reviewer_id) ||
      actorKey(review.reviewer_id) === actorKey(author)) {
    issues.push('reviewer must be distinct from the author of the reviewed revision');
  }
  if (!recommendations.has(review.recommendation)) issues.push('explicit recommendation required');
  if (!reviewerKinds.has(review.reviewer_kind)) issues.push('invalid reviewer kind');
  if (review.reviewer_kind === 'human' ? review.model_version !== null : !actorKey(review.model_version))
    issues.push('model version required for agent reviews only');
  if (typeof review.findings !== 'string' || !review.findings.trim()) issues.push('specific findings required');
  if (!Number.isInteger(review.claim_revision) || review.claim_revision < 1 || review.claim_revision > claim.revision)
    issues.push('invalid reviewed revision');
  const inspected = review.inspected_evidence_refs;
  if (!Array.isArray(inspected) || !inspected.length || new Set(inspected).size !== inspected.length)
    issues.push('list the distinct evidence references actually inspected');
  if (!Array.isArray(review.review_scopes) || !review.review_scopes.length ||
      review.review_scopes.some(s => !reviewScopes.has(s)) ||
      new Set(review.review_scopes).size !== review.review_scopes.length)
    issues.push('explicit review scopes required');
  if (review.recommendation !== 'uphold') {
    if (!Array.isArray(review.objections) || !review.objections.some(s => typeof s === 'string' && s.trim()))
      issues.push('record the objection for a non-upholding verdict');
  } else if (!Array.isArray(review.objections) || review.objections.length) {
    issues.push('uphold requires an empty objections array');
  }
  // Earlier revisions can have a different evidence graph and type.
  if (review.claim_revision !== claim.revision) return issues;
  if (submission || review.review_checks !== undefined) issues.push(...scholarlyIssues(claim, review));
  const refs = new Set((Array.isArray(claim.evidence) ? claim.evidence : []).map(e => e?.ref));
  for (const ref of Array.isArray(inspected) ? inspected : [])
    if (!refs.has(ref)) issues.push('unknown inspected reference ' + ref);
  if (review.recommendation === 'uphold') {
    for (const ref of refs)
      if (!Array.isArray(inspected) || !inspected.includes(ref)) issues.push('missing inspection of ' + ref);
    for (const scope of requiredScopes(claim))
      if (!Array.isArray(review.review_scopes) || !review.review_scopes.includes(scope))
        issues.push('missing review scope ' + scope);
  }
  return issues;
}
