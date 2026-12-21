import {
  computeClaimContentFingerprint,
  computeClaimEvidenceFingerprints,
  computeReviewStaleness,
  computeCaseClaimStats,
  loadClaimGraph,
  type ClaimRecord,
} from './claims.ts';
import type { PreviewClaimRecord } from './resolveReferences';
import { getPublishedSlipEntries } from './slips.ts';
import { computeLedgerStats } from './ledgers.ts';

function collectPublishedRecords() {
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
        has_stale_reviews: claim.reviews.some(
          (review) => computeReviewStaleness(review, content, evidence, claim.revision).is_stale,
        ),
      });
    }
  }

  const slipIds = new Set(slips.flatMap((entry) => [...entry.citations, ...entry.claims].map((r) => r.id)));
  const activeClaims = [...claimBySlug.values()].filter((c) => c.lifecycle_status === 'active');
  return {
    citationById,
    claimBySlug,
    slipIds,
    activeClaims,
    citationStats: computeLedgerStats([...citationById.values()]),
    claimStats: computeCaseClaimStats(activeClaims),
  };
}

let snapshot: ReturnType<typeof collectPublishedRecords>;
export function publishedRecords() {
  return (snapshot ??= collectPublishedRecords());
}
