// Research stays untouched. Aggregate signed proposals, including held packets,
// by the record to repair, even when another desk reported the problem first.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect } from './editorial.mjs';
import { loadDesk } from './editorial-campaign.mjs';
export { loadDesk };
import { digest, priority, relationshipIssues, requireThat, prose } from '../src/lib/editorialBatch.mjs';

export function dependencyIndex(claimSources) {
  const references = new Map();
  for (const [id, { evidence }] of claimSources) {
    for (const source of evidence) {
      if (!references.has(source.id)) references.set(source.id, new Set());
      references.get(source.id).add(id);
    }
  }
  return function dependents(id) {
    const found = new Set([id]);
    for (const ref of found) {
      for (const child of references.get(ref) ?? []) found.add(child);
    }
    found.delete(id);
    return [...found].sort();
  };
}

export function reconcile({ packets, claimSources, citationSources, legacy = {}, resolved = {}, advisories = [] }) {
  const groups = new Map(), held = [], closed = [];
  const dependents = dependencyIndex(claimSources);
  function report(finding) {
    if (!groups.has(finding.target)) groups.set(finding.target, []);
    groups.get(finding.target).push(finding);
  }
  for (const finding of advisories) report(finding);
  for (const { packet, pending } of packets) {
    const { batch, version, rows } = packet;
    if (pending) held.push(batch);
    for (const { proposal, review } of rows) {
      const { id, source, decision, flag } = proposal;
      const record = claimSources.get(id) ?? citationSources.get(id);
      const key = batch + '/' + id;
      // Original per-row resolutions only cover the legacy escalation.
      const findings = [];
      if (version === 1 && decision === 'flag' && resolved[key]) {
        closed.push({ key, resolution: resolved[key] });
      } else {
        const issues = version === 1 ? legacy[key] ?? [] : proposal.issues;
        requireThat(decision !== 'flag' || issues.length, 'Unclassified flag ' + key);
        for (const issue of issues) {
          const { target, category } = issue;
          requireThat(Object.hasOwn(priority, category) &&
            (target === id || /^CERT-\d+-\d+[a-z]?$/i.test(target)), 'Invalid issue at ' + key);
          const detail = issue.detail ?? flag;
          prose(detail, 700, key + ' issue detail', false);
          findings.push({ target, category, detail, priority: priority[category] });
        }
      }
      if (record?.claim) {
        for (const gap of relationshipIssues(record.claim)) {
          if (!findings.some(f => f.category === gap.category && f.target === id)) {
            findings.push({ ...gap, priority: priority.relationship });
          }
        }
      }
      if (decision !== 'flag' && (!record || digest(record) !== source)) {
        findings.push({ target:id, category:'stale', priority:1,
          detail:'Source changed. Recheck the copy and obtain a fresh independent review.' });
      }
      for (const finding of findings) {
        report({ ...finding, key, decision, review: review.digest });
      }
    }
  }

  const open = [];
  for (const [target, reports] of groups) {
    reports.sort((a,b) => a.key.localeCompare(b.key) || a.category.localeCompare(b.category));
    // Bind resolution to the exact set of findings. A later report reopens the task.
    const resolutionKey = target + '/' + digest(reports);
    if (resolved[resolutionKey]) {
      closed.push({ key:resolutionKey, resolution:resolved[resolutionKey] });
      continue;
    }
    const record = claimSources.get(target) ?? citationSources.get(target);
    open.push({ target, headword:(record?.claim ?? record)?.headword ?? 'Missing record',
      priority:Math.min(...reports.map(r => r.priority)), reports, downstream:dependents(target), resolutionKey });
  }
  open.sort((a,b) => a.priority - b.priority || a.target.localeCompare(b.target));
  closed.sort((a,b) => a.key.localeCompare(b.key));
  return { open, closed, held:held.sort() };
}

// The research desk collects checked packets separately from site ingestion.
export function hold(root, file, bytes = fs.readFileSync(file)) {
  const { batch, exists } = inspect(root, file, false, bytes);
  if (exists) return 'published';
  requireThat(JSON.parse(bytes).version === 2, 'New submissions must use version 2');
  const dest = path.join(root, 'editorial/pending', batch + '.json');
  if (fs.existsSync(dest)) {
    requireThat(bytes.equals(fs.readFileSync(dest)), 'Different pending delivery for ' + batch);
    return 'unchanged';
  }
  fs.mkdirSync(path.dirname(dest), { recursive:true });
  fs.writeFileSync(dest, bytes, { flag:'wx' });
  return 'held';
}

export function backlog(root) {
  return reconcile(loadDesk(root));
}

export function render({ open, closed, held }) {
  const lines = [
    '# Editorial research backlog',
    'Regenerate with `node scripts/editorial-backlog.mjs --write`. Use `--json` for exact resolution keys. See [the issue rules](../docs/editorial-issues.md). Pending packets never supply site copy. Use the [correction desk](../docs/editorial-workflow.md) to check the campaign hold and route findings before any repair.',
    'Held outside publication · ' + (held.join(', ') || 'None'),
    'Each record has one repair task. Downstream claims need rechecking after repair. Reports are leads for review and do not by themselves invalidate the research.',
    '## Open',
  ];
  for (const item of open) {
    lines.push('### P' + item.priority + ' · ' + item.headword + ' · ' + item.target);
    const details = new Map();
    for (const { key, category, detail } of item.reports) {
      if (!details.has(detail)) details.set(detail, []);
      details.get(detail).push(category + ' · ' + key);
    }
    for (const [detail, origins] of details) lines.push(origins.join(' / ') + '\n\n' + detail);
    if (item.downstream.length) lines.push('Recheck ' + item.downstream.join(', ') + '.');
  }
  lines.push('## Resolved', ...closed.map(r => r.key + ' · ' + r.resolution));
  return lines.join('\n\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2).filter(arg => !['--write', '--json'].includes(arg));
  if (args.length) {
    requireThat(args[0] === '--hold' && args.length > 1, 'Usage: [--hold FILE ...] [--write] [--json]');
    for (const file of args.slice(1)) console.error(file, hold('.', file));
  }
  const result = backlog('.');
  if (process.argv.includes('--write')) fs.writeFileSync('editorial/backlog.md', render(result));
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else if (!process.argv.includes('--write')) process.stdout.write(render(result));
}
