# resume-backend — agent notes

NestJS + Prisma + PostgreSQL API. Tests: Vitest (unit + e2e).

## Commands

- `npm run type-check` — TypeScript only.
- `npm run lint` / `npm run lint:fix` — ESLint.
- `npm run format` / `npm run format:check` — Prettier.
- `npm test` — unit tests.
- `npm run test:e2e` — e2e tests.
- `npm run build` — production build.
- `npm run validate` — full pipeline.
- `npm run prisma:generate` — regenerate Prisma Client.
- `npm run migrate:dev` — create/apply a migration (changes the database; ask first).
- `npx prisma validate` / `npx prisma format` — schema checks.

## Rules

- Never read or print `.env`; use `.env.example`.
- Do not run `migrate reset`, `db push --force-reset`, or drop databases without explicit approval.
- Keep schema changes paired with a migration; run `prisma generate` after.
- Do not push or rewrite Git history. Local commits only with user approval.
- Prefer small, focused changes; run the narrowest check first, then `npm run validate`.
- The OpenCode project config lives in `opencode.json`; edit it only when asked.
