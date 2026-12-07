---
description: 'Run the full backend orchestration workflow for a task'
agent: backend-orchestrator
subagent: false
---

Run the full backend orchestration workflow for: $ARGUMENTS

Phase order:

0. intake — clarify goal and acceptance criteria.
1. notes — write phase state only under `~/.opencode/orchestration/*`.
2. plan — dispatch `backend-plan` and wait for its analysis packet.
3. human gate — stop before any DB, Docker, schema, secret, commit, push or deploy action.
4. build — dispatch `backend-build` with the smallest safe change set.
5. verify — dispatch `reviewer` and `tester` in the same turn, then wait for both.
6. merge — combine their findings into one report.
7. retry — at most two correction rounds; escalate if blocking findings remain.
8. handoff — return goal, files changed, checks with exit codes, findings, blockers and needed approvals.

Never weaken a check to make it green. Human approval is mandatory for `test:e2e`, `validate`, migrations, seeding, Docker mutations and Git writes.
