// Only reviewed display text belongs here. Research records remain the source
// for research, releases, provenance, D1 and evidence fingerprints.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { findWorkspaceOrDriveLeak } from '../../scripts/workspace-hygiene.mjs';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const requireThat = (test, message) => { if (!test) throw new Error(message); };

export function fields(item, allowed, label) {
  requireThat(item && typeof item === 'object' && !Array.isArray(item), 'Expected object for ' + label);
  for (const key of Object.keys(item)) requireThat(allowed.includes(key), label + ': unexpected field ' + key);
}

export function prose(value, limit, label, reader = true) {
  requireThat(typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= limit
    && !/[\x00-\x1f<>]|https?:\/\/|\[[^\]]*\]\(|\b(?:TODO|TBD|FIXME)\b/i.test(value)
    && !findWorkspaceOrDriveLeak(value), label + ': expected clean, single-line plain text (max ' + limit + ')');
  if (reader) requireThat(!/\b(?:CERT|CLM)-\d+|\b\d+\.\d{4}\b|\b\d+\.\d+\s*(?:yrs?|years?)\b/i.test(value),
    label + ': raw identifier, score or decimal years');
}

export function editorialBatch({ kind, idPattern, checkProposal, reviewKey, display }) {
  const directory = 'src/data/' + kind + '-editorial';
  function roster(root, batch) {
    requireThat(typeof batch === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(batch), 'Invalid editorial batch name');
    requireThat(batch.startsWith('claims-') === (kind === 'claim'), 'Wrong editorial batch namespace');
    const ids = read(path.join(root, 'editorial/assignments', batch + '.json'));
    requireThat(Array.isArray(ids) && ids.length && ids.every(id => typeof id === 'string' && idPattern.test(id))
      && new Set(ids).size === ids.length, 'Invalid or duplicate assignment');
    return ids;
  }

  function validatePacket(root, packet, sources, prior = new Map(), archived = false) {
    fields(packet, ['job_type','version','batch','writer','rows'], 'packet');
    const { batch, writer, rows } = packet;
    requireThat(packet.job_type === kind + '_editorial' && packet.version === 1, 'Unknown editorial packet');
    const assigned = new Set(roster(root, batch));
    prose(writer, 100, 'writer', false);
    requireThat(Array.isArray(rows) && rows.length === assigned.size, batch + ': incomplete assignment');
    const edits = new Map();
    for (const item of rows) {
      fields(item, ['proposal','review'], 'row');
      const { proposal, review } = item;
      const id = proposal?.id;
      requireThat(assigned.delete(id), 'Duplicate or out-of-scope record ' + id);
      const source = sources.get(id);
      // A future correction to a ledger retires only that row of a previously
      // merged batch. New outbox submissions must match every source exactly.
      const stale = archived && (!source || proposal.source !== digest(source));
      checkProposal(proposal, source, stale);
      fields(review, ['id','digest','reviewer','verdict','findings'], id + ' review');
      prose(review.reviewer, 100, id + ' reviewer', false);
      prose(review.findings, 700, id + ' findings', false);
      requireThat(review.id === id && review.digest === reviewKey(batch, writer, proposal), id + ': outdated or mismatched review');
      requireThat(writer.toLowerCase() !== review.reviewer.toLowerCase(), id + ': independent reviewer required');
      requireThat(review.verdict === (proposal.decision === 'flag' ? 'escalate' : 'approve'), id + ': unresolved review');
      // Escalations carry no display text to retire when a source is corrected.
      if (proposal.decision === 'flag') continue;
      if (stale) {
        console.warn('Skipped stale editorial text for ' + id + ' in ' + batch);
      } else {
        requireThat(!prior.has(id), id + ': conflicting editorial batch');
        edits.set(id, display(proposal));
      }
    }
    return edits;
  }

  function loadEditorial(root, sources) {
    const result = new Map();
    const dir = path.join(root, directory);
    if (!fs.existsSync(dir)) return result;
    for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort()) {
      const packet = read(path.join(dir, file));
      requireThat(file === packet.batch + '.json', 'Editorial batch filename mismatch');
      const edits = validatePacket(root, packet, sources, result, true);
      for (const [id, change] of edits) result.set(id, change);
    }
    return result;
  }
  return { directory, roster, validatePacket, loadEditorial };
}
