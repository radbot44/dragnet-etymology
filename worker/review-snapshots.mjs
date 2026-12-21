import { canonicalJson, citationMaterial, claimMaterial, contentMaterial } from '../src/lib/reviewMaterial.mjs';
import { reviewIssues } from '../src/lib/reviewPolicy.mjs';

async function digest(payload) {
  const data = new TextEncoder().encode(canonicalJson(payload));
  const bytes = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

// D1 can change between certification and PR creation. Recompute against the
// actual rows on both paths. Never infer a scan digest from its file name.
export async function verifyRunReviews(raw, rows) {
  if (raw == null) return;
  const ledger = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const claims = new Map(ledger.claims.map(c => [c.id, c]));
  const citations = new Map(rows.map(r => [r.id, r]));
  const cache = new Map();
  async function compute(id, stack = new Set()) {
    if (stack.has(id)) throw new Error('Cyclic review evidence ' + id);
    if (cache.has(id)) return cache.get(id);
    const claim = claims.get(id);
    if (!claim) throw new Error('Missing claim ' + id);
    const evidence = {};
    for (const {ref, relationship} of claim.evidence) {
      if (ref.startsWith('CERT-')) {
        const row = citations.get(ref);
        if (!row) throw new Error('Missing citation ' + ref);
        const record = JSON.parse(row.record_json);
        const path = record.scan?.hosted_path ?? null;
        if (record.id !== ref || path !== row.scan_hosted_path ||
            (path && !/^[a-f0-9]{64}$/.test(row.scan_sha256)))
          throw new Error('Unfrozen citation or scan ' + ref);
        evidence[ref] = await digest(citationMaterial(record, path ? row.scan_sha256 : null));
      } else if (relationship === 'depends_on' || relationship === 'supports') {
        evidence[ref] = (await compute(ref, new Set(stack).add(id))).content;
      } else if (!evidence[ref]) {
        if (!claims.has(ref)) throw new Error('Missing premise ' + ref);
        evidence[ref] = await digest(claimMaterial(claims.get(ref)));
      }
    }
    const content = await digest(contentMaterial(await digest(claimMaterial(claim)), evidence));
    const result = { content, evidence };
    cache.set(id, result);
    return result;
  }

  for (const claim of claims.values()) {
    if (!['unreviewed', 'agent_reviewed', 'independently_agent_reviewed', 'human_reviewed'].includes(claim.review_status))
      throw new Error(claim.id + ': invalid review status');
    const kinds = new Set();
    let disputed = false;
    for (const r of claim.reviews ?? []) {
      const errors = reviewIssues(claim, r);
      if (r.claim_id !== claim.id || (r.reviewer_kind !== 'human' && !String(r.prompt_version ?? '').trim()))
        errors.push('review must identify the claim and agent prompt version');
      if (errors.length) throw new Error(claim.id + ': ' + errors.join(', '));
      if (r.claim_revision < claim.revision) continue;
      const {content, evidence} = await compute(claim.id);
      if (r.claim_revision !== claim.revision ||
          claim.content_fingerprint !== content || r.material_fingerprint_at_review !== content ||
          canonicalJson(r.evidence_fingerprints_at_review) !== canonicalJson(evidence))
        throw new Error(claim.id + ': review snapshot differs from final evidence');
      if (r.recommendation !== 'uphold') disputed = true;
      else kinds.add(r.reviewer_kind);
    }
    if (claim.review_status === 'unreviewed') continue;
    const eligible = kinds.has('human') ||
      (claim.review_status !== 'human_reviewed' && kinds.has('independent_agent')) ||
      (claim.review_status === 'agent_reviewed' && kinds.has('agent'));
    if (!eligible || disputed) throw new Error(claim.id + ': no uncontested current review for this status');
  }
}
