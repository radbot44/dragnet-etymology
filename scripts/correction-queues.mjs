import fs from 'node:fs';
import path from 'node:path';
import { digest, fields, prose, requireThat } from '../src/lib/editorialBatch.mjs';
import { actorKey, reviewIssues } from '../src/lib/reviewPolicy.mjs';
import { readScanManifest, scanFingerprint } from '../src/lib/scan-fingerprints.mjs';
import { dependencyIndex, reconcile } from './editorial-backlog.mjs';

export const instructions = {
  mechanical: 'Check the original page and locator. Limit changes to the plate, highlight or confirmed page/column. Escalate any doubt about wording, date, source or meaning.',
  scholarly: 'Independently transcribe the relevant lines and verify dates, provenance, evidence links and inference. Explain any disagreement. Recheck dependent claims and reader copy.',
  reinvestigation: 'Assign a fresh investigator. Freeze blind readings before seeing prior findings. Check alternative witnesses, counterexamples, transmission and search limits. Obtain separate adjudication.',
};

export function sourceIndex(root, { citationSources, claimSources }) {
  const dir = path.join(root, 'public'), manifest = readScanManifest(dir), cache = new Map();
  const sources = new Map();
  for (const [id, record] of citationSources) {
    const scan = record.scan?.hosted_path;
    const sha = scan ? scanFingerprint(scan, dir, cache, manifest) : null;
    sources.set(id, { record, sha, fingerprint:digest([record, sha]) });
  }
  // Follow the complete premise graph. A set also handles reciprocal cross-references.
  for (const [id, { claim }] of claimSources) {
    const refs = new Set([id]), material = [];
    for (const ref of refs) {
      const linked = claimSources.get(ref);
      if (linked) {
        material.push(digest(linked.claim));
        for (const e of linked.evidence) {
          if (e.id.startsWith('CLM-') && !claimSources.has(e.id)) material.push(digest(e));
          else refs.add(e.id);
        }
      } else material.push(sources.get(ref)?.fingerprint ?? null);
    }
    sources.set(id, { record:claim, fingerprint:digest(material) });
  }
  return sources;
}

// Intake includes historical exceptions even if the copy desk kept that row.
// An old review is never silently converted into a current endorsement.
export function historicalFindings(root, claimSources) {
  const file = path.join(root, 'scripts/legacy-review-digests.json');
  if (!fs.existsSync(file)) return [];
  const frozen = JSON.parse(fs.readFileSync(file, 'utf8'));
  const findings = [];
  for (const [target, { claim }] of claimSources) {
    for (const r of claim.reviews ?? []) {
      if (!Object.hasOwn(frozen, r.review_id)) continue;
      const reasons = reviewIssues(claim, r);
      findings.push({ target, category:'review', priority:1, key:r.review_id, review:frozen[r.review_id],
        detail:reasons.join(', ') || 'Historical snapshot mismatch. Reassess the current evidence.' });
    }
  }
  return findings;
}

// Metadata includes disputed editions and dates. Only a scoped locator
// classification for this exact set of reports can enter the mechanical desk.
export function classify(item, source, locators) {
  if (!source || !item.target.startsWith('CERT-') || source.sha?.startsWith('missing:')) return 'scholarly';
  const locator = locators[item.resolutionKey];
  if (item.reports.every(r => r.category === 'crop' || (r.category === 'metadata' && locator))
    && (source.sha || item.reports.every(r => r.category === 'metadata'))) return 'mechanical';
  return 'scholarly';
}

export function buildTasks(desk, sources, routing) {
  fields(routing, ['reinvestigations', 'locators'], 'routing');
  const { reinvestigations, locators } = routing;
  for (const [key, reason] of Object.entries(locators)) {
    requireThat(/^CERT-\d+-\d+[a-z]?\/[a-f0-9]{64}$/.test(key), 'Invalid locator scope ' + key);
    prose(reason, 700, 'Locator rationale', false);
  }
  const { open } = reconcile(desk);
  const reviews = new Map();
  for (const { packet } of desk.packets) {
    for (const { proposal, review } of packet.rows) {
      reviews.set(packet.batch + '/' + proposal.id, { writer:packet.writer, flag:proposal.flag,
        reviewer:review.reviewer, findings:review.findings });
    }
  }
  const dependents = dependencyIndex(desk.claimSources);
  const cases = new Map();
  for (const [slug, reason] of Object.entries(reinvestigations)) {
    prose(reason, 700, 'Investigation rationale', false);
    const targets = [...sources].filter(([, s]) => s.record.case_slug === slug).map(([id]) => id).sort();
    requireThat(/^[a-z0-9-]+$/.test(slug) && targets.length, 'Unknown investigation ' + slug);
    cases.set(slug, { id:slug, queue:'reinvestigation', targets, priority:1, reason, findings:[] });
  }

  const work = [...cases.values()];
  for (const item of open) {
    const source = sources.get(item.target);
    const group = cases.get(source?.record.case_slug);
    if (group) {
      group.findings.push(item);
      continue;
    }
    const queue = classify(item, source, locators);
    work.push({ id:item.target, queue, targets:[item.target], priority:item.priority,
      reason:queue === 'mechanical' ? locators[item.resolutionKey] ?? 'Plate only' : 'Evidence review',
      findings:[item] });
  }
  for (const task of work) {
    const keys = new Set(task.findings.flatMap(item => item.reports.map(r => r.key)));
    task.origins = Object.fromEntries([...keys].filter(key => reviews.has(key)).sort().map(k => [k, reviews.get(k)]));
    if (task.queue === 'reinvestigation') {
      task.priorAuthors = [...new Set(task.targets.flatMap(id =>
        (sources.get(id).record.revision_history ?? []).map(r => r.author)).filter(Boolean))].sort();
    }
    const touched = new Set(task.targets);
    const downstream = new Set(task.targets.flatMap(dependents));
    task.downstream = [...downstream].filter(id => !touched.has(id)).sort();
    task.headword = sources.get(task.targets[0])?.record.headword ?? 'Missing source';
    // Reopen on changed source, scan, dependency, route or reviewed issue.
    const affected = [...task.targets, ...task.downstream];
    task.snapshot = digest([task, affected.map(id => sources.get(id)?.fingerprint ?? null)]);
  }
  return work.sort((a,b) => a.priority - b.priority || a.id.localeCompare(b.id));
}

export function blankDecision(task) {
  return { id:task.id, snapshot:task.snapshot, investigator:'', evidence:[], impact:'',
    findings:task.targets.map(target => ({ target, outcome:'', rationale:'' })) };
}

export function validateDecision(task, decision) {
  fields(decision, ['id','snapshot','investigator','evidence','impact','findings'], 'decision');
  requireThat(decision.id === task.id && decision.snapshot === task.snapshot, 'Stale correction task ' + task.id);
  prose(decision.investigator, 100, 'Investigator', false);
  requireThat(!task.priorAuthors?.some(a => actorKey(a) === actorKey(decision.investigator)),
    'Reinvestigation requires an investigator independent of prior authors');
  prose(decision.impact, 1400, 'Downstream checks', false);
  requireThat(Array.isArray(decision.evidence) && decision.evidence.length, 'Provide inspected evidence');
  for (const ref of decision.evidence) prose(ref, 700, 'Evidence locator', false);
  requireThat(Array.isArray(decision.findings), 'Expected per-target findings');
  const remaining = new Set(task.targets);
  for (const row of decision.findings) {
    fields(row, ['target','outcome','rationale'], 'disposition');
    requireThat(remaining.delete(row.target), 'Repeated or unknown target ' + row.target);
    requireThat(['retain','correct','defer'].includes(row.outcome), 'Choose retain, correct or defer');
    prose(row.rationale, 1400, row.target + ' rationale', false);
  }
  requireThat(!remaining.size, 'Missing target dispositions');
  return digest(decision);
}

export function validateReview(task, decision, review) {
  fields(review, ['digest','reviewer','verdict','findings'], 'review');
  requireThat(review.digest === validateDecision(task, decision), 'Outdated adjudication');
  prose(review.reviewer, 100, 'Reviewer', false);
  requireThat(actorKey(review.reviewer) !== actorKey(decision.investigator), 'Independent reviewer required');
  requireThat(!task.priorAuthors?.some(a => actorKey(a) === actorKey(review.reviewer)),
    'Reinvestigation requires a reviewer independent of prior authors');
  prose(review.findings, 1400, 'Independent findings', false);
  requireThat(['approve','return'].includes(review.verdict), 'Explicit review verdict required');
  if (review.verdict === 'return' || decision.findings.some(r => r.outcome === 'defer')) return 'held';
  return decision.findings.some(r => r.outcome === 'correct') ? 'correction-proposed' : 'retain-proposed';
}
