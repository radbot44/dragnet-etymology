// Read-only with respect to research, publication and delivery packets.
import fs from 'node:fs';
import path from 'node:path';
import { citationCatalog } from './editorial.mjs';
import * as claims from '../src/lib/claimEditorial.mjs';
import * as citations from '../src/lib/citationEditorial.mjs';
import { digest } from '../src/lib/editorialBatch.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const claimSources = claims.catalog('.');
const citationSources = citationCatalog('.');
const resolved = read('editorial/resolutions.json');
const references = new Map();
for (const [id, { evidence }] of claimSources) {
  for (const source of evidence) {
    if (!references.has(source.id)) references.set(source.id, new Set());
    references.get(source.id).add(id);
  }
}

function dependents(id) {
  const found = new Set([id]);
  for (const ref of found) {
    for (const child of references.get(ref) ?? []) found.add(child);
  }
  found.delete(id);
  return [...found].sort();
}

const batches = new Map();
for (const dir of [citations.directory, claims.directory, 'editorial/pending']) {
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const packet = read(path.join(dir, file));
    const { batch } = packet;
    const pending = dir === 'editorial/pending';
    const desk = batch.startsWith('claims-') ? claims : citations;
    const sources = desk === claims ? claimSources : citationSources;
    if (file !== batch + '.json' || (!pending && dir !== desk.directory) || batches.has(batch)) {
      throw Error('Wrong location or duplicate batch: ' + file);
    }
    // Historical mode diagnoses drift without admitting a stale submission.
    desk.validatePacket('.', packet, sources, new Map(), true);
    batches.set(batch,{packet, sources, pending});
  }
}

const open = [], closed = [], held = [];
for (const [batch, { packet, sources, pending }] of batches) {
  if (pending) held.push(batch);
  for (const { proposal } of packet.rows) {
    const { id, decision, source, flag } = proposal;
    const record = sources.get(id);
    const changed = !record || digest(record) !== source;
    if (decision !== 'flag' && !changed) continue;
    const key = batch + '/' + id;
    const word = (record?.claim ?? record)?.headword ?? 'Missing record';
    const issue = decision === 'flag' ? flag : 'Source changed. Recheck the proposal against current evidence and obtain a fresh independent review.';
    const item = '### ' + word + ' · ' + key + '\n\n';
    if (resolved[key]) {
      closed.push(item + 'Resolved in ' + resolved[key] + '.');
      continue;
    }
    const affected = dependents(id);
    open.push(item + issue + (affected.length ? '\n\nDownstream claims to check include ' + affected.join(', ') + '.' : ''));
  }
}
const report = [
  '# Editorial research backlog',
  'Regenerate with `node scripts/editorial-backlog.mjs --write`. Research fixes and stale copy reviews are deferred to the final pass.',
  'For a held packet, save its original JSON under `editorial/pending/<batch>.json`. Remove that copy when the batch is accepted through normal validation. Pending packets never supply site copy. Record completed fixes by batch and ID in `editorial/resolutions.json`. A downstream link identifies a dependency to check, not a finding of error.',
  'Pending batches outside publication · ' + (held.join(', ') || 'None'),
  '## Open', ...open, '## Resolved', ...closed,
].join('\n\n') + '\n';
if (process.argv.includes('--write')) fs.writeFileSync('editorial/backlog.md', report);
else process.stdout.write(report);
