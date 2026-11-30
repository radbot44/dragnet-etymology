// Node 22.13+; executes production SQL through a transactional SQLite D1 adapter.
// Run: node --experimental-strip-types --test worker/agent-assignments.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { dispatchAssignmentTool } from './agent-assignments.ts';

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Migration is safe to replay, including after fresh schema initialization.
  sqlite.exec(readFileSync(new URL('./migrations/agent-assignments.sql', import.meta.url), 'utf8'));
  for (const [id,slug,block,owner] of [['T1','first',100,'lead'],['T2','second',200,'gemini']]) {
    sqlite.prepare(`INSERT INTO targets(target_id,queue_rank,priority_band,headword,slug,category,etymology_status,baseline_year,updated_at)
      VALUES (?,1,'B',?,?,'test','uncertain',1900,'now')`).run(id,slug,slug);
    sqlite.prepare(`INSERT INTO runs(run_id,block_number,target_id,slug,headword,status,proposer_agent,started_at,updated_at)
      VALUES (?,?,?,?,?,'CLAIMING_DISCOVERY',?,'now','now')`).run('R'+block,block,id,slug,slug,owner);
  }
  function prepare(sql, args=[]) {
    return {
      bind: (...values)=>prepare(sql,values),
      async run(){ const r=sqlite.prepare(sql).run(...args); return {success:true,meta:{changes:r.changes}}; },
      async first(){ return sqlite.prepare(sql).get(...args)??null; },
      async all(){ return {success:true,results:sqlite.prepare(sql).all(...args),meta:{}}; },
    };
  }
  const env = {DB:{prepare,async batch(stmts){
    sqlite.exec('BEGIN');
    try { const result=[]; for(const stmt of stmts) result.push(await stmt.run()); sqlite.exec('COMMIT'); return result; }
    catch(e){sqlite.exec('ROLLBACK');throw e;}
  }}};
  return {sqlite,call:(name,args)=>dispatchAssignmentTool(name,args,env)};
}
const request = {run_id:'R100',phase:'proposer',round:1,agent_name:'lead',assignments:[
  {title:'A',briefing:'Baseline only',blind:true},{title:'B',briefing:'Check archives'}
]};
test('assignment isolation, retries, ownership and immutable reports',async()=>{
  const {sqlite,call}=fixture();
  await assert.rejects(call('create_agent_assignments',{...request,agent_name:'gemini'}));
  const batch=await call('create_agent_assignments',request);
  await assert.rejects(call('create_agent_assignments',request));
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM agent_assignments').get().n,2);
  const coord={batch_id:batch.batch_id,coordinator_token:batch.coordinator_token};
  const [a,b]=batch.assignments;
  const worker={assignment_id:a.assignment_id,worker_token:a.worker_token,agent_name:'worker-A'};
  await assert.rejects(call('claim_agent_assignment',{...worker,worker_token:b.worker_token}));
  await assert.rejects(call('claim_agent_assignment',{...worker,agent_name:'lead'}));
  await assert.rejects(call('submit_agent_report',{...worker,report_markdown:'before claim'}));
  const brief=await call('claim_agent_assignment',worker);
  assert.equal(brief.briefing,'Baseline only'); assert.equal(brief.blind,true);
  assert.equal(brief.coordinator_token,undefined);
  await call('claim_agent_assignment',worker);
  await assert.rejects(call('claim_agent_assignment',{...worker,agent_name:'worker-B'}));
  await assert.rejects(call('get_agent_reports',{...coord,coordinator_token:a.worker_token}));
  await call('submit_agent_report',{...worker,report_markdown:'Report A'});
  await call('submit_agent_report',{...worker,report_markdown:'Report A'});
  await assert.rejects(call('submit_agent_report',{...worker,report_markdown:'overwrite'}));
  const status=await call('get_assignment_status',coord);
  assert.equal(status.submitted,1);assert.equal(status.complete,false);
  assert.equal(status.assignments[0].report_markdown,undefined);
  const reports=await call('get_agent_reports',coord);
  assert.equal(reports.assignments[0].report_markdown,'Report A');
  assert.equal(reports.assignments[1].status,'pending');
  assert.equal(reports.assignments[0].worker_hash,undefined);
  sqlite.prepare("UPDATE runs SET status='AWAITING_AUDIT' WHERE run_id='R100'").run();
  await assert.rejects(call('claim_agent_assignment',{assignment_id:b.assignment_id,worker_token:b.worker_token,agent_name:'worker-B'}));
  assert.equal(sqlite.prepare("SELECT status FROM runs WHERE run_id='R200'").get().status,'CLAIMING_DISCOVERY');
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM citations').get().n,0);
  sqlite.close();
});
test('redteam requires existing independent reviewer lock',async()=>{
  const {sqlite,call}=fixture();
  const red={...request,phase:'redteam',agent_name:'reviewer'};
  await assert.rejects(call('create_agent_assignments',red));
  sqlite.prepare("UPDATE runs SET status='AUDITING_REDTEAM',redteam_agent='reviewer' WHERE run_id='R100'").run();
  await assert.rejects(call('create_agent_assignments',{...red,agent_name:'lead'}));
  const batch=await call('create_agent_assignments',red);
  const job=batch.assignments[0];
  const worker={assignment_id:job.assignment_id,worker_token:job.worker_token,agent_name:'blind-reviewer'};
  await call('claim_agent_assignment',worker);
  sqlite.prepare("UPDATE runs SET status='NEEDS_PHASE_2' WHERE run_id='R100'").run();
  await assert.rejects(call('submit_agent_report',{...worker,report_markdown:'late report'}));
  sqlite.close();
});
