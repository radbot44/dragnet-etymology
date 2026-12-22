// Build private implementation queues from the complete frozen word handoffs.
// Report IDs belong only in the ignored campaign workspace.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { plan } from './corrections.mjs';
import { ownership, wordKit, unpack } from './correction-words.mjs';
import { read } from './editorial-campaign.mjs';
import { requireThat } from '../src/lib/editorialBatch.mjs';

const [base, dest] = process.argv.slice(2);
if (!base || !dest) throw Error('Usage: node scripts/prepare-implementation.mjs CAMPAIGN OUTPUT');
const load = file => read(path.join(base, file));
const hash = s => createHash('sha256').update(s.replaceAll('\r\n', '\n')).digest('hex');
const desk = path.join(base, 'desk');
const owners = ownership({ ...load('prior.json'), ...load('assignments.json') });
const report = plan(desk);
requireThat(report.state.ready, 'Incomplete audit waves');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const index = load('report-index.json');
const pending = new Map(index.map(f => [f.slug, f]));
requireThat(pending.size === index.length && new Set(index.map(f => f.file)).size === index.length,
  'Duplicate report or file');
const words = [];
const dir = path.join(base, 'return-check');
for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.ndjson')).sort()) {
  for (const line of fs.readFileSync(path.join(dir, name), 'utf8').trim().split('\n')) {
    const { slug, team, body } = JSON.parse(line);
    const ref = pending.get(slug);
    requireThat(ref?.file && ref.team === team && owners.get(slug) === team &&
      ref.size === Buffer.byteLength(body), 'Unexpected or truncated report ' + slug);
    pending.delete(slug);
    const kit = wordKit(desk, report, owners, slug);
    const result = JSON.parse(body);
    unpack(kit, result);
    const ids = result.findings.filter(f => f.outcome === 'correct').map(f => f.target);
    if (!ids.length) continue;
    const sources = {};
    for (const file of Object.keys(kit.sources)) {
      requireThat(file !== 'slip', 'Standalone slip ' + slug);
      const raw = fs.readFileSync(path.join(desk, file), 'utf8');
      sources[file] = hash(raw);
      requireThat(hash(fs.readFileSync(file, 'utf8')) === sources[file], 'Changed source ' + file);
    }
    words.push({ slug, report:ref.file, sha256:hash(body.trim()), ids, sources });
  }
}
requireThat(!pending.size && words.length, 'Missing reports');
execFileSync('git', ['diff', '--quiet', 'HEAD', '--', ...words.flatMap(w => Object.keys(w.sources))]);
const queues = ['gemini-a','gemini-b'].map(team => ({team, revision, count:0, words:[]}));
for (const word of words.sort((a,b) => b.ids.length-a.ids.length || a.slug.localeCompare(b.slug))) {
  const q = queues[0].count <= queues[1].count ? queues[0] : queues[1];
  q.words.push(word);
  q.count += word.ids.length;
}
fs.mkdirSync(dest, {recursive:true});
for (const q of queues) {
  q.words.reverse();
  fs.writeFileSync(path.join(dest, q.team+'.json'), JSON.stringify(q)+'\n', {flag:'wx'});
  console.log(q.team, q.words.length, 'words,', q.count, 'corrections, first', q.words[0].slug);
}
