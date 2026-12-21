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

export function reviewIssues(claim, review) {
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
