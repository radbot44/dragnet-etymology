#!/usr/bin/env node
// Private editorial operations. No command here edits a published record.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, requireThat } from '../src/lib/editorialBatch.mjs';
import { loadDesk, hold } from './editorial-backlog.mjs';
import { campaign, checkCampaign, read, receiptPath, requireWord, verifyReceipt, wordCoverage } from './editorial-campaign.mjs';
import { blankDecision, buildTasks, historicalFindings, instructions, sourceIndex, validateDecision, validateReview } from './correction-queues.mjs';

function save(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive:true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag:'wx' });
}

export function collect(root, file, receipt) {
  const bytes = fs.readFileSync(file), packet = JSON.parse(bytes);
  const { batch } = packet;
  requireThat(campaign(root).owners.has(batch), 'Delivery outside this campaign');
  const clean = verifyReceipt(bytes, packet, receipt);
  const dest = receiptPath(root, batch);
  if (fs.existsSync(dest)) requireThat(digest(read(dest)) === digest(clean), 'Conflicting receipt ' + batch);
  const result = hold(root, file, bytes);
  const dir = result === 'published' ? 'src/data/' + (batch.startsWith('claims-') ? 'claim' : 'citation') + '-editorial'
    : 'editorial/pending';
  requireThat(fs.readFileSync(path.join(root, dir, batch + '.json')).equals(bytes), 'Held bytes differ ' + batch);
  if (!fs.existsSync(dest)) save(dest, clean);
  return { batch, result, records:clean.records };
}

export function plan(root) {
  const desk = loadDesk(root);
  const roster = campaign(root);
  const state = checkCampaign(root, desk.packets, roster);
  const config = path.join(root, 'editorial/corrections');
  const routing = read(path.join(config, 'routing.json'));
  const sources = sourceIndex(root, desk);
  const words = wordCoverage(roster, state, sources, desk.claimSources);
  desk.advisories = historicalFindings(root, desk.claimSources);
  // Bare resolution strings are historical. New decisions require two people
  // and a matching task snapshot, even if a row was manually marked resolved.
  desk.resolved = Object.fromEntries(Object.entries(desk.resolved).filter(([key]) =>
    key.includes('/') && key.split('/')[1].match(/^(CLM|CERT)-/)));
  const tasks = buildTasks(desk, sources, routing);
  for (const task of tasks) {
    task.slug = sources.get(task.targets[0])?.record.case_slug;
    requireThat(task.slug && task.targets.every(id => sources.get(id)?.record.case_slug === task.slug),
      'Cannot establish word ownership for ' + task.id);
    task.ready = words[task.slug].ready;
  }
  const byId = new Map(tasks.map(t => [t.id, t]));
  const archived = [];
  const dir = path.join(config, 'decisions');
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json')).sort()) {
      const record = read(path.join(dir, name));
      requireThat(name === digest(record) + '.json', 'Altered adjudication ' + name);
      const { decision, review } = record;
      const task = byId.get(decision.id);
      if (!task || decision.snapshot !== task.snapshot) {
        archived.push(name);
        continue;
      }
      requireWord(words, task.slug);
      const status = validateReview(task, decision, review);
      requireThat(!task.status, 'Conflicting adjudications ' + task.id);
      task.status = status;
    }
  }
  const queues = Object.fromEntries(Object.keys(instructions).map(q => [q, tasks.filter(t => t.queue === q)]));
  return { state, words, queues, archived };
}

export function summary({ state, words, queues, archived }) {
  const lines = [
    '# Correction desk',
    state.ready ? 'All waves accounted for. Independent review can begin.' :
      'Publication held. Only words with complete coverage may enter correction review.',
    Object.values(words).filter(w => w.ready).length + ' of ' + Object.keys(words).length + ' words covered.',
    state.complete.length + ' of ' + state.total + ' campaign waves verified.',
    'Outstanding: ' + (state.missing.map(m => m.batch + ' (' + m.reason + ')').join(', ') || 'None'),
    'Prior adjudications outside the current snapshot: ' + archived.length,
  ];
  for (const [queue, tasks] of Object.entries(queues)) {
    lines.push('## ' + queue + ' · ' + tasks.length, instructions[queue]);
    lines.push(tasks.map(t => '- P' + t.priority + ' · ' + t.headword + ' · ' + t.id + ' · ' +
      t.findings.reduce((n,g) => n + g.reports.length, 0) + ' reports · ' + t.downstream.length +
      ' dependent claims · ' + (t.status ?? (t.ready ? 'open' : 'locked'))).join('\n'));
  }
  return lines.join('\n\n') + '\n';
}

export function execute(root, args) {
  const [cmd = 'status', arg, file] = args;
  if (cmd === 'collect' && args.length === 3) return collect(root, arg, read(file));
  const report = plan(root);
  const { state, words, queues } = report;
  if (cmd === 'status' && args.length <= 1) return { ...state,
    words:{ ready:Object.values(words).filter(w => w.ready).length, total:Object.keys(words).length },
    counts:Object.fromEntries(Object.entries(queues).map(([k,v]) => [k,v.length])) };
  if (cmd === 'words' && args.length === 1) return words;
  if (cmd === 'report' && args.length <= 1) return summary(report);
  if (cmd === 'json' && args.length <= 1) return report;
  const tasks = Object.values(queues).flat();
  const find = id => {
    const task = tasks.find(t => t.id === id);
    requireThat(task, 'Unknown or retired task ' + id);
    requireWord(words, task.slug);
    return task;
  };
  if (cmd === 'export' && args.length === 3) {
    const task = find(arg);
    requireThat(!task.status, 'This snapshot already has an adjudication');
    requireThat(!fs.existsSync(file), 'Use a new work directory');
    if (task.queue === 'reinvestigation') {
      const records = loadDesk(root).citationSources;
      const witnesses = task.targets.filter(id => records.has(id)).map(id => {
        const c = records.get(id);
        return { id, scan:c.scan?.hosted_path, original:c.source_url };
      });
      save(path.join(file, 'blind/witnesses.json'), witnesses);
    }
    save(path.join(file, 'adjudication/task.json'), { ...task, instructions:instructions[task.queue] });
    save(path.join(file, 'adjudication/decision.json'), blankDecision(task));
    return { id:task.id, queue:task.queue };
  }
  if (['review','record'].includes(cmd) && args.length === 3) {
    const decision = read(arg), task = find(decision.id);
    const key = validateDecision(task, decision);
    if (cmd === 'review') {
      save(file, { digest:key, reviewer:'', verdict:'', findings:'' });
      return { digest:key };
    }
    const review = read(file);
    const status = validateReview(task, decision, review);
    const record = { decision, review };
    const dest = path.join(root, 'editorial/corrections/decisions', digest(record) + '.json');
    if (!fs.existsSync(dest)) {
      requireThat(!task.status, 'Existing decision requires a new investigation or changed evidence');
      save(dest, record);
    }
    return { id:task.id, status };
  }
  throw new Error('Use status, words, report, json, collect PACKET RECEIPT, export ID DIR, review DECISION FILE or record DECISION REVIEW');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = execute('.', process.argv.slice(2));
    process.stdout.write(typeof result === 'string' ? result : JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
