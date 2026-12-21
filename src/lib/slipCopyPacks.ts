import { publishedCopy as claimCopy } from './claimEditorial.mjs';
import { publishedCopy as citationCopy } from './citationEditorial.mjs';
import { publishedSlipPacks } from './editorialSources.mjs';
import type { SlipEntry } from './slips.ts';

// Validate against the entire collection before splitting a mixed batch.
// Only approved display fields go to the edge, never review or flag text.
export function slipCopyPacks(root: string) {
  const claims = claimCopy(root);
  const citations = citationCopy(root);
  return [...publishedSlipPacks(root)].flatMap(({ packId, entries }) => {
    function route(kind: 'claim' | 'citation', records: { id: string }[], edits: Map<string, unknown>) {
      const copy = Object.fromEntries(records.filter(r => edits.has(r.id)).map(r => [r.id, edits.get(r.id)]));
      return { params: { kind, pack: packId }, props: { copy } };
    }
    return [
      route('claim', entries.flatMap((e: SlipEntry) => e.claims), claims),
      route('citation', entries.flatMap((e: SlipEntry) => e.citations), citations),
    ];
  });
}
