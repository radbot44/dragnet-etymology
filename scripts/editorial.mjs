#!/usr/bin/env node
// Run from the repository root. No npm install is needed for the copy desk.
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import * as citation from '../src/lib/citationEditorial.mjs';
import * as claim from '../src/lib/claimEditorial.mjs';
import { digest } from '../src/lib/editorialBatch.mjs';

function desk(batch) {
  return typeof batch === 'string' && batch.startsWith('claims-')
    ? { ...claim, kind: 'claim' }
    : { ...citation, kind: 'citation', catalog: citationCatalog };
}

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function save(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}

export function citationCatalog(root) {
  const dir = path.join(root, 'public/ledgers');
  const sources = new Map();
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    for (const c of read(path.join(dir, file)).citations) {
      if (sources.has(c.id)) throw new Error('Duplicate citation ' + c.id);
      sources.set(c.id, c);
    }
  }
  return sources;
}

export function prepare(root, batch, dir) {
  const { kind, catalog, roster } = desk(batch);
  const sources = catalog(root);
  const ids = roster(root, batch);
  const records = ids.map(id => {
    const c = sources.get(id);
    if (!c) throw new Error('Unknown ' + kind + ' ' + id);
    if (kind === 'claim') return {
      ...c, record_url: 'https://dragnet.callahan.here/claims/' + c.claim.slug + '/',
      image_urls: Object.fromEntries(c.evidence.filter(e => e.scan?.hosted_path)
        .map(e => [e.id, 'https://dragnet.callahan.here' + e.scan.hosted_path])),
    };
    return { ...c, record_url: 'https://dragnet.callahan.here/citations/' + c.slug + '/',
      image_url: c.scan.hosted_path ? 'https://dragnet.callahan.here' + c.scan.hosted_path : null };
  });
  const proposals = ids.map(id => ({
    id, source: digest(sources.get(id)), decision: '', changes: {}, ...(kind === 'citation' ? { show_note: false } : {}), flag: '',
  }));
  save(path.join(dir,'sources.json'), records);
  save(path.join(dir,'proposals.json'), { batch, writer: '', proposals });
  return { batch, records: ids.length };
}

export function review(root, dir) {
  const { batch, writer, proposals } = read(path.join(dir,'proposals.json'));
  if (!writer?.trim()) throw new Error('Enter a writer ID before independent review');
  const { catalog, checkProposal, reviewKey, roster } = desk(batch);
  const sources = catalog(root);
  const assigned = new Set(roster(root, batch));
  const reviews = proposals.map(row => {
    if (!assigned.delete(row.id)) throw new Error('Unexpected or repeated proposal ' + row.id);
    checkProposal(row, sources.get(row.id));
    return { id: row.id, digest: reviewKey(batch, writer, row), reviewer: '', verdict: '', findings: '' };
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
  const packet = { job_type: kind + '_editorial', version: 1, batch, writer, rows };
  const sources = catalog(root);
  validatePacket(root, packet, sources, loadEditorial(root, sources));
  const file = path.join(dir, 'editorial__' + batch + '.outbox.json');
  save(file, packet);
  return { file, records: rows.length };
}

export function inspect(root, file, stage = false) {
  if (fs.statSync(file).size > 4 * 1024 * 1024) throw new Error('Oversized editorial packet');
  const packet = read(file);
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
    if (stage) save(target, packet);
  }
  return { kind, batch, destination, exists, edits: rows.filter(r => r.proposal.decision === 'edit').length,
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
