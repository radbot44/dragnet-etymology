import type { ClaimAssessment, ClaimReviewStatus, ClaimType, EvidenceRelationship } from './claims';
import type { RecordType, VerificationLevel } from './ledgers';
import { getClaimEpistemicKind, UNRESOLVED_ASSESSMENTS } from './claimLabels.ts';

export type IndexKind = 'claims' | 'citations';
export type Link = { id: string; label: string; role: EvidenceRelationship };
interface Identity {
  id: string;
  word: string;
  slip: boolean;
}
export interface SearchRow extends Identity {
  parent: string;
  type: RecordType | ClaimType;
  status: VerificationLevel | ClaimAssessment;
  refs: string[];
  count: number;
  text?: string;
  review?: ClaimReviewStatus;
  earlier?: boolean;
  principal?: boolean;
  external?: boolean;
  date?: string;
  year?: number | null;
  scan?: boolean;
}
export type Result = Identity & { links: Link[]; scan?: string | null } & (
    | {
        kind: 'citations';
        type: RecordType;
        status: VerificationLevel;
        date: string;
        form: string;
        publication: string;
        credit?: string;
        page: string;
        quote: string;
        gloss: string;
        note?: string;
        archive: string;
      }
    | {
        kind: 'claims';
        type: ClaimType;
        status: ClaimAssessment;
        review: ClaimReviewStatus;
        stale: boolean;
        title: string;
        intro: string;
        open: string;
        statement: string;
        limit: string;
        reasoning?: string;
        disputed?: string;
        advance?: string;
        principal: boolean;
        external: boolean;
      }
  );

export const profiles = {
  citations: {
    name: 'Citation',
    description: 'Read original quotations and inspect the pages they came from.',
    placeholder: 'Search words, quotations, publications, years or IDs…',
    quick: [
      ['', 'All citations'],
      ['scan', 'With scans'],
      ['attestation', 'Attestations'],
      ['rejected_lead', 'Rejected leads'],
      ['slip', 'From slips'],
    ],
    sorts: [
      ['early', 'Oldest first'],
      ['late', 'Newest first'],
      ['links', 'Most claims'],
    ],
  },
  claims: {
    name: 'Claim',
    description: 'Explore what the evidence establishes and which questions remain open.',
    placeholder: 'Search words, claims, evidence or IDs…',
    quick: [
      ['', 'All claims'],
      ['earlier', 'Earlier dates'],
      ['open', 'Open questions'],
      ['contradicted', 'Contradicted'],
      ['slip', 'From slips'],
    ],
    sorts: [['links', 'Most sources']],
  },
};

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
export const exactId = /^(?:cert|clm)-\d+-\d{3}[a-z]?$/i;
export function readFilters(params: URLSearchParams) {
  const f = Object.fromEntries(params);
  f.assessment ||= f.assess;
  f.ref ||= f.evidence;
  f.kind ||= f.class;
  if (f.type?.startsWith('kind:')) {
    f.kind = f.type.slice(5);
    delete f.type;
  }
  return f;
}

export function searchIndex(rows: SearchRow[]) {
  const text = new Map<string, string>();
  return (f: Record<string, string>) => {
    const terms = normalize(f.q || '')
      .split(' ')
      .filter(Boolean);
    const refs = (f.ref || '')
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean);
    const word = normalize(f.headword || '');
    const matches = rows.filter((r) => {
      if (
        (f.case && r.parent !== f.case) ||
        (word && normalize(r.word) !== word && r.parent !== word) ||
        (f.scope && f.scope !== (r.slip ? 'slip' : 'case')) ||
        (f.type && f.type !== r.type) ||
        (f.ver && f.ver !== r.status) ||
        (f.assessment && f.assessment !== r.status) ||
        (f.review && f.review !== r.review) ||
        (f.external === '1' && !r.external) ||
        (f.principal === '1' && !r.principal) ||
        (f.scan === '1' && !r.scan) ||
        (f.kind && f.kind !== getClaimEpistemicKind(r.type as ClaimType)) ||
        (f.start && (!r.year || r.year < +f.start)) ||
        (f.end && (!r.year || r.year > +f.end))
      )
        return false;
      switch (f.quick) {
        case 'slip':
          if (!r.slip) return false;
          break;
        case 'scan':
          if (!r.scan) return false;
          break;
        case 'earlier':
          if (!r.earlier) return false;
          break;
        case 'open':
          if (!UNRESOLVED_ASSESSMENTS.includes(r.status as ClaimAssessment)) return false;
          break;
        case 'contradicted':
          if (r.status !== f.quick) return false;
          break;
        case 'attestation':
        case 'rejected_lead':
          if (r.type !== f.quick) return false;
      }
      if (
        !refs.every((ref) =>
          r.refs.some((id) => (exactId.test(ref) ? id.toUpperCase() === ref : id.toUpperCase().includes(ref))),
        )
      )
        return false;
      if (!terms.length) return true;
      if (terms.length === 1 && exactId.test(terms[0])) {
        const id = terms[0].toUpperCase();
        const ownKind = r.id.split('-')[0] === id.split('-')[0];
        return ownKind ? r.id.toUpperCase() === id : r.refs.some((ref) => ref.toUpperCase() === id);
      }
      if (!text.has(r.id)) text.set(r.id, normalize([r.id, r.word, r.text, ...r.refs].join(' ')));
      return terms.every((t) =>
        exactId.test(t) && r.id.toLowerCase().startsWith(t.split('-')[0] + '-')
          ? r.id.toLowerCase() === t
          : text.get(r.id)!.includes(t),
      );
    });
    switch (f.sort) {
      case 'az':
        return matches.sort((a, b) => a.word.localeCompare(b.word, 'en'));
      case 'links':
        return matches.sort((a, b) => b.count - a.count);
      case 'early':
      case 'late':
        return matches.sort((a, b) =>
          !a.date || !b.date
            ? Number(!!b.date) - Number(!!a.date)
            : a.date.localeCompare(b.date) * (f.sort === 'early' ? 1 : -1),
        );
      default:
        return matches;
    }
  };
}

export const pageSize = (view?: string) => (view === 'table' ? 25 : 10);
export function pageWindow(total: number, requested: number, view?: string) {
  const size = pageSize(view);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.max(1, Math.min(pages, Math.floor(requested) || 1));
  const start = (page - 1) * size;
  const end = Math.min(start + size, total);
  return { page, pages, start, end };
}
