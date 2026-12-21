// Only the active proposition and its supporting prose count. Review logs,
// revision history, supersession and graph metadata are not evidence claims.
const proseFields = [
  'short_label', 'statement', 'rationale', 'limitations', 'evidence_boundary',
  'resolution_criteria', 'antedating_baseline', 'negative_evidence_bounds',
];

export function missingEvidence(claim) {
  const links = Array.isArray(claim?.evidence) ? claim.evidence : [];
  const linked = new Set(links.map(link => link?.ref));
  const missing = new Map();
  function visit(value, field) {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\bCERT-\d+-\d+[a-z]?\b/gi)) {
        const id = match[0].replace(/^cert/i, 'CERT');
        if (linked.has(id)) continue;
        if (!missing.has(id)) missing.set(id, new Set());
        missing.get(id).add(field);
      }
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) visit(child, field + '.' + key);
    }
  }
  for (const field of proseFields) visit(claim?.[field], field);
  for (const [i, link] of links.entries()) {
    for (const key of ['reason', 'witness_note']) visit(link?.[key], 'evidence.' + i + '.' + key);
  }
  return [...missing].map(([ref, fields]) => ({ ref, fields: [...fields] }));
}
