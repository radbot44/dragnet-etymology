import fs from 'node:fs';
import path from 'node:path';
import { digest, fields, prose, requireThat, editorialBatch } from './editorialBatch.mjs';

const certId = /^CERT-\d+-\d+[a-z]?$/i;
const limits = { headline: 150, introduction: 450, reasoning: 580, uncertainty: 500, disputed_reading: 110 };

// Bind display copy to the raw proposition, directly cited witnesses and premises.
// Hydration adds transient review and graph properties and must never enter the digest.
export function claimSources(claims, citations) {
  const byId = new Map();
  for (const claim of claims) {
    requireThat(!byId.has(claim.id), 'Duplicate claim ' + claim.id);
    byId.set(claim.id, claim);
  }
  const result = new Map();
  for (const claim of byId.values()) {
    if (claim.lifecycle_status !== 'active') continue;
    const evidence = claim.evidence.map(({ ref }) => citations.get(ref) ?? byId.get(ref));
    if (evidence.every(Boolean)) result.set(claim.id, { claim, evidence });
  }
  return result;
}

export function catalog(root) {
  const claims = [], citations = new Map();
  function collect(records) {
    claims.push(...(records.claims ?? []));
    for (const c of records.citations ?? []) {
      requireThat(!citations.has(c.id), 'Duplicate citation ' + c.id);
      citations.set(c.id, c);
    }
  }
  for (const name of ['claims','ledgers','slips/packs']) {
    const dir = path.join(root, 'public', name);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
      const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      if (name !== 'slips/packs') collect(data);
      else for (const entry of data.entries) if (entry.status === 'published_slip') collect(entry);
    }
  }
  return claimSources(claims, citations);
}

function readerText(text, limit, label) {
  prose(text, limit, label);
  requireThat(!/(?:\*\*|__|`|https?:|www\.|\b(?:confidence|probability|posterior)\s*(?:of|is|=|:)?\s*\d|\b\d+(?:\.\d+)?\s*%\s*(?:confiden|probab))/i.test(text),
    label + ': plain text without scores or markup required');
}

export function checkProposal(row, record, historical = false) {
  fields(row, ['id','source','decision','changes','flag'], 'claim proposal');
  const { id, source, decision, changes, flag } = row;
  requireThat(typeof source === 'string' && /^[0-9a-f]{64}$/.test(source), 'Expected source digest for ' + id);
  requireThat(historical || (record?.claim.id === id && source === digest(record)), 'Unknown or changed source ' + id);
  requireThat(['edit','keep','flag'].includes(decision), id + ': choose edit, keep or flag');
  fields(changes, [...Object.keys(limits), 'highlights'], id);
  requireThat((decision === 'edit') === Boolean(Object.keys(changes).length), id + ': only edits can carry changes');
  if (decision === 'flag') return prose(flag, 700, id + ' flag', false);
  requireThat(flag === '', id + ': use a flag for research concerns');
  if (decision === 'keep') return;
  for (const [key, limit] of Object.entries(limits)) {
    if (key in changes) readerText(changes[key], limit, id + ' ' + key);
  }
  const claim = record?.claim;
  if (!historical) {
    requireThat(Boolean(changes.disputed_reading) === (claim.assessment === 'contradicted'),
      id + ': identify the disputed reading only on contradicted records');
    requireThat(changes.headline !== claim.short_label, id + ': omit unchanged headline');
  }
  if (!('highlights' in changes)) return;
  const items = changes.highlights;
  requireThat(Array.isArray(items) && items.length >= 1 && items.length <= 2, id + ': select one or two sources');
  const seen = new Set();
  for (const item of items) {
    fields(item, ['ref','caption','label'], id + ' highlight');
    requireThat(typeof item.ref === 'string' && certId.test(item.ref) && !seen.has(item.ref)
      && (historical || record.evidence.some(e => e.id === item.ref)), id + ': expected distinct linked citations');
    seen.add(item.ref);
    if ('label' in item) {
      requireThat(historical || (items.length === 2 && ['transmission','semantic','phonological','derivation','source_relationship'].includes(claim.type)
        && claim.assessment !== 'contradicted'), id + ': labels require a comparison of two uses');
      readerText(item.label, 52, id + ' comparison label');
    }
    if ('caption' in item) readerText(item.caption, 220, id + ' caption');
  }
  const advance = claim?.antedating_baseline?.advancing_citation_ref;
  requireThat(historical || !advance || items[0].ref === advance, id + ': lead with the advancing witness');
}

export function reviewKey(batch, writer, row) {
  const values = Object.keys(limits).map(key => row.changes[key] ?? null);
  const highlights = row.changes.highlights?.map(({ref, caption, label}) => [ref, caption ?? null, label ?? null]) ?? [];
  return digest(['claim_editorial', batch, writer, row.id, row.source, row.decision, values, highlights, row.flag]);
}

export const { directory, roster, validatePacket, loadEditorial } = editorialBatch({
  kind: 'claim', idPattern: /^CLM-\d+-\d{3}$/, checkProposal, reviewKey,
  display: proposal => proposal.changes,
});

// Both static routes validate the same complete batches, even when one
// assignment includes both cases and slip packs.
export function publishedCopy(root) {
  return fs.existsSync(path.join(root, directory)) ? loadEditorial(root, catalog(root)) : new Map();
}
