---
description: 'Create or inspect a Prisma migration (human approval required)'
agent: backend-plan
---

Migrations mutate database state. Ask for explicit human approval before running anything. Use `npx prisma migrate status` and `npx prisma migrate dev` only when approved. Never use `prisma db push`, `migrate reset`, or touch production. Report the exact commands and migration diff.
