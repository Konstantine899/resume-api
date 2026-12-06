---
description: 'DDD vertical boundaries used by resume-backend modules'
---

Under `src/modules/*`: `domain` contains only invariants/aggregates/value objects with no NestJS, HTTP or Prisma imports; `application` holds ports and use cases; `infrastructure` adapts Prisma/JWT/crypto/filesystem; `presentation` owns HTTP contracts, guards and DTOs. Cross-context access uses explicit interfaces. Prisma belongs only in `src/prisma/prisma.service.ts`.
