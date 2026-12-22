// Only receipts stripped of operational metadata enter the repository.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { digest, requireThat } from '../src/lib/editorialBatch.mjs';
import * as claims from '../src/lib/claimEditorial.mjs';
import * as citations from '../src/lib/citationEditorial.mjs';

export const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const receiptPath = (root, batch) => path.join(root, 'editorial/receipts', batch + '.json');

export function receiptFor(bytes, packet) {
  const { batch, rows } = packet;
  const ids = decision => rows.filter(r => r.proposal.decision === decision).map(r => r.proposal.id);
  const flagged = ids('flag').sort();
  return { batch, bytes:bytes.length, sha256:sha256(bytes), records:rows.length,
    edits:ids('edit').length, keeps:ids('keep').length, flags:flagged.length, flagged_ids:flagged };
}

export function verifyReceipt(bytes, packet, receipt) {
  const expected = receiptFor(bytes, packet);
  for (const [key, value] of Object.entries(expected)) {
    const actual = receipt[key];
    requireThat(key === 'flagged_ids' ? Array.isArray(actual) && digest([...actual].sort()) === digest(value)
      : actual === value, packet.batch + ': receipt mismatch for ' + key);
  }
  return expected;
}

export function campaign(root) {
  const dir = path.join(root, 'editorial');
  const queues = read(path.join(dir, 'queues.json'));
  const legacy = read(path.join(dir, 'legacy-packets.json'));
  const owners = new Map(), assignments = new Map(), teams = new Set();
  requireThat(queues.length, 'Empty campaign');
  for (const { team, path:lane, batches } of queues) {
    requireThat(/^(claims|citations)\/[a-z0-9-]+$/.test(lane) && !teams.has(lane) && batches.length,
      'Duplicate or empty team ' + lane);
    teams.add(lane);
    for (const batch of batches) {
      requireThat(!owners.has(batch) && !Object.hasOwn(legacy, batch) &&
        batch.startsWith('claims-') === lane.startsWith('claims/'), 'Invalid or duplicate batch ' + batch);
      owners.set(batch, team);
    }
  }
  const expected = [...Object.keys(legacy), ...owners.keys()];
  // Neither dropping a team nor accidentally omitting a roster can release the hold.
  const assigned = fs.readdirSync(path.join(dir, 'assignments')).filter(f => f.endsWith('.json'));
  requireThat(assigned.length === expected.length, 'Campaign and assignment inventory differ');
  for (const batch of expected) {
    const desk = batch.startsWith('claims-') ? claims : citations;
    for (const id of desk.roster(root, batch)) {
      requireThat(!assignments.has(id), 'Overlapping roster ' + id);
      assignments.set(id, batch);
    }
  }
  return { owners, legacy, assignments };
}

export function progress({ owners, legacy }, deliveries) {
  const missing = [], complete = [];
  for (const [batch, team] of owners) {
    const entry = deliveries.get(batch);
    if (!entry?.verified) missing.push({ batch, team, reason:entry ? 'receipt' : 'packet' });
    else complete.push(batch);
  }
  for (const batch of Object.keys(legacy)) {
    if (!deliveries.has(batch)) missing.push({ batch, team:'Historical', reason:'packet' });
  }
  return { ready:!missing.length, complete, total:owners.size, missing };
}

export function checkCampaign(root, packets, roster = campaign(root)) {
  const deliveries = new Map();
  for (const { packet, file, pending } of packets) {
    const { batch } = packet;
    if (Object.hasOwn(roster.legacy, batch)) {
      requireThat(digest(packet) === roster.legacy[batch], 'Changed historical packet ' + batch);
      deliveries.set(batch, { verified:true });
      continue;
    }
    requireThat(roster.owners.has(batch) && packet.version === 2, 'Unassigned packet ' + batch);
    const receipt = receiptPath(root, batch);
    const verified = fs.existsSync(receipt);
    if (verified) {
      const saved = read(receipt);
      const expected = verifyReceipt(fs.readFileSync(file), packet, saved);
      requireThat(Object.keys(saved).length === Object.keys(expected).length, 'Private receipt fields in ' + batch);
    }
    deliveries.set(batch, { verified, pending });
  }
  const state = progress(roster, deliveries);
  if (!state.ready) {
    for (const [batch, entry] of deliveries) {
      requireThat(entry.pending !== false, 'Campaign batch published during hold: ' + batch);
    }
  }
  return state;
}

// Use the complete roster, including absent waves. A claim desk may flag a
// linked witness in another case, so cross-case evidence joins their holds.
export function wordCoverage({ assignments }, state, sources, claimSources) {
  const words = new Map(), outstanding = new Set(state.missing.map(m => m.batch));
  for (const id of assignments.keys()) {
    requireThat(sources.has(id), 'Cannot locate assigned record ' + id);
  }
  for (const [id, { record }] of sources) {
    const slug = record.case_slug;
    requireThat(typeof slug === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(slug), 'Missing or invalid case slug for ' + id);
    if (!words.has(slug)) words.set(slug, { slug, records:[], linked:new Set() });
    words.get(slug).records.push(id);
  }
  for (const [id, { evidence }] of claimSources) {
    const slug = sources.get(id).record.case_slug;
    for (const ref of evidence) {
      const other = sources.get(ref.id)?.record.case_slug;
      if (!other || other === slug) continue;
      words.get(slug).linked.add(other);
      words.get(other).linked.add(slug);
    }
  }
  return Object.fromEntries([...words.values()].map(({ slug, records }) => {
    const group = new Set([slug]), batches = new Set(), unassigned = [];
    for (const name of group) {
      const word = words.get(name);
      for (const other of word.linked) group.add(other);
      for (const id of word.records) {
        const batch = assignments.get(id);
        if (batch) batches.add(batch);
        else unassigned.push(id);
      }
    }
    const required = [...batches].sort();
    const missing = required.filter(b => outstanding.has(b));
    return [slug, { required, missing, unassigned, records:records.length,
      ready:!missing.length && !unassigned.length }];
  }));
}

export function requireWord(words, slug) {
  const word = words[slug];
  requireThat(word?.ready, 'Corrections locked for ' + slug + '. Outstanding waves or records: ' +
    (word ? [...word.missing, ...word.unassigned].join(', ') : 'unknown word'));
}

export function requireComplete(state) {
  requireThat(state.ready, 'Corrections locked. Outstanding waves: ' + state.missing.map(m => m.batch).join(', '));
}

export function loadDesk(root) {
  const load = name => read(path.join(root, name));
  const claimSources = claims.catalog(root), citationSources = citations.catalog(root);
  const packets = [], batches = new Map();
  for (const dir of [citations.directory, claims.directory, 'editorial/pending']) {
    if (!fs.existsSync(path.join(root, dir))) continue;
    for (const file of fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.json')).sort()) {
      const packet = load(path.join(dir, file));
      const { batch } = packet;
      const pending = dir === 'editorial/pending';
      const desk = batch.startsWith('claims-') ? claims : citations;
      requireThat(file === batch + '.json' && (pending || dir === desk.directory),
        'Wrong batch location: ' + file);
      // A merged outbox PR may precede removal of its identical pending copy.
      if (batches.has(batch)) {
        requireThat(pending && batches.get(batch) === digest(packet), 'Conflicting batch: ' + file);
        continue;
      }
      desk.validatePacket(root, packet, desk === claims ? claimSources : citationSources, new Map(), true);
      batches.set(batch, digest(packet));
      packets.push({ packet, pending, file:path.join(root, dir, file) });
    }
  }
  return { packets, claimSources, citationSources, legacy:load('editorial/legacy-issues.json'),
    resolved:load('editorial/resolutions.json') };
}
