// Metadata shared by the build-time graph and the edge renderer.
import type {
  ClaimType, ClaimTypeMetadata, ClaimAssessment, ClaimReviewStatus, LifecycleStatus, EvidenceRelationship,
  ComparisonKind, ClaimEpistemicKind,
} from './claims';

export const DOCUMENTARY_CLAIM_TYPES: readonly ClaimType[] = [
  'attestation',
  'antedating',
  'negative_evidence',
  'source_relationship',
] as const;

export const INTERPRETIVE_CLAIM_TYPES: readonly ClaimType[] = [
  'semantic',
  'historical_context',
  'transmission',
  'derivation',
  'phonological',
  'rebuttal',
] as const;

export const INFERENTIAL_RELATIONSHIPS: readonly EvidenceRelationship[] = [
  'depends_on',
  'supports',
] as const;

export const NON_INFERENTIAL_RELATIONSHIPS: readonly EvidenceRelationship[] = [
  'contradicts',
  'weakens',
  'qualifies',
  'contextualizes',
] as const;

export const UNRESOLVED_ASSESSMENTS: readonly ClaimAssessment[] = [
  'unassessed',
  'partially_supported',
  'inconclusive',
] as const;

export const CLAIM_TYPE_METADATA: Record<ClaimType, ClaimTypeMetadata> = {
  attestation: {
    type: 'attestation',
    label: 'Attestation',
    shortLabel: 'Attestation',
    category: 'documentary',
    description: 'Establishes primary-source occurrence, orthographic form, date, and print/manuscript context.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  antedating: {
    type: 'antedating',
    label: 'Antedating',
    shortLabel: 'Antedating',
    category: 'documentary',
    description: 'Establishes chronological priority or baseline calibration relative to a lexicographical authority.',
    requiresAntedatingBaseline: true,
    requiresNegativeEvidenceBounds: false,
  },
  negative_evidence: {
    type: 'negative_evidence',
    label: 'Bounded negative evidence',
    shortLabel: 'Negative evidence',
    category: 'documentary',
    description: 'Establishes bounded absence or exact token count within a defined corpus, period, and query manifest.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: true,
  },
  source_relationship: {
    type: 'source_relationship',
    label: 'Source relationship',
    shortLabel: 'Source relation',
    category: 'documentary',
    description: 'Establishes bibliographic dependence (reprint chains, stereotype editions, ghostwords, masthead corrections).',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  semantic: {
    type: 'semantic',
    label: 'Semantic analysis',
    shortLabel: 'Semantic',
    category: 'interpretive',
    description: 'Analyzes sense boundaries, semantic shift, polysemy, or semantic-hinge bridging.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  historical_context: {
    type: 'historical_context',
    label: 'Historical context',
    shortLabel: 'Historical context',
    category: 'interpretive',
    description: 'Evaluates institutional, occupational, or socio-historical milieu bearing on lexical emergence.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  transmission: {
    type: 'transmission',
    label: 'Transmission pathway',
    shortLabel: 'Transmission',
    category: 'interpretive',
    description: 'Proposes geographic, occupational, register, or language-contact pathways of transmission.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  derivation: {
    type: 'derivation',
    label: 'Derivational origin',
    shortLabel: 'Derivation',
    category: 'interpretive',
    description: 'Proposes morphological formation, compounding, clipping, eponym, or donor-language etymon.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  phonological: {
    type: 'phonological',
    label: 'Phonological argument',
    shortLabel: 'Phonology',
    category: 'interpretive',
    description: 'Evaluates sound correspondence, phonetic adaptation, orthoepic testimony, or prosodic structure.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
  rebuttal: {
    type: 'rebuttal',
    label: 'Hypothesis rebuttal / critique',
    shortLabel: 'Rebuttal',
    category: 'interpretive',
    description: 'Refutes or qualifies a prior etymological or chronological proposal on documentary or linguistic grounds.',
    requiresAntedatingBaseline: false,
    requiresNegativeEvidenceBounds: false,
  },
};

export const CLAIM_TYPE_LABELS: Record<ClaimType, string> = Object.fromEntries(
  Object.entries(CLAIM_TYPE_METADATA).map(([k, v]) => [k, v.label])
) as Record<ClaimType, string>;

export const CLAIM_ASSESSMENT_LABELS: Record<ClaimAssessment, string> = {
  unassessed: 'Unassessed',
  supported: 'Supported',
  partially_supported: 'Partially supported',
  inconclusive: 'Inconclusive',
  contradicted: 'Contradicted',
};

export const CLAIM_REVIEW_STATUS_LABELS: Record<ClaimReviewStatus, string> = {
  unreviewed: 'Unreviewed',
  agent_reviewed: 'Agent-reviewed',
  independently_agent_reviewed: 'Independently agent-reviewed',
  human_reviewed: 'Human-reviewed',
};

export const LIFECYCLE_STATUS_LABELS: Record<LifecycleStatus, string> = {
  active: 'Active',
  superseded: 'Superseded',
  withdrawn: 'Withdrawn',
};

export const EVIDENCE_RELATIONSHIP_LABELS: Record<EvidenceRelationship, string> = {
  supports: 'Supports',
  contradicts: 'Contradicts',
  weakens: 'Weakens',
  qualifies: 'Qualifies',
  contextualizes: 'Contextualizes',
  depends_on: 'Depends on',
};

export const COMPARISON_KIND_LABELS: Record<ComparisonKind, string> = {
  earlier_same_sense: 'Earlier witness (same sense)',
  earlier_spelling: 'Earlier orthographic variant',
  earlier_derivative_or_inflected: 'Earlier derivative or inflected form',
  proper_name_precursor: 'Earlier proper-name precursor',
  earliest_in_search_scope: 'Earliest witness within search scope',
  earliest_reported_by_authority: 'Earliest witness reported by authority',
};

export function isDocumentaryClaimType(type: ClaimType): boolean {
  return CLAIM_TYPE_METADATA[type]?.category === 'documentary';
}

export function isInterpretiveClaimType(type: ClaimType): boolean {
  return CLAIM_TYPE_METADATA[type]?.category === 'interpretive';
}

export function getClaimEpistemicKind(type: ClaimType): ClaimEpistemicKind {
  return CLAIM_TYPE_METADATA[type]?.category ?? 'interpretive';
}

export function isInferentialRelationship(rel: EvidenceRelationship): boolean {
  return rel === 'depends_on' || rel === 'supports';
}
