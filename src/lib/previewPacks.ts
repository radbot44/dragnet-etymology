import {
  computeClaimContentFingerprint, computeClaimEvidenceFingerprints, computeReviewStaleness,
  loadClaimGraph, type ClaimRecord,
} from './claims';
import { resolveReferences, type PreviewClaimRecord } from './resolveReferences';
import { previewPackKey } from './referencePreview';
import { getPublishedSlipEntries } from './slips';

export function buildPreviewPacks() {
  const graph = loadClaimGraph();
  const citationById = new Map(graph.citationById);
  const claimBySlug = new Map<string, PreviewClaimRecord>(graph.claimBySlug);
  const claimById = new Map<string, ClaimRecord>(graph.claimById);
  const slips = getPublishedSlipEntries();
  for (const entry of slips) {
    for (const c of entry.citations) citationById.set(c.id, c);
    for (const c of entry.claims) claimById.set(c.id, c);
  }

  // Resolve all edges before evaluating any reviews, even across slip packs.
  const context = { citationById, claimById };
  for (const entry of slips) {
    for (const claim of entry.claims) {
      const content = computeClaimContentFingerprint(claim, context);
      const evidence = computeClaimEvidenceFingerprints(claim, context);
      claimBySlug.set(claim.slug, {
        ...claim,
        has_stale_reviews: claim.reviews.some(review => computeReviewStaleness(review, content, evidence).is_stale),
      });
    }
  }

  const groups = new Map<string, string[]>();
  for (const { slug } of [...citationById.values(), ...claimBySlug.values()]) {
    const key = previewPackKey(slug);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(slug);
  }
  // Reuse the case resolver so every claim travels with its own witnesses.
  return Array.from(groups, ([pack, slugs]) => ({
    pack,
    references: resolveReferences({ citationById, claimBySlug }, [], slugs),
  }));
}
