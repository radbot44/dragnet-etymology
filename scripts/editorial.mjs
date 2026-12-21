#!/usr/bin/env node
// Run from the repository root. No npm install is needed for the copy desk.
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import * as citation from '../src/lib/citationEditorial.mjs';
import * as claim from '../src/lib/claimEditorial.mjs';
import { digest, relationshipIssues, priority } from '../src/lib/editorialBatch.mjs';
import { checkCampaign, loadDesk, requireComplete, verifyReceipt, receiptPath } from './editorial-campaign.mjs';
import { missingEvidence } from '../src/lib/evidenceMentions.mjs';

function desk(batch) {
  return typeof batch === 'string' && batch.startsWith('claims-')
    ? { ...claim, kind: 'claim' }
    : { ...citation, kind: 'citation' };
}

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function save(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}

export { catalog as citationCatalog } from '../src/lib/citationEditorial.mjs';

export function prepare(root, batch, dir) {
  const { kind, catalog, roster } = desk(batch);
  const sources = catalog(root);
  const ids = roster(root, batch);
  const records = ids.map(id => {
    const c = sources.get(id);
    if (!c) throw new Error('Unknown ' + kind + ' ' + id);
    if (kind === 'claim') return {
      ...c, missing_evidence: missingEvidence(c.claim),
      record_url: 'https://dragnet.callahan.here/claims/' + c.claim.slug + '/',
      image_urls: Object.fromEntries(c.evidence.filter(e => e.scan?.hosted_path)
        .map(e => [e.id, 'https://dragnet.callahan.here' + e.scan.hosted_path])),
    };
    return { ...c, record_url: 'https://dragnet.callahan.here/citations/' + c.slug + '/',
      image_url: c.scan.hosted_path ? 'https://dragnet.callahan.here' + c.scan.hosted_path : null };
  });
  const proposals = ids.map(id => {
    const source = sources.get(id);
    const issues = kind === 'claim' ? relationshipIssues(source.claim) : [];
    return { id, source: digest(source), decision: issues.length ? 'flag' : '', changes: {},
      ...(kind === 'citation' ? { show_note: false } : {}), flag: issues[0]?.detail ?? '', issues };
  });
  save(path.join(dir,'sources.json'), records);
  save(path.join(dir,'proposals.json'), { batch, writer: '', proposals });
  return { batch, records: ids.length, missingLinks: proposals.filter(p => p.issues.length).map(p => p.id) };
}

export function review(root, dir) {
  const { batch, writer, proposals } = read(path.join(dir,'proposals.json'));
  if (!writer?.trim()) throw new Error('Enter a writer ID before independent review');
  const { catalog, validateRow, roster } = desk(batch);
  const sources = catalog(root);
  const assigned = new Set(roster(root, batch));
  const reviews = proposals.map(row => {
    if (!assigned.delete(row.id)) throw new Error('Unexpected or repeated proposal ' + row.id);
    const key = validateRow(batch, writer, row, sources.get(row.id));
    return { id: row.id, digest: key, reviewer: '', verdict: '', findings: '' };
  });
  if (assigned.size) throw new Error('Missing proposals for ' + [...assigned].join(', '));
  save(path.join(dir,'reviews.json'), reviews);
  return { batch, reviews: reviews.length };
}

export function pack(root, dir) {
  const { batch, writer, proposals } = read(path.join(dir,'proposals.json'));
  const reviews = read(path.join(dir,'reviews.json'));
  const byId = new Map(reviews.map(r => [r.id, r]));
  if (byId.size !== reviews.length || reviews.length !== proposals.length) throw new Error('Review roster mismatch');
  const rows = proposals.map(proposal => ({ proposal, review: byId.get(proposal.id) }));
  const { kind, catalog, validatePacket, loadEditorial } = desk(batch);
  const packet = { job_type: kind + '_editorial', version: 2, batch, writer, rows };
  const sources = catalog(root);
  validatePacket(root, packet, sources, loadEditorial(root, sources));
  const file = path.join(dir, 'editorial__' + batch + '.outbox.json');
  save(file, packet);
  return { file, records: rows.length };
}

export function inspect(root, file, stage = false, bytes = fs.readFileSync(file)) {
  if (bytes.length > 4 * 1024 * 1024) throw new Error('Oversized editorial packet');
  const packet = JSON.parse(bytes);
  const { batch, rows } = packet;
  const { kind, catalog, roster, directory, loadEditorial, validatePacket } = desk(batch);
  roster(root, batch);
  if (path.basename(file) !== 'editorial__' + batch + '.outbox.json') throw new Error('Editorial filename mismatch');
  const destination = directory + '/' + batch + '.json';
  const target = path.join(root, destination);
  const sources = catalog(root);
  const prior = loadEditorial(root, sources);
  const exists = fs.existsSync(target);
  if (exists) {
    if (digest(read(target)) !== digest(packet)) throw new Error('Batch already exists with different data');
  } else {
    validatePacket(root, packet, sources, prior);
    if (stage) {
      if (fs.existsSync(path.join(root, 'editorial/queues.json'))) {
        requireComplete(checkCampaign(root, loadDesk(root).packets));
        if (packet.version === 2) verifyReceipt(bytes, packet, read(receiptPath(root, batch)));
      }
      fs.mkdirSync(path.dirname(target), { recursive:true });
      fs.writeFileSync(target, bytes, { flag:'wx' });
    }
  }
  return { kind, batch, destination, exists, edits: rows.filter(r => r.proposal.decision === 'edit').length,
    issues: rows.flatMap(({proposal}) => (proposal.issues ?? []).map(({target,category}) =>
      ({id:proposal.id, target, category, priority:priority[category]}))),
    flags: rows.filter(r => r.proposal.decision === 'flag').map(r => r.proposal.id), records: rows.length };
}

export function run() {
  const [cmd, arg, dir] = process.argv.slice(2);
  const root = process.cwd();
  try {
    if (!arg || !['prepare','review','pack','check','stage'].includes(cmd)) throw new Error(
      'Usage: prepare BATCH DIR | review DIR | pack DIR | check FILE | stage FILE');
    const result = cmd === 'prepare' ? prepare(root, arg, dir) :
      cmd === 'review' ? review(root, arg) : cmd === 'pack' ? pack(root, arg) :
      inspect(root, arg, cmd === 'stage');
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
