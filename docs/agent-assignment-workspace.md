# Independent agent assignment workspace (opt-in pilot)

The existing proposer / red-team state machine is unchanged. A workspace is a report exchange **inside one existing run**; it does not claim targets, allocate CERT numbers, update canonical citations, acquire the reviewer lock, advance the run, upload scans, or publish a PR. Existing Gemini/Codex tasks can keep using the legacy tools without creating a workspace.

## Deployment

1. Review and merge this PR when convenient. Do not deploy from the feature branch.
2. Apply only the additive migration to the existing D1 database (safe to replay):
   `npx wrangler d1 execute dragnet-db --remote --file worker/migrations/agent-assignments.sql`
3. Deploy the Worker through the usual release procedure. Refresh MCP tool discovery in clients (reconnect if required).
4. Run a pilot on a newly claimed, otherwise untouched target. Do not adopt an existing Gemini run without its lead's consent.

Local regression test (Node 22.13+):
`node --experimental-strip-types --test worker/agent-assignments.test.mjs`
The tests execute the actual SQL and tool dispatcher against a transactional SQLite adapter. Production D1/MCP integration still needs a smoke test.

## Proposer phase

- Lead claims a queued target using the existing tool, calibrates prior art, and prepares self-contained assignments.
- Call `create_agent_assignments` with the exact run_id, phase="proposer", round=1, agent_name matching proposer_agent, and 1–12 objects with title, briefing, optional blind.
- Save the returned batch_id and coordinator_token securely. Give each new conversation only its assignment_id, worker_token and unique agent_name. Keep the coordinator token and other workers' tokens private. Tokens are issued once; a lost token requires a new round.
- Worker calls `claim_agent_assignment`, follows its briefing, and calls `submit_agent_report` with its own identifiers and report_markdown. Workers must not call legacy write tools, assign CERT IDs, or upload scans. Include exact publication/edition dates, source URL, page/column, quotation, scan availability, prior art, rejected leads and uncertainty.
- Lead checks `get_assignment_status` and `get_agent_reports` using the batch ID and coordinator token. Missing reports are explicit. Reports are immutable; identical submissions can be retried.
- Lead reconciles evidence, assigns canonical IDs, uploads verified proof plates and uses existing proposer upsert/advance tools.

## Red-team phase

- A genuinely independent reviewer conversation acquires the existing AUDITING_REDTEAM lock with a distinct name. The Hub enforces distinct identities. Follow the [review workflow](review-workflow.md) before certification.
- Reviewer creates phase="redteam" assignments, round=1, using its locked agent_name. The coordinator may help prepare the prompts and synthesize reports, but only the independent locked reviewer should make the canonical red-team decisions.
- At least one blind assignment should contain only the headword, established baseline and search instructions, not the proposer conclusions. Other workers may receive distinct candidate claims and proof references.
- Workers use only assignment tools and independent public sources. For blind assignments, do not call get_target_brief, search_corpus, or browse the private research dossier. Return adversarial findings, not canonical writes.
- Reviewer receives reports, adjudicates disagreements, independently verifies primary sources, promotes/rejects citations, and advances to STAGE_B_PACK_READY or NEEDS_PHASE_2 using existing tools. Open a draft case PR; human approval remains the final gate.

## Example worker prompt

> You are an independent DRAgNEt research worker. Call claim_agent_assignment with the supplied ID, token and unique agent_name. Follow only the assigned briefing. Do not read sibling reports, mutate the pipeline, or publish citations. Submit your complete report via submit_agent_report; do not include the token in the report.

## Scope and limitations

- New REST routes are POST /api/v1/assignments/{tool_name}; OpenAPI advertises them.
- Capabilities are random and stored only as SHA-256 digests; workers cannot retrieve sibling reports through the assignment API. Existing shared MCP credentials still grant access to legacy tools, so this is **workflow isolation, not a security sandbox**. Blindness and agent independence require separate fresh conversations and adherence to instructions.
- There is intentionally no automatic phase gate: existing runs and Gemini are unchanged. Leads must check completeness before advancing. Creating assignments cannot advance state; claims and first submissions require the matching active phase. On a phase-two retry create a new round; do not hand out stale assignments.
- There is no automatic agent spawning, cancellation, recovery, or polling. Reports remain available to their batch coordinator after the run advances. Keep the private coordinator key outside the public repository.
- Do not put sensitive personal material or credentials into reports; they are research artifacts stored in D1, subject to normal access and retention practices.
