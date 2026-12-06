---
description: 'Unit and e2e testing rules for resume-backend'
---

Unit tests target domain/application with Vitest (`src/**/*.test.ts`). E2E tests (`src/**/*.e2e-test.ts`) require PostgreSQL and are human-approved. Cover 401/403/404/409/413/415/422/429 and RFC 7807 bodies. Never weaken tests to make them pass; restore database state after experiments.
