import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import type { Env } from '../../config/env';
import {
  bootApp,
  decodeJwtClaims,
  deleteE2EUser,
  prepareE2EEnv,
  refreshCookieValue,
  type E2EContext,
} from './e2e-helpers';

const PASSWORD = 'correct-horse-e2e';
const EMAIL = `register-e2e-${Math.random().toString(36).slice(2, 10)}@e2e.test`;

const env: Env = prepareE2EEnv({ ALLOW_REGISTRATION: 'true' });
let ctx: E2EContext;
/** Tokens flow between the sequential assertions below. */
const state = { accessToken: '', refreshCookie: '' };

beforeAll(async () => {
  ctx = await bootApp(env);
});

afterAll(async () => {
  await deleteE2EUser(ctx.prisma, EMAIL);
  await ctx.app.close();
});

function registerCall(body: object) {
  return request(ctx.app.getHttpServer()).post('/auth/register').send(body);
}

describe('POST /auth/register (SPEC C12)', () => {
  it('answers 200 with an access token and an httpOnly refresh cookie, role user', async () => {
    const response = await registerCall({
      email: EMAIL,
      password: PASSWORD,
      deviceId: 'e2e-device',
    });

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual(['accessToken', 'expiresIn', 'tokenType']);
    expect(response.body.tokenType).toBe('Bearer');
    expect(response.body.expiresIn).toBe(900);

    const claims = decodeJwtClaims(response.body.accessToken as string);
    expect(claims['sub']).toBeDefined();
    expect(claims['role']).toBe('user');
    expect(claims['typ']).toBe('access');

    const setCookie = response.headers['set-cookie'];
    expect(setCookie).toHaveLength(1);
    const cookie = setCookie[0];
    expect(cookie).toContain('refresh_token=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('Path=/auth');
    expect(cookie).toContain('Max-Age=2592000');
    expect(JSON.stringify(response.body)).not.toContain(
      refreshCookieValue(response.headers['set-cookie']),
    );

    state.accessToken = response.body.accessToken as string;
    state.refreshCookie = refreshCookieValue(response.headers['set-cookie']);
  });

  it('GET /auth/me resolves the registered profile as a user', async () => {
    const me = await request(ctx.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${state.accessToken}`);

    expect(me.status).toBe(200);
    expect(me.body.email).toBe(EMAIL);
    expect(me.body.role).toBe('user');
    expect(me.body.id).toBeDefined();
    // E5 defaults: a freshly registered account is light/en (users SPEC U-I4).
    expect(me.body.theme).toBe('light');
    expect(me.body.language).toBe('en');
  });

  it('POST /auth/refresh rotates the register cookie', async () => {
    const response = await request(ctx.app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', `refresh_token=${state.refreshCookie}`);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual(['accessToken', 'expiresIn', 'tokenType']);
    expect(response.headers['set-cookie']).toHaveLength(1);
  });

  it('rejects a duplicate email (different case) with the tagged 409', async () => {
    const response = await registerCall({ email: EMAIL.toUpperCase(), password: PASSWORD });

    expect(response.status).toBe(409);
    expect(response.body.type).toBe('urn:resume-api:email-already-registered');
    expect(response.body.title).toBe('Conflict');
    expect(response.body.detail).toBe('Email already registered');
  });

  it('rejects malformed bodies: missing password and a smuggled role', async () => {
    const missingPassword = await registerCall({ email: EMAIL });
    const smuggledRole = await registerCall({
      email: EMAIL,
      password: PASSWORD,
      role: 'admin',
    });

    expect(missingPassword.status).toBe(400);
    expect(missingPassword.body.detail).toBe('Validation failed');
    expect(smuggledRole.status).toBe(400);
    expect(smuggledRole.body.detail).toBe('Validation failed');
  });

  it('a user token gets 403 on an admin-only write route', async () => {
    const response = await request(ctx.app.getHttpServer())
      .put('/site/settings')
      .set('Authorization', `Bearer ${state.accessToken}`)
      .send({});

    expect(response.status).toBe(403);
  });
});
