# CONFIG.md

## Environment

- `DATABASE_URL` — PostgreSQL connection
- `E2E_DATABASE_URL` — test-only e2e override; the guard accepts a `_test` database (any port, e.g. CI on 5432) or `db-test` on 5433
- `JWT_SECRET` — signing secret, minimum 32 bytes
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — seed user
- `FRONTEND_ORIGIN` — CORS allowlist origin
- `SWAGGER_ENABLED` — local docs only, off in production
- `ALLOW_REGISTRATION` — public `POST /auth/register`, default `false` (disabled ⇒ 404)
- `PORT` — listen port
- `NODE_ENV` — development or production

## Prisma

- schema: `prisma/schema.prisma`
- CLI config: `prisma7.config.ts`
- migrations: `prisma/migrations/`
- generated client: `src/generated/prisma`

## Docker

- `db` = primary PostgreSQL on 5432
- `db-test` = test PostgreSQL on 5433

## Security

- RFC 7807 error body
- registration is opt-in: `POST /auth/register` answers 404 unless `ALLOW_REGISTRATION=true`
- accepted residuals of that gate: (1) the global throttler still matches the
  disabled route, so a client can observe 429 after the global limit; (2) the
  404 message drops the query string (deliberate — client-supplied query data
  is never reflected back), whereas Nest's own route-miss echoes `originalUrl`.
  The 404 itself is a route-miss-shaped `application/problem+json` body
  (`Cannot <METHOD> <path>`).
- throttler per IP + login policy
- authenticated admin routes only
- magic bytes and UUID filenames for uploads
- secure cookies and same-origin frontend pairing

## Public API and caching

- Anonymous read routes: `GET /public/{about,contact,projects,skills,jobs,technologies,site-settings}`
  and `GET /media/:key`. Every other route (admin GETs, `POST/PUT/PATCH/DELETE`,
  and `/assets/*`) stays behind the default-deny `AdminAccessGuard`.
- `/public/*` singletons answer `204` with an empty body and no `Cache-Control`
  or `Last-Modified` when not configured; collections answer `200 []`. `200`
  JSON responses set `Cache-Control: public, max-age=0, must-revalidate` and
  `Last-Modified` from the content timestamp (omitted for empty collections).
- Media is served `public, max-age=31536000, immutable` with a strong `ETag`
  (and `304` on `If-None-Match`). Uploaded keys are content-addressed and must be
  treated as immutable. `GET /media/:key` is public; `POST`/`DELETE /media/:key`
  remain admin-only.
- Helmet sets `Cross-Origin-Resource-Policy: cross-origin` so the frontend origin
  can embed media/assets.
- Compression happens in the app (`compression()` in `create-app.ts`). The
  reverse proxy must not re-compress responses — the app is the single
  compression level.
- `/assets/*` is served only to authenticated admins; it is not a public mirror
  of the content API.

## Cache and metrics (admin-only)

- Public content is cached in-process under one namespace `content`: TTL 30 s,
  max 64 entries, LRU eviction, generation-based invalidation. Every successful
  content mutation invalidates the whole namespace; media is not cached in the
  process (immutable keys + `ETag`).
- `GET /health/detailed` and `GET /metrics` are admin-only through the global
  default-deny `AdminAccessGuard` (no `@Public`, no `@Authenticated`, no route
  guards): anonymous → 401, `role: user` → 403. Both answer
  `Cache-Control: no-store` for an admin; `/health/detailed` always answers 200
  with `status: ok | error`, `/metrics` is Prometheus text 0.0.4.
- No new environment variables: TTL/max are module constants. The cache and
  metrics are per-process (single replica), so invalidation/counters are not
  shared across replicas.
- The reverse proxy must not expose `/health/detailed` or `/metrics`
  anonymously.
