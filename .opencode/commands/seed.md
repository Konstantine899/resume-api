---
description: 'Seed an admin user (human approval required)'
agent: backend-plan
---

Seeding mutates data. Ask for explicit human approval first. Confirm the JWT secret exists in `.env` without printing it, then run `npm run seed:admin` only if approved. Verify exactly one admin user was created. Never seed production without a separate approval.
