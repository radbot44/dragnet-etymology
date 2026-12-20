import type { LoadedClaimGraph, HydratedClaimRecord } from './claims';
import type { CitationRecord } from './ledgers';

// Include each record once per page, even when the paper, story and evidence
// panels cite the same source. Cross-case records come from the global graph.
export function resolveReferences(
  graph: Pick<LoadedClaimGraph, 'claimBySlug' | 'citationById'>,
  caseCitations: CitationRecord[],
  slugs: Iterable<string>,
) {
  const citations = new Map(caseCitations.map(c => [c.slug, c]));
  const claims = new Map<string, HydratedClaimRecord>();

  function requireCitation(slug: string) {
    if (citations.has(slug)) return;
    const record = graph.citationById.get(slug.toUpperCase());
    if (!record || record.slug !== slug) throw new Error(`Unresolved citation ${slug}`);
    citations.set(slug, record);
  }

  for (const slug of new Set(slugs)) {
    if (slug.startsWith('cert-')) {
      requireCitation(slug);
      continue;
    }
    const claim = graph.claimBySlug.get(slug);
    if (!claim) throw new Error(`Unresolved claim ${slug}`);
    claims.set(slug, claim);
    for (const edge of claim.evidence) {
      const target = edge.ref.toLowerCase();
      if (target.startsWith('cert-')) requireCitation(target);
      else if (!graph.claimBySlug.has(target)) throw new Error(`Unresolved evidence ${edge.ref} in ${claim.id}`);
    }
  }
  return { citations, claims };
}
