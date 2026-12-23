import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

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
 * E9 cache-sync vertical: admin-only `/health/detailed` and `/metrics` (both
 * rely on the global default-deny `AdminAccessGuard`, with no route marker or
 * route guards) plus end-to-end cache invalidation of the public read model.
 * One Nest app per file keeps the in-memory cache and throttler isolated.
 */
const PASSWORD = 'e2e-cache-sync-password-123';
const RUN = randomBytes(4).toString('hex');
const ADMIN_EMAIL = `cache-sync-admin-${RUN}@e2e.test`;
const USER_EMAIL = `cache-sync-user-${RUN}@e2e.test`;
const PROJECT_TITLE = `Cache Sync E2E Project ${RUN}`;

const env: Env = prepareE2EEnv();
let ctx: E2EContext | undefined;
let adminToken: string;
let userToken: string;
let createdProjectId: string | undefined;

function server() {
  return ctx!.app.getHttpServer();
}

function adminGet(path: string) {
  return request(server()).get(path).set('authorization', `Bearer ${adminToken}`);
}

const GUARDED_ROUTES = ['/health/detailed', '/metrics'];

beforeAll(async () => {
  assertE2EDatabase();
  ctx = await bootApp(env);
  await createE2EUser(ctx.prisma, ADMIN_EMAIL, PASSWORD);
  await createE2EUser(ctx.prisma, USER_EMAIL, PASSWORD, 'USER');

  const adminLogin = await request(server())
    .post('/auth/login')
    .send({ email: ADMIN_EMAIL, password: PASSWORD });
  expect(adminLogin.status).toBe(200);
  adminToken = adminLogin.body.accessToken as string;

  const userLogin = await request(server())
    .post('/auth/login')
    .send({ email: USER_EMAIL, password: PASSWORD });
  expect(userLogin.status).toBe(200);
  userToken = userLogin.body.accessToken as string;
});

afterAll(async () => {
  if (!ctx) {
    return;
  }
  try {
    if (createdProjectId) {
      await request(server())
        .delete(`/projects/${createdProjectId}`)
        .set('authorization', `Bearer ${adminToken}`);
    }
  } finally {
    try {
      await deleteE2EUser(ctx.prisma, ADMIN_EMAIL);
      await deleteE2EUser(ctx.prisma, USER_EMAIL);
    } finally {
      await ctx.app.close();
    }
  }
});

describe('cache-sync admin access (default-deny guard)', () => {
  it.each(GUARDED_ROUTES)('answers anonymous %s with 401 RFC 7807', async (path) => {
    const response = await request(server()).get(path);

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:auth.required');
    expect(response.body.status).toBe(401);
  });

  it.each(GUARDED_ROUTES)('answers a role: user token on %s with 403 RFC 7807', async (path) => {
    const response = await request(server()).get(path).set('authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(403);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:auth.forbidden');
    expect(response.body.status).toBe(403);
  });
});

describe('GET /health/detailed (admin)', () => {
  it('answers 200 with the report, no-store and no leaked secrets or paths', async () => {
    const response = await adminGet('/health/detailed');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');

    const report = response.body as {
      status: string;
      checks: { database: string; uploads: string };
      cache: Record<string, unknown>;
      uptimeSeconds: number;
      app: { name: string; version: string };
    };
    expect(report.status).toBe('ok');
    expect(report.checks.database).toBe('up');
    expect(report.checks.uploads).toBe('up');
    expect(report.cache).not.toBeNull();
    for (const key of [
      'entries',
      'maxEntries',
      'ttlMs',
      'generation',
      'hits',
      'misses',
      'sets',
      'evictions',
      'expirations',
      'invalidations',
    ]) {
      expect(typeof report.cache[key], `cache.${key}`).toBe('number');
    }
    expect(typeof report.uptimeSeconds).toBe('number');
    expect(report.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(report.app.name).toBe('resume-api');
    expect(typeof report.app.version).toBe('string');

    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain('postgresql://');
    expect(serialized).not.toContain(env.JWT_SECRET);
    expect(serialized).not.toContain(env.ADMIN_PASSWORD);
    expect(serialized).not.toContain(PASSWORD);
    expect(serialized).not.toContain(env.ADMIN_EMAIL);
    expect(serialized).not.toContain(ADMIN_EMAIL);
    expect(serialized).not.toContain(USER_EMAIL);
    expect(serialized).not.toContain('Bearer');
    expect(serialized).not.toContain(resolve(env.UPLOADS_DIR));
    expect(serialized).not.toContain(process.cwd());
  });
});

describe('GET /metrics (admin)', () => {
  it('answers 200 as Prometheus text with cache/process series and no secrets', async () => {
    const response = await adminGet('/metrics');

    expect(response.status).toBe(200);
    expect(
      String(response.headers['content-type'] ?? '').startsWith('text/plain; version=0.0.4'),
    ).toBe(true);
    expect(response.headers['cache-control']).toBe('no-store');

    const text = response.text;
    expect(text).toContain('# HELP');
    expect(text).toContain('# TYPE');
    expect(text).toContain('resume_api_build_info');
    expect(text).toContain('resume_api_cache_entries{namespace="content"}');
    expect(text).toContain('resume_api_cache_hits_total{namespace="content"}');
    expect(text).toContain('resume_api_process_uptime_seconds');
    expect(text).toContain('resume_api_process_resident_memory_bytes');

    expect(text).not.toContain(ADMIN_EMAIL);
    expect(text).not.toContain(env.ADMIN_EMAIL);
    expect(text).not.toContain(env.JWT_SECRET);
    expect(text).not.toContain(env.ADMIN_PASSWORD);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(adminToken);
    expect(text).not.toContain('Bearer');
    expect(text).not.toContain('postgresql://');
    expect(text).not.toContain(resolve(env.UPLOADS_DIR));
    expect(text).not.toContain(process.cwd());
  });
});

describe('public content cache invalidation (end-to-end)', () => {
  it('shows a freshly created project immediately and repeats the cached body', async () => {
    // Initial state may be non-empty in the shared test database; only the
    // shape (a collection always answers 200 with an array) is assumed.
    const initial = await request(server()).get('/public/projects');
    expect(initial.status).toBe(200);
    expect(Array.isArray(initial.body)).toBe(true);

    const created = await request(server())
      .post('/projects')
      .set('authorization', `Bearer ${adminToken}`)
      .send({
        title: PROJECT_TITLE,
        description: { en: 'Cache sync e2e project', ru: 'Проект e2e кэша' },
        techIcons: ['react'],
        image: 'cache-sync-e2e.webp',
        link: 'https://example.com',
        category: 'web',
        status: 'live',
        featured: false,
        year: 2024,
      });
    expect(created.status).toBe(201);
    const projectId = created.body.id as string;
    createdProjectId = projectId;

    try {
      const afterWrite = await request(server()).get('/public/projects');
      expect(afterWrite.status).toBe(200);
      expect(afterWrite.headers['cache-control']).toBe('public, max-age=0, must-revalidate');
      const listed = afterWrite.body as Array<Record<string, unknown>>;
      expect(listed.some((item) => item['id'] === projectId)).toBe(true);
      expect(listed.some((item) => item['title'] === PROJECT_TITLE)).toBe(true);

      // Second read is served from the in-process cache: identical body/headers.
      const cached = await request(server()).get('/public/projects');
      expect(cached.status).toBe(200);
      expect(cached.headers['cache-control']).toBe('public, max-age=0, must-revalidate');
      expect(cached.body).toEqual(afterWrite.body);

      // The repeat read above must have been an in-process cache hit; scrape
      // right after the two anonymous GETs so no competing request intervenes.
      const metrics = await adminGet('/metrics');
      expect(metrics.status).toBe(200);
      const hitLine = /^resume_api_cache_hits_total\{namespace="content"\} (\d+)$/m.exec(
        metrics.text,
      );
      expect(hitLine?.[1]).toBeDefined();
      expect(Number(hitLine?.[1])).toBeGreaterThanOrEqual(1);
    } finally {
      const deleted = await request(server())
        .delete(`/projects/${projectId}`)
        .set('authorization', `Bearer ${adminToken}`);
      expect(deleted.status).toBe(204);
      createdProjectId = undefined;
    }
  });
});
