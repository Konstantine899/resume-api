---
description: 'Safe Prisma schema, generation and migration workflow'
---

Run `npm run prisma:generate` after schema edits; use `npx prisma migrate dev` locally only with human approval; production uses `npx prisma migrate deploy` in the release workflow. Never run `prisma db push` on shared/production, never `migrate reset` or drop without approval, never hand-edit `src/generated/prisma` or existing migration SQL. Note the correct command is `npx prisma migrate deploy`, not `npm run prisma:migrate deploy`.
