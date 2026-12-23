import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Env } from '../../config/env';
import type { Prisma } from '../../generated/prisma/client';
import {
  assertE2EDatabase,
  bootApp,
  createE2EUser,
  deleteE2EUser,
  prepareE2EEnv,
  type E2EContext,
} from './e2e-helpers';

const PASSWORD = 'e2e-access-control-password-123';
const EMAIL = `access-control-e2e-${Math.random().toString(36).slice(2, 10)}@e2e.test`;
const USER_EMAIL = `access-control-user-e2e-${Math.random().toString(36).slice(2, 10)}@e2e.test`;

const env: Env = prepareE2EEnv();
let ctx: E2EContext | undefined;
let token: string;
let userToken: string;
// The serialization test upserts the contact singleton; restore it afterwards.
let contactSnapshots: Prisma.ContactContentCreateManyInput[] = [];
let snapshotsCaptured = false;

beforeAll(async () => {
  assertE2EDatabase();
  ctx = await bootApp(env);
  await createE2EUser(ctx.prisma, EMAIL, PASSWORD);
  await createE2EUser(ctx.prisma, USER_EMAIL, PASSWORD, 'USER');

  const login = await request(ctx.app.getHttpServer())
    .post('/auth/login')
    .send({ email: EMAIL, password: PASSWORD });
  expect(login.status).toBe(200);
  token = login.body.accessToken as string;

  const userLogin = await request(ctx.app.getHttpServer())
    .post('/auth/login')
    .send({ email: USER_EMAIL, password: PASSWORD });
  expect(userLogin.status).toBe(200);
  userToken = userLogin.body.accessToken as string;

  const contactRows = await ctx.prisma.contactContent.findMany();
  contactSnapshots = contactRows as unknown as Prisma.ContactContentCreateManyInput[];
  snapshotsCaptured = true;
});

afterAll(async () => {
  if (!ctx) {
    return;
  }
  try {
    if (snapshotsCaptured) {
      await ctx.prisma.contactContent.deleteMany({});
      if (contactSnapshots.length > 0) {
        await ctx.prisma.contactContent.createMany({ data: contactSnapshots });
      }
    }
  } finally {
    await deleteE2EUser(ctx.prisma, EMAIL);
    await deleteE2EUser(ctx.prisma, USER_EMAIL);
    await ctx.app.close();
  }
});

function server() {
  return ctx!.app.getHttpServer();
}

const MISSING_UUID = '00000000-0000-4000-8000-000000000000';

/**
 * Every admin content mutation. Supertest binds the server address on
 * dispatch, so each builder constructs its request lazily.
 */
function adminMutations(): Array<() => request.Test> {
  return [
    () => request(server()).post('/projects').send({}),
    () => request(server()).put(`/projects/${MISSING_UUID}`).send({}),
    () => request(server()).delete(`/projects/${MISSING_UUID}`),
    () => request(server()).put('/skills').send({}),
    () => request(server()).delete('/skills/missing-category'),
    () => request(server()).post('/jobs').send({}),
    () => request(server()).put(`/jobs/${MISSING_UUID}`).send({}),
    () => request(server()).delete(`/jobs/${MISSING_UUID}`),
    () => request(server()).put('/technologies').send({}),
    () => request(server()).delete('/technologies/missing-key'),
    () => request(server()).put('/about').send({}),
    () => request(server()).put('/contact').send({}),
    () => request(server()).put('/site/settings').send({}),
    () => request(server()).post('/content/import').send({}),
    () => request(server()).patch(`/contact/messages/${MISSING_UUID}`).send({}),
  ];
}

type AnonymousRoute = { method: 'get' | 'post'; path: string };

// Admin routes: these are NOT the `/public/*` read model, so they stay guarded.
const DATA_ROUTES: AnonymousRoute[] = [
  { method: 'get', path: '/about' },
  { method: 'get', path: '/contact' },
  { method: 'get', path: '/projects' },
  { method: 'get', path: '/skills' },
  { method: 'get', path: '/jobs' },
  { method: 'get', path: '/technologies' },
  { method: 'get', path: '/site/settings' },
  { method: 'get', path: '/assets/x' },
  { method: 'get', path: '/health/detailed' },
  { method: 'get', path: '/metrics' },
  { method: 'post', path: '/content/import' },
];

// The new anonymous read model: 200 when content exists, 204 when a singleton
// is unconfigured. Both are acceptable; neither may be 401/403.
const PUBLIC_ROUTES = [
  '/public/about',
  '/public/contact',
  '/public/projects',
  '/public/skills',
  '/public/jobs',
  '/public/technologies',
  '/public/site-settings',
];

describe('default-deny anonymous access', () => {
  it.each(DATA_ROUTES)(
    '$method $path answers 401 RFC 7807 problem+json',
    async ({ method, path }) => {
      const response =
        method === 'post' ? await request(server()).post(path) : await request(server()).get(path);

      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.body.status).toBe(401);
      expect(response.body.type).toBe('urn:resume-api:auth.required');
      expect(response.body).not.toHaveProperty('resumeUrl');
      expect(response.body).not.toHaveProperty('fullName');
      expect(response.body).not.toHaveProperty('key');
    },
  );

  it('keeps the health probes anonymous', async () => {
    expect((await request(server()).get('/health/live')).status).toBe(200);
    expect((await request(server()).get('/health/ready')).status).toBe(200);
  });

  it.each(PUBLIC_ROUTES)('serves %s anonymously with 200 or 204 (never 401/403)', async (path) => {
    const response = await request(server()).get(path);
    expect([200, 204]).toContain(response.status);
    expect(response.headers['content-type'] ?? '').not.toContain('application/problem+json');
  });

  it('rejects anonymous admin mutations with 401', async () => {
    // Build each request lazily: supertest binds the server address on dispatch,
    // so eager construction in an array leaves later requests with a null address.
    const mutations = adminMutations();

    for (const mutation of mutations) {
      const response = await mutation();
      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.body.type).toBe('urn:resume-api:auth.required');
    }
  });

  it('rejects a role: user token on admin mutations with 403', async () => {
    const mutations = adminMutations();

    for (const mutation of mutations) {
      const response = await mutation().set('authorization', `Bearer ${userToken}`);
      expect(response.status).toBe(403);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.body.type).toBe('urn:resume-api:auth.forbidden');
    }
  });

  it('serves media anonymously (missing key is 404, not 401)', async () => {
    const response = await request(server()).get('/media/x.webp');
    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
  });

  it('allows an admin token to read content (JSON object or JSON null)', async () => {
    const response = await request(server()).get('/about').set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body === null || typeof response.body === 'object').toBe(true);
  });

  it('serializes admin content as plain props objects (no aggregate `props` wrapper)', async () => {
    // One mutation: upsert the contact singleton so the following GET is not null.
    const mutation = await request(server())
      .put('/contact')
      .set('authorization', `Bearer ${token}`)
      .send({
        email: 'serialization-e2e@e2e.test',
        texts: { intro: { en: 'Intro', ru: 'Интро' } },
        formTexts: { name: { en: 'Name', ru: 'Имя' } },
        socialLinks: { github: { name: 'GitHub', href: 'https://github.com/example' } },
      });
    expect(mutation.status).toBe(200);
    expect(mutation.body).not.toHaveProperty('props');

    for (const path of ['/contact', '/projects', '/skills', '/jobs', '/technologies']) {
      const response = await request(server()).get(path).set('authorization', `Bearer ${token}`);
      expect(response.status).toBe(200);
      expect(response.body).not.toHaveProperty('props');
      const body: unknown = response.body;
      if (Array.isArray(body)) {
        for (const item of body) {
          expect(item).not.toHaveProperty('props');
        }
      }
    }
  });

  it('authenticates a role: user account but rejects it on admin-only reads with 403', async () => {
    const me = await request(server()).get('/auth/me').set('authorization', `Bearer ${userToken}`);
    expect(me.status).toBe(200);
    expect(me.body.role).toBe('user');
    // E5 defaults on a fixture created without explicit preferences.
    expect(me.body.theme).toBe('light');
    expect(me.body.language).toBe('en');

    const forbidden = await request(server())
      .get('/about')
      .set('authorization', `Bearer ${userToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers['content-type']).toContain('application/problem+json');
    expect(forbidden.body.status).toBe(403);
    expect(forbidden.body.type).toBe('urn:resume-api:auth.forbidden');
  });

  it('rejects a tampered token and a missing token with 401', async () => {
    const tampered = await request(server())
      .get('/about')
      .set('authorization', `Bearer ${token}.tampered`);
    expect(tampered.status).toBe(401);
    expect(tampered.body.type).toBe('urn:resume-api:auth.required');

    const missing = await request(server()).get('/about');
    expect(missing.status).toBe(401);
  });
});
