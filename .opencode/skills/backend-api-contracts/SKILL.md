---
description: 'RFC 7807 errors, zod validation and OpenAPI alignment for resume-backend'
---

Treat zod schemas as the validation authority. All API errors must use the global RFC 7807 filter with `application/problem+json` and fields `type`, `title`, `status`, `detail`, `instance`. Map domain errors to 400/404/409/415/422/507; redact 5xx details. Keep `/docs` and `/openapi.json` gated by `SWAGGER_ENABLED` and never enabled in production.
