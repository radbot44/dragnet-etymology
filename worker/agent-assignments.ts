/** Opt-in, run-scoped report exchange. Never writes citations or run state. */
import type { Env } from './index';

type Args = Record<string, unknown>;
type Row = Record<string, unknown>;
const MAX_REPORT = 120_000;
const text = (v: unknown, label: string, max: number): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) {
    throw new Error(label + ' must be a nonempty string of at most ' + max + ' characters.');
  }
  return v;
};
const token = () => crypto.randomUUID() + crypto.randomUUID();
async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
const stamp = () => new Date().toISOString();
const changes = (r: { meta?: Record<string, unknown> }) => Number(r.meta?.changes ?? 0);
const active = `EXISTS (SELECT 1 FROM runs r WHERE r.run_id = agent_assignments.run_id
  AND ((agent_assignments.phase = 'proposer' AND r.status = 'CLAIMING_DISCOVERY')
    OR (agent_assignments.phase = 'redteam' AND r.status = 'AUDITING_REDTEAM')))`;
const str = (description: string) => ({ type: 'string', description });
const scope = { securitySchemes: [{ type: 'oauth2', scopes: ['dragnet:write'] }] };
const tool = (name: string, description: string, required: string[], properties: Record<string, unknown>, readOnlyHint = false) => ({
  name, description, inputSchema: { type: 'object', required, properties, additionalProperties: false },
  annotations: { readOnlyHint, destructiveHint: false, idempotentHint: name !== 'create_agent_assignments', openWorldHint: false },
  _meta: scope,
});
const workerArgs = {
  assignment_id: str('Exact assignment ID given by the coordinator.'),
  worker_token: str('Private assignment capability; do not share with other workers.'),
  agent_name: str('Unique name for this independent conversation.'),
};
const coordinatorArgs = {
  batch_id: str('Batch ID returned when assignments were created.'),
  coordinator_token: str('Private batch capability; never give this to workers.'),
};
export const ASSIGNMENT_TOOLS = [
  tool('create_agent_assignments', 'Opt-in: create a separate report batch for a run you currently own. Proposer requires CLAIMING_DISCOVERY; redteam requires AUDITING_REDTEAM and its independent reviewer lock. Does not claim a target or advance its state. Returns separate private worker tokens and a coordinator token; save them securely.',
    ['run_id','phase','round','agent_name','assignments'], {
      run_id: str('Existing run ID.'), phase: { type: 'string', enum: ['proposer','redteam'] },
      round: { type: 'integer', minimum: 1, maximum: 100 },
      agent_name: str('Current proposer or locked reviewer agent name.'),
      assignments: { type: 'array', minItems: 1, maxItems: 12, items: {
        type: 'object', required: ['title','briefing'], additionalProperties: false,
        properties: { title: str('Task title.'), briefing: str('Self-contained task and evidence boundary. For blind workers, include baseline only.'), blind: { type: 'boolean' } }
      }},
    }),
  tool('claim_agent_assignment', 'Claim only your named assignment using its private token. Returns your own briefing, never sibling reports. Do not call legacy mutation or corpus/dossier tools as a blind worker.', Object.keys(workerArgs), workerArgs),
  tool('submit_agent_report', 'Submit an immutable Markdown report for your claimed assignment. Include source links, precise quotations, dates, scan verification, prior art, rejected leads and uncertainty. No canonical citations or run transitions are performed.', [...Object.keys(workerArgs),'report_markdown'], { ...workerArgs, report_markdown: str('Complete research report.') }),
  tool('get_assignment_status', 'Coordinator-only: read assignment progress, without report contents.', Object.keys(coordinatorArgs), coordinatorArgs, true),
  tool('get_agent_reports', 'Coordinator-only: retrieve submitted reports for synthesis or adjudication. Missing reports remain explicitly visible.', Object.keys(coordinatorArgs), coordinatorArgs, true),
];

async function create(env: Env, a: Args) {
  const run = text(a.run_id, 'run_id', 150);
  const agent = text(a.agent_name, 'agent_name', 150).trim();
  const phase = a.phase;
  if (phase !== 'proposer' && phase !== 'redteam') throw new Error('Invalid phase.');
  const round = a.round;
  if (typeof round !== 'number' || !Number.isInteger(round) || round < 1 || round > 100) throw new Error('Invalid round.');
  if (!Array.isArray(a.assignments) || a.assignments.length < 1 || a.assignments.length > 12) throw new Error('Supply 1–12 assignments.');
  const entries = a.assignments.map((x: unknown) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('Invalid assignment.');
    const e = x as Args;
    if (e.blind !== undefined && typeof e.blind !== 'boolean') throw new Error('blind must be boolean.');
    return { title: text(e.title, 'title', 200), briefing: text(e.briefing, 'briefing', 48_000), blind: e.blind === true };
  });
  const status = phase === 'proposer' ? 'CLAIMING_DISCOVERY' : 'AUDITING_REDTEAM';
  const owner = phase === 'proposer' ? 'proposer_agent' : 'redteam_agent';
  const batch = crypto.randomUUID(), key = token(), hash = await digest(key);
  const jobs = await Promise.all(entries.map(async (e, i) => {
    const id = crypto.randomUUID(), secret = token();
    const stmt = env.DB.prepare(`INSERT INTO agent_assignments
      (assignment_id,batch_id,run_id,phase,round,slot,title,briefing,blind,coordinator_hash,worker_hash,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? FROM runs
      WHERE run_id = ? AND status = ? AND ${owner} = ?`)
      .bind(id,batch,run,phase,round,i+1,e.title,e.briefing,e.blind?1:0,hash,await digest(secret),stamp(),run,status,agent);
    return { stmt, public: { assignment_id: id, title: e.title, blind: e.blind, worker_token: secret } };
  }));
  // D1 batch is transactional; unique run/phase/round/slot prevents duplicate rounds.
  const result = await env.DB.batch(jobs.map(j => j.stmt));
  if (result.some(r => !r.success || changes(r) !== 1)) throw new Error('Run state or owner mismatch; no assignments created.');
  return { batch_id: batch, coordinator_token: key, run_id: run, phase, round, assignments: jobs.map(j => j.public) };
}

async function worker(env: Env, a: Args, submit: boolean) {
  const id = text(a.assignment_id,'assignment_id',100);
  const hash = await digest(text(a.worker_token,'worker_token',150));
  const name = text(a.agent_name,'agent_name',150).trim();
  const row = await env.DB.prepare(`SELECT a.*,r.headword,r.proposer_agent,r.redteam_agent FROM agent_assignments a
    JOIN runs r ON a.run_id=r.run_id WHERE a.assignment_id=? AND a.worker_hash=?`).bind(id,hash).first<Row>();
  if (!row) throw new Error('Unknown assignment or invalid capability.');
  if (name === row.proposer_agent || name === row.redteam_agent) throw new Error('Worker name must differ from the run leads.');
  if (!submit) {
    const result = await env.DB.prepare(`UPDATE agent_assignments SET worker_name=?,claimed_at=COALESCE(claimed_at,?)
      WHERE assignment_id=? AND worker_hash=? AND (worker_name IS NULL OR worker_name=?) AND submitted_at IS NULL AND ${active}`)
      .bind(name,stamp(),id,hash,name).run();
    if (changes(result)!==1) throw new Error('Assignment unavailable, already submitted, or claimed by another worker.');
    return { assignment_id:id, run_id:row.run_id, headword:row.headword, phase:row.phase, title:row.title, briefing:row.briefing, blind:!!row.blind, status:'claimed' };
  }
  const report = text(a.report_markdown,'report_markdown',MAX_REPORT);
  if (row.worker_name !== name) throw new Error('Claim the assignment using this worker name first.');
  if (row.submitted_at && row.report_markdown === report) return {assignment_id:id,status:'submitted'};
  const result = await env.DB.prepare(`UPDATE agent_assignments SET report_markdown=?,submitted_at=?
    WHERE assignment_id=? AND worker_hash=? AND worker_name=? AND submitted_at IS NULL AND ${active}`)
    .bind(report,stamp(),id,hash,name).run();
  if (changes(result)!==1) {
    const saved = await env.DB.prepare('SELECT report_markdown,submitted_at FROM agent_assignments WHERE assignment_id=? AND worker_hash=? AND worker_name=?').bind(id,hash,name).first<Row>();
    if (saved?.submitted_at && saved.report_markdown === report) return {assignment_id:id,status:'submitted'};
    throw new Error('Report already submitted or run no longer in the assignment phase.');
  }
  return {assignment_id:id,status:'submitted'};
}

async function readBatch(env: Env, a: Args, reports: boolean) {
  const id = text(a.batch_id,'batch_id',100);
  const hash = await digest(text(a.coordinator_token,'coordinator_token',150));
  const columns = 'assignment_id,run_id,phase,round,slot,title,blind,worker_name,created_at,claimed_at,submitted_at';
  const {results} = await env.DB.prepare(`SELECT ${columns}${reports?',report_markdown':''}
    FROM agent_assignments WHERE batch_id=? AND coordinator_hash=? ORDER BY slot`).bind(id,hash).all<Row>();
  if (!results.length) throw new Error('Unknown batch or invalid capability.');
  const submitted = results.filter(r => r.submitted_at).length;
  return { batch_id:id, total:results.length, submitted, complete:submitted===results.length,
    assignments:results.map(r=>({...r, status:r.submitted_at?'submitted':r.claimed_at?'claimed':'pending'})) };
}
export async function dispatchAssignmentTool(name: string, args: Args, env: Env): Promise<unknown> {
  switch(name) {
    case 'create_agent_assignments': return create(env,args);
    case 'claim_agent_assignment': return worker(env,args,false);
    case 'submit_agent_report': return worker(env,args,true);
    case 'get_assignment_status': return readBatch(env,args,false);
    case 'get_agent_reports': return readBatch(env,args,true);
    default: throw new Error('Unknown assignment tool: '+name);
  }
}
