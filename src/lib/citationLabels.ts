import type { RecordType, VerificationLevel } from './ledgers';

export const VERIFICATION_LABELS: Record<VerificationLevel, string> = {
  discovered: 'Discovered',
  agent_verified: 'Agent-verified',
  human_verified: 'Human-verified',
  externally_recognized: 'Externally recognized',
};

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  attestation: 'Attestation',
  contextual_evidence: 'Contextual control',
  hypothesis: 'Hypothesis',
  rejected_lead: 'Rejected lead',
};
