// Only reviewed display text belongs here. Raw citations remain the source
// for research, releases, provenance, D1 and evidence fingerprints.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { findWorkspaceOrDriveLeak } from '../../scripts/workspace-hygiene.mjs';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const directory = 'src/data/citation-editorial';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const requireThat = (test, message) => { if (!test) throw new Error(message); };

function fields(item, allowed, label) {
  requireThat(item && typeof item === 'object' && !Array.isArray(item), 'Expected object for ' + label);
  for (const key of Object.keys(item)) requireThat(allowed.includes(key), label + ': unexpected field ' + key);
}

export function roster(root, batch) {
  requireThat(typeof batch === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(batch), 'Invalid editorial batch name');
  const ids = read(path.join(root, 'editorial/assignments', batch + '.json'));
  requireThat(Array.isArray(ids) && ids.length && ids.every(id => typeof id === 'string' && /^CERT-\d+-\d+[A-Za-z]?$/.test(id))
    && new Set(ids).size === ids.length, 'Invalid or duplicate assignment');
  return ids;
}

function prose(value, limit, label, reader = true) {
  requireThat(typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= limit
    && !/[\x00-\x1f<>]|https?:\/\/|\[[^\]]*\]\(|\b(?:TODO|TBD|FIXME)\b/i.test(value)
    && !findWorkspaceOrDriveLeak(value), label + ': expected clean, single-line plain text (max ' + limit + ')');
  if (reader) requireThat(!/\b(?:CERT|CLM)-\d+|\b\d+\.\d{4}\b|\b\d+\.\d+\s*(?:yrs?|years?)\b/i.test(value),
    label + ': raw identifier, score or decimal years');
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

export function validatePacket(root, packet, sources, prior = new Map(), archived = false) {
  fields(packet, ['job_type','version','batch','writer','rows'], 'packet');
  const { batch, writer, rows } = packet;
  requireThat(packet.job_type === 'citation_editorial' && packet.version === 1, 'Unknown editorial packet');
  const assigned = new Set(roster(root, batch));
  prose(writer, 100, 'writer', false);
  requireThat(Array.isArray(rows) && rows.length === assigned.size, batch + ': incomplete assignment');
  const edits = new Map();
  for (const item of rows) {
    fields(item, ['proposal','review'], 'row');
    const { proposal, review } = item;
    const id = proposal?.id;
    requireThat(assigned.delete(id), 'Duplicate or out-of-scope record ' + id);
    const citation = sources.get(id);
    // A future correction to a ledger retires only that row of a previously
    // merged batch. New outbox submissions must match every source exactly.
    const stale = archived && (!citation || proposal.source !== digest(citation));
    checkProposal(proposal, citation, stale);
    fields(review, ['id','digest','reviewer','verdict','findings'], id + ' review');
    prose(review.reviewer, 100, id + ' reviewer', false);
    prose(review.findings, 700, id + ' findings', false);
    requireThat(review.id === id && review.digest === reviewKey(batch, writer, proposal), id + ': outdated or mismatched review');
    requireThat(writer.toLowerCase() !== review.reviewer.toLowerCase(), id + ': independent reviewer required');
    requireThat(review.verdict === (proposal.decision === 'flag' ? 'escalate' : 'approve'), id + ': unresolved review');
    if (stale) {
      console.warn('Skipped stale editorial text for ' + id + ' in ' + batch);
    } else if (proposal.decision !== 'flag') {
      requireThat(!prior.has(id), id + ': conflicting editorial batch');
      edits.set(id, { ...proposal.changes, show_note: proposal.show_note });
    }
  }
  return edits;
}

export function loadEditorial(root, sources) {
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
