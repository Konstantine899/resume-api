---
description: 'Run the full backend validation pipeline (requires human approval)'
agent: tester
---

Ask the human for approval before running this command because it includes e2e tests against PostgreSQL. On approval, run `npm run validate` in resume-backend. Fix failures in order (type-check, lint, format:check, unit, e2e, build). Do not skip or weaken any check. Report the final result and any blockers.
