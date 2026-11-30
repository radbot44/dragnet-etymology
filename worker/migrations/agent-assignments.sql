-- Additive migration: safe to apply before deploying the assignment tools.
CREATE TABLE IF NOT EXISTS agent_assignments (
  assignment_id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES runs(run_id),
  phase TEXT NOT NULL CHECK (phase IN ('proposer', 'redteam')),
  round INTEGER NOT NULL CHECK (round > 0),
  slot INTEGER NOT NULL,
  title TEXT NOT NULL,
  briefing TEXT NOT NULL,
  blind INTEGER NOT NULL CHECK (blind IN (0, 1)),
  coordinator_hash TEXT NOT NULL,
  worker_hash TEXT NOT NULL,
  worker_name TEXT,
  report_markdown TEXT,
  created_at TEXT NOT NULL,
  claimed_at TEXT,
  submitted_at TEXT,
  UNIQUE (run_id, phase, round, slot)
);
CREATE INDEX IF NOT EXISTS idx_agent_assignments_batch ON agent_assignments(batch_id, slot);
