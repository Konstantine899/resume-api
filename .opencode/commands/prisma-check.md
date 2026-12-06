---
description: 'Validate and format the Prisma schema'
agent: backend-build
---

Run `npx prisma validate` and `npx prisma format` in resume-backend. If the schema changed, run `npm run prisma:generate` and report the diff. Never apply migrations or run `prisma db push` without explicit human approval.
