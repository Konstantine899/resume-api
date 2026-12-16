import { randomBytes } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Env } from '../../config/env';
import {
  assertE2EDatabase,
  bootApp,
  createE2EUser,
  deleteE2EUser,
  prepareE2EEnv,
  type E2EContext,
} from '../auth/e2e-helpers';

/**
 * Self-service preferences (epic E5, users SPEC U6). One Nest app per file,
 * like the other suites: the in-memory throttler storage stays isolated.
 * Registration is enabled so the `role: user` case travels the real
 * `POST /auth/register` path (a single call, well inside its 10/min per-IP
 * budget).
 */
const PASSWORD = 'e2e-users-preferences-password-123';
const RUN = randomBytes(4).toString('hex');
const ADMIN_EMAIL = `users-preferences-admin-${RUN}@e2e.test`;
const NOOP_EMAIL = `users-preferences-noop-${RUN}@e2e.test`;
const REGISTERED_EMAIL = `users-preferences-user-${RUN}@e2e.test`;

const PROFILE_KEYS = ['email', 'id', 'language', 'role', 'theme'];

const env: Env = prepareE2EEnv({ ALLOW_REGISTRATION: 'true' });
let ctx: E2EContext;
let adminToken: string;
let adminId: string;
/** Separate fixture: the `{}` no-op test must not depend on any other test. */
let noopToken: string;
let noopId: string;

function server() {
  return ctx.app.getHttpServer();
}

function patchPreferences(token: string | undefined, body: Record<string, unknown>) {
  const req = request(server()).patch('/users/me/preferences');
  return token === undefined
    ? req.send(body)
    : req.set('authorization', `Bearer ${token}`).send(body);
}

beforeAll(async () => {
  assertE2EDatabase();
  ctx = await bootApp(env);
  adminId = await createE2EUser(ctx.prisma, ADMIN_EMAIL, PASSWORD);
  noopId = await createE2EUser(ctx.prisma, NOOP_EMAIL, PASSWORD);

  const login = await request(server())
    .post('/auth/login')
    .send({ email: ADMIN_EMAIL, password: PASSWORD });
  expect(login.status).toBe(200);
  adminToken = login.body.accessToken as string;

  const noopLogin = await request(server())
    .post('/auth/login')
    .send({ email: NOOP_EMAIL, password: PASSWORD });
  expect(noopLogin.status).toBe(200);
  noopToken = noopLogin.body.accessToken as string;
});

afterAll(async () => {
  if (!ctx) {
    return;
  }
  try {
    await deleteE2EUser(ctx.prisma, ADMIN_EMAIL);
    await deleteE2EUser(ctx.prisma, NOOP_EMAIL);
    await deleteE2EUser(ctx.prisma, REGISTERED_EMAIL);
  } finally {
    await ctx.app.close();
  }
});

describe('PATCH /users/me/preferences authentication (users SPEC U6)', () => {
  it('answers an anonymous request with 401 RFC 7807', async () => {
    const response = await patchPreferences(undefined, { theme: 'dark' });

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:auth.required');
    expect(response.body.status).toBe(401);
  });

  it('answers a garbage token with the same generic 401', async () => {
    const response = await patchPreferences('not-a-jwt', { theme: 'dark' });

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:auth.required');
  });
});

describe('PATCH /users/me/preferences validation (strict zod)', () => {
  it('rejects {theme: "system"} with a tagged 400', async () => {
    const response = await patchPreferences(adminToken, { theme: 'system' });

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:users.validation');
    expect(response.body.status).toBe(400);
    expect(response.body.title).toBe('Bad Request');
    expect(typeof response.body.detail).toBe('string');
  });

  it('rejects an unknown key with a tagged 400 (strict schema)', async () => {
    const response = await patchPreferences(adminToken, { theme: 'dark', role: 'admin' });

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:users.validation');
    expect(response.body.status).toBe(400);
  });
});

describe('PATCH /users/me/preferences profile (users SPEC U6)', () => {
  it('treats {} as a 200 no-op and returns the default profile', async () => {
    // Independent fixture (`noopToken`): no other test touches this account,
    // so the defaults below hold regardless of test order.
    const response = await patchPreferences(noopToken, {});

    expect(response.status).toBe(200);
    expect(Object.keys(response.body as Record<string, unknown>).sort()).toEqual(PROFILE_KEYS);
    expect(response.body.id).toBe(noopId);
    expect(response.body.email).toBe(NOOP_EMAIL);
    expect(response.body.role).toBe('admin');
    expect(response.body.theme).toBe('light');
    expect(response.body.language).toBe('en');
  });

  it('serves a registered role: user account (any valid role is enough)', async () => {
    const register = await request(server())
      .post('/auth/register')
      .send({ email: REGISTERED_EMAIL, password: PASSWORD });
    expect(register.status).toBe(200);

    const response = await patchPreferences(register.body.accessToken as string, {
      language: 'ru',
    });

    expect(response.status).toBe(200);
    expect(response.body.email).toBe(REGISTERED_EMAIL);
    expect(response.body.role).toBe('user');
    expect(response.body.theme).toBe('light');
    expect(response.body.language).toBe('ru');
  });

  it('persists {theme: "dark", language: "ru"} and GET /auth/me reflects it', async () => {
    const before = await request(server())
      .get('/auth/me')
      .set('authorization', `Bearer ${adminToken}`);
    expect(before.status).toBe(200);
    expect(before.body.id).toBe(adminId);

    const response = await patchPreferences(adminToken, { theme: 'dark', language: 'ru' });

    expect(response.status).toBe(200);
    expect(Object.keys(response.body as Record<string, unknown>).sort()).toEqual(PROFILE_KEYS);
    expect(response.body.id).toBe(before.body.id);
    expect(response.body.email).toBe(before.body.email);
    expect(response.body.role).toBe(before.body.role);
    expect(response.body.theme).toBe('dark');
    expect(response.body.language).toBe('ru');

    const me = await request(server()).get('/auth/me').set('authorization', `Bearer ${adminToken}`);
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(before.body.id);
    expect(me.body.email).toBe(ADMIN_EMAIL);
    expect(me.body.role).toBe('admin');
    expect(me.body.theme).toBe('dark');
    expect(me.body.language).toBe('ru');
  });
});
