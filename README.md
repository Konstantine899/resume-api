# resume-api

Backend API for the portfolio app (D:\Dev\projects\resume). Stack: NestJS + Prisma + PostgreSQL. Plan: see owner's vault (wiki/plan/plan_backend_platform.md)

## Getting started

```bash
docker compose up -d        # db (5432) + db-test (5433)
npm ci
npm run prisma:generate
cp .env.example .env        # then set JWT_SECRET (min 32 bytes)
npm run validate            # type-check, lint, format, unit + e2e tests, build
npm start                   # http://localhost:3000
```

## Endpoints

| Route                  | Meaning                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /health/live`     | Liveness: the process answers. No versions, no environment.                                                      |
| `GET /health/ready`    | Readiness: Prisma pings the database with `SELECT 1`; `503` when it is unreachable.                              |
| `GET /health/detailed` | Admin-only report: dependency statuses (`ok`/`error`), cache stats, uptime, app info. `Cache-Control: no-store`. |
| `GET /metrics`         | Admin-only Prometheus text (0.0.4): build info, cache and process series. `Cache-Control: no-store`.             |
| `GET /docs`            | Swagger UI — only when `SWAGGER_ENABLED=true` **and** `NODE_ENV != production`.                                  |
| `GET /openapi.json`    | OpenAPI document — same gating as `/docs`.                                                                       |

### Public API (unauthenticated)

The portfolio frontend reads content from these anonymous routes. Each is
marked `@Public()` individually; the default-deny `AdminAccessGuard` keeps every
other route (including admin GETs and `/assets/*`) authenticated.

| Route                       | Meaning                                                           |
| --------------------------- | ----------------------------------------------------------------- |
| `GET /public/about`         | About document; `204` (empty) when not configured.                |
| `GET /public/contact`       | Contact document; `204` (empty) when not configured.              |
| `GET /public/projects`      | Project list; `200 []` when empty.                                |
| `GET /public/skills`        | Skill categories; `200 []` when empty.                            |
| `GET /public/jobs`          | Job list; `200 []` when empty.                                    |
| `GET /public/technologies`  | Technology list; `200 []` when empty.                             |
| `GET /public/site-settings` | Site settings; `204` (empty) when not configured.                 |
| `GET /media/:key`           | Image/variant bytes; `404` when absent, `304` on `If-None-Match`. |

`/public/*` responses carry `Cache-Control: public, max-age=0, must-revalidate`
and a `Last-Modified` header derived from the content timestamp (omitted for
empty collections). Media responses are `public, max-age=31536000, immutable`
with a strong `ETag`; treat uploaded media as immutable (content-addressed
keys). Mutating methods (`POST`/`PUT`/`PATCH`/`DELETE`) are never public.

### Transport

- Helmet sets `Cross-Origin-Resource-Policy: cross-origin`, so the frontend on a
  different origin can load media and assets.
- The API compresses responses itself (`compression()` in `create-app.ts`). The
  reverse proxy must **not** compress again — this app is the only compression
  level.

## Configuration

All configuration is validated with zod at startup (`src/config/env.ts`); an invalid
value (for example a `JWT_SECRET` shorter than 32 bytes) aborts the process with a
message that names the offending variable.

## Logging

HTTP logs come from `pino-http`, application logs from a pino-backed Nest logger
(`src/logger/`). Every request carries a correlation id, echoed back as the
`x-request-id` header, and credentials/tokens/cookies are redacted.
