import { digest, fields, prose, requireThat, editorialBatch } from './editorialBatch.mjs';
import { editorialSources } from './editorialSources.mjs';
export { digest } from './editorialBatch.mjs';

export function catalog(root) {
  return editorialSources(root).citations;
}

export function publishedCopy(root, sources = catalog(root)) {
  return loadEditorial(root, sources);
}

export function checkProposal(row, citation, historical = false) {
  fields(row, ['id','source','decision','changes','show_note','flag'], 'proposal');
  const { id, source, decision, changes, show_note, flag } = row;
  requireThat(typeof source === 'string' && /^[0-9a-f]{64}$/.test(source), 'Expected source digest for ' + id);
  requireThat(historical || (citation && id === citation.id && source === digest(citation)), 'Unknown or changed source ' + id);
  requireThat(['edit','keep','flag'].includes(decision) && typeof show_note === 'boolean', id + ': choose edit, keep or flag and set show_note');
  fields(changes, ['short_gloss','linguistic_note'], id);
  requireThat((decision === 'edit') === Boolean(Object.keys(changes).length), id + ': only edits can carry changes');
  if (decision === 'flag') {
    prose(flag, 700, id + ' flag', false);
    requireThat(!show_note, id + ': flagged records cannot publish an explanation');
    return;
  }
  requireThat(flag === '', id + ': separate research concerns with a flag decision');
  for (const [key, text] of Object.entries(changes)) {
    prose(text, key === 'short_gloss' ? 420 : 1200, id + ' ' + key);
    requireThat(historical || text !== citation[key], id + ': omit unchanged ' + key);
  }
  if (historical) return;
  requireThat((changes.short_gloss ?? citation.short_gloss)?.trim(), id + ': supply the missing gloss or flag');
  if (show_note) prose(changes.linguistic_note ?? citation.linguistic_note, 1200, id + ' explanation');
  else requireThat(!changes.linguistic_note, id + ': mark the revised explanation for display');
}

// Bind each decision to its source, writer and exact text. These digests
// detect accidental drift. They do not authenticate reviewer identities.
export function reviewKey(batch, writer, row) {
  return digest([batch, writer, row.id, row.source, row.decision, row.changes.short_gloss ?? null,
    row.changes.linguistic_note ?? null, row.show_note, row.flag]);
}

export const { directory, roster, validateRow, validatePacket, loadEditorial } = editorialBatch({
  kind: 'citation', idPattern: /^CERT-\d+-\d+[A-Za-z]?$/, checkProposal, reviewKey,
  display: proposal => ({ ...proposal.changes, show_note: proposal.show_note }),
});
