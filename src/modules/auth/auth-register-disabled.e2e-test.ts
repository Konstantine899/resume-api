import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import type { Env } from '../../config/env';
import { bootApp, deleteE2EUser, prepareE2EEnv, type E2EContext } from './e2e-helpers';

const PASSWORD = 'correct-horse-e2e';
const EMAIL = `register-disabled-e2e-${Math.random().toString(36).slice(2, 10)}@e2e.test`;

// Explicitly off so a developer `.env` cannot enable the route under test.
const env: Env = prepareE2EEnv({ ALLOW_REGISTRATION: 'false' });
let ctx: E2EContext;

beforeAll(async () => {
  ctx = await bootApp(env);
});

afterAll(async () => {
  await deleteE2EUser(ctx.prisma, EMAIL);
  await ctx.app.close();
});

describe('POST /auth/register while registration is disabled (policy E10)', () => {
  it('answers a route-less 404 (RFC 7807) without leaking the policy flag', async () => {
    const response = await request(ctx.app.getHttpServer()).post('/auth/register').send({
      email: EMAIL,
      password: PASSWORD,
      deviceId: 'e2e-device',
    });

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('about:blank');
    expect(response.body.title).toBe('Not Found');
    expect(response.body.status).toBe(404);
    expect(response.body.detail).toBe('Cannot POST /auth/register');
    expect(response.headers['set-cookie']).toBeUndefined();

    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toMatch(/ALLOW_REGISTRATION/);
    expect(serialized).not.toMatch(/registration/i);

    const user = await ctx.prisma.user.findUnique({ where: { email: EMAIL } });
    expect(user).toBeNull();
  });

  it('answers 404 (not 400) for a schema-invalid body', async () => {
    // The guard runs before `parseBody`, so a body that the strict register
    // schema would reject still never reaches validation.
    const response = await request(ctx.app.getHttpServer()).post('/auth/register').send({});

    expect(response.status).toBe(404);
    expect(response.body.status).toBe(404);
    expect(response.body.detail).toBe('Cannot POST /auth/register');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('matches the status of a genuine route miss', async () => {
    // Comparison only: an unmatched path is answered by Express `finalhandler`,
    // so its body is a `text/html` page, not `application/problem+json`. Status
    // equality and the absence of policy words are asserted — not byte equality.
    //
    // Throttler budget: this file sends 3 requests to `/auth/register` (one per
    // test) and they all match the global throttler, so a 429 seen here is the
    // documented residual from CONFIG.md, not a regression.
    const disabled = await request(ctx.app.getHttpServer()).post('/auth/register').send({});
    const missing = await request(ctx.app.getHttpServer()).post('/auth/register-nope').send({});

    expect(missing.status).toBe(404);
    expect(disabled.status).toBe(missing.status);
    expect(missing.headers['content-type']).toContain('text/html');

    // Guard against a vacuous scan: an absent field would stringify to the
    // literal "undefined" and trivially pass the regexes below.
    expect(missing.text ?? missing.body).toBeTruthy();
    const missingBody = String(missing.text ?? missing.body);
    expect(missingBody).not.toMatch(/registration/i);
    expect(missingBody).not.toMatch(/ALLOW_REGISTRATION/);
  });
});
