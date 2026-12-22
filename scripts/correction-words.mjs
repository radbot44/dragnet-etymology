// Private word handoffs. A return produces candidate decisions for the
// existing independent review workflow. It cannot record or publish them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, fields, requireThat } from '../src/lib/editorialBatch.mjs';
import { publishedSlipPacks } from '../src/lib/editorialSources.mjs';
import { read, requireWord } from './editorial-campaign.mjs';
import { validateDecision } from './correction-queues.mjs';
import { plan } from './corrections.mjs';

export function ownership(teams) {
  const result = new Map();
  for (const [team, slugs] of Object.entries(teams)) {
    requireThat(/^[a-z][a-z0-9-]*$/.test(team) && Array.isArray(slugs) && slugs.length, 'Invalid team ' + team);
    for (const slug of slugs) {
      requireThat(typeof slug === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(slug), 'Invalid word');
      requireThat(!result.has(slug), 'Duplicate word assignment ' + slug);
      result.set(slug, team);
    }
  }
  return result;
}

function materials(root, slug) {
  const files = {};
  for (const name of ['public/ledgers/' + slug + '.json', 'public/claims/' + slug + '.json',
    'src/content/cases/' + slug + '.md', 'src/content/articles/' + slug + '.md']) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) files[name] = name.endsWith('.json') ? read(file) :
      fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  }
  if (!files['public/ledgers/' + slug + '.json']) {
    for (const { entries } of publishedSlipPacks(root)) {
      const entry = entries.find(e => e.slug === slug);
      if (entry) files.slip = entry;
    }
    requireThat(files.slip, 'No source for ' + slug);
  }
  return files;
}

export function wordKit(root, report, owners, slug) {
  const team = owners.get(slug);
  requireThat(team, 'Unassigned word');
  requireWord(report.words, slug);
  const tasks = Object.values(report.queues).flat().filter(t => t.slug === slug);
  requireThat(tasks.length && tasks.every(t => t.queue !== 'reinvestigation' && !t.status),
    'Use blind or previously adjudicated workflow for ' + slug);
  const sources = materials(root, slug);
  const targets = tasks.map(t => ({
    target:t.id, queue:t.queue, priority:t.priority, downstream:t.downstream,
    reports:t.findings.flatMap(g => g.reports.map(({ key, category, detail }) => ({
      origin:key, category, detail, review:t.origins[key]?.findings
    })))
  }));
  const snapshot = digest([team, slug, report.words[slug], sources, tasks.map(t => t.snapshot)]);
  const assignment = { team, slug, snapshot, waves:report.words[slug].required,
    scanBase:'https://dragnet.callahan.here', sources:slug + '.sources.json', targets };
  return { assignment, sources, tasks };
}

export function unpack(kit, result) {
  fields(result, ['team','slug','snapshot','investigator','findings'], 'word return');
  const { team, slug, snapshot, investigator, findings } = result;
  requireThat(team === kit.assignment.team && slug === kit.assignment.slug &&
    snapshot === kit.assignment.snapshot, 'Stale or misassigned word return');
  requireThat(Array.isArray(findings) && findings.length === kit.tasks.length, 'Incomplete word return');
  const tasks = new Map(kit.tasks.map(t => [t.id,t]));
  return findings.map(row => {
    fields(row, ['target','outcome','rationale','evidence','impact'], 'finding');
    const { target, outcome, rationale, evidence, impact } = row;
    const task = tasks.get(target);
    requireThat(task, 'Duplicate or unexpected target ' + target);
    tasks.delete(target);
    const decision = { id:target, snapshot:task.snapshot, investigator, evidence, impact,
      findings:[{ target, outcome, rationale }] };
    validateDecision(task, decision);
    return decision;
  });
}

function write(dir, name, text) {
  fs.mkdirSync(dir, { recursive:true });
  fs.writeFileSync(path.join(dir,name), typeof text === 'string' ? text : JSON.stringify(text) + '\n', { flag:'wx' });
}

export function run(root, [cmd, file, dest, ...extra]) {
  const owners = ownership(read(path.join(root, 'editorial/corrections/teams.json')));
  const report = plan(root);
  if (cmd === 'prepare' && file && !dest) {
    requireThat(!fs.existsSync(file), 'Use a fresh destination');
    const kits = Array.from(owners.keys(), slug => wordKit(root, report, owners, slug));
    const guide = fs.readFileSync(path.join(root, 'docs/word-correction-handoff.md'), 'utf8');
    for (const team of new Set(owners.values())) {
      const dir = path.join(file, team);
      const entries = [];
      for (const { assignment, sources } of kits.filter(k => k.assignment.team === team)) {
        const { slug, targets } = assignment;
        for (const [name, value] of [['task', assignment], ['sources', sources]]) {
          const filename = slug + '.' + name + '.json';
          // Stay below Governance's read limit. Split large source sets before distributing.
          requireThat(JSON.stringify(value).length < 249999, filename + ' exceeds the handoff size limit');
          write(dir, filename, value);
        }
        entries.push('- ' + slug + '.task.json (' + targets.length + ' targets)');
      }
      write(dir, 'START.md', ['# ' + team + ' assignments', '', ...entries, '', guide].join('\n'));
      write(path.join(dir, 'returns'), 'README.txt', 'Place one checked proposal per word here as <slug>.return.json. Preserve prior submissions.\n');
    }
    return kits.map(({assignment:a}) => ({team:a.team, slug:a.slug, targets:a.targets.length,
      priorityOne:a.targets.filter(t => t.priority === 1).length}));
  }
  if (cmd === 'unpack' && file && dest && !extra.length) {
    const result = read(file);
    const decisions = unpack(wordKit(root, report, owners, result.slug), result);
    requireThat(!fs.existsSync(dest), 'Use a fresh destination');
    for (const decision of decisions) write(dest, decision.id + '.json', decision);
    return { slug:result.slug, reviewRequired:decisions.length };
  }
  throw new Error('Use prepare NEW_DIR or unpack RETURN.json NEW_DIR');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(run('.', process.argv.slice(2)), null, 2)); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
