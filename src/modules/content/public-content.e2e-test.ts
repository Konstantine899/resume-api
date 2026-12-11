import { randomBytes } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import type { Env } from '../../config/env';
import { Prisma } from '../../generated/prisma/client';
import {
  assertE2EDatabase,
  bootApp,
  createE2EUser,
  deleteE2EUser,
  prepareE2EEnv,
  type E2EContext,
} from '../auth/e2e-helpers';
import {
  publicAboutSchema,
  publicContactSchema,
  publicJobsSchema,
  publicProjectsSchema,
  publicSiteSettingsSchema,
  publicSkillsSchema,
  publicTechnologiesSchema,
} from './presentation/public-content.schema';

/**
 * Anonymous `/public/*` read model (epic E1). Collection fixtures are created
 * through the admin HTTP API; singletons (about/contact/site-settings) have no
 * delete endpoint, so they are snapshotted and restored around the suite.
 *
 * Response body sizes are verified manually with the documented curl commands,
 * not here: this suite asserts shapes and headers, not byte budgets.
 */
const PASSWORD = 'e2e-public-content-password-123';
const EMAIL = `public-content-e2e-${Math.random().toString(36).slice(2, 10)}@e2e.test`;
const SUFFIX = randomBytes(4).toString('hex');

const env: Env = prepareE2EEnv();
let ctx: E2EContext | undefined;
let token: string;

// Collection fixtures (created via admin API, deleted via admin API).
let projectId: string | undefined;
let jobId: string | undefined;
let skillCategory: string | undefined;
let technologyKey: string | undefined;

// Singleton snapshots used for snapshot-and-restore.
let snapshotsCaptured = false;
let aboutSnapshots: Prisma.AboutContentCreateManyInput[] = [];
let contactSnapshots: Prisma.ContactContentCreateManyInput[] = [];
let siteSettingsSnapshots: Prisma.SiteSettingsCreateManyInput[] = [];

interface PublicRoute {
  path: string;
  schema: ZodType;
  /** true for singletons (200 when configured, 204 when missing). */
  nullable: boolean;
}

const ROUTES: PublicRoute[] = [
  { path: '/public/about', schema: publicAboutSchema, nullable: true },
  { path: '/public/contact', schema: publicContactSchema, nullable: true },
  { path: '/public/projects', schema: publicProjectsSchema, nullable: false },
  { path: '/public/skills', schema: publicSkillsSchema, nullable: false },
  { path: '/public/jobs', schema: publicJobsSchema, nullable: false },
  { path: '/public/technologies', schema: publicTechnologiesSchema, nullable: false },
  { path: '/public/site-settings', schema: publicSiteSettingsSchema, nullable: true },
];

const FORBIDDEN_KEYS = ['props', 'updatedAt', 'createdAt', 'expectedUpdatedAt'];

function server() {
  return ctx!.app.getHttpServer();
}

/** Recursively fails if any public body carries an admin/aggregate-internal key. */
function assertNoAdminKeys(value: unknown, path = '$'): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoAdminKeys(item, `${path}[${index}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      expect(FORBIDDEN_KEYS, `forbidden key "${key}" at ${path}`).not.toContain(key);
      assertNoAdminKeys((value as Record<string, unknown>)[key], `${path}.${key}`);
    }
  }
}

async function snapshotAndClearSingletons(): Promise<void> {
  const aboutRows = await ctx!.prisma.aboutContent.findMany();
  const contactRows = await ctx!.prisma.contactContent.findMany();
  const siteRows = await ctx!.prisma.siteSettings.findMany();
  aboutSnapshots = aboutRows as unknown as Prisma.AboutContentCreateManyInput[];
  contactSnapshots = contactRows as unknown as Prisma.ContactContentCreateManyInput[];
  siteSettingsSnapshots = siteRows as unknown as Prisma.SiteSettingsCreateManyInput[];
  snapshotsCaptured = true;

  await ctx!.prisma.aboutContent.deleteMany({});
  await ctx!.prisma.contactContent.deleteMany({});
  await ctx!.prisma.siteSettings.deleteMany({});
}

async function restoreSingletons(): Promise<void> {
  if (!snapshotsCaptured || !ctx) {
    return;
  }
  await ctx.prisma.aboutContent.deleteMany({});
  await ctx.prisma.contactContent.deleteMany({});
  await ctx.prisma.siteSettings.deleteMany({});
  if (aboutSnapshots.length > 0) {
    // Prisma needs `DbNull` (not a bare `null`) for empty nullable JSON columns.
    const aboutRestore = aboutSnapshots.map((row) => ({
      ...row,
      statLabels: row.statLabels ?? Prisma.DbNull,
      ctaLabel: row.ctaLabel ?? Prisma.DbNull,
      stack: row.stack ?? Prisma.DbNull,
    }));
    await ctx.prisma.aboutContent.createMany({ data: aboutRestore });
  }
  if (contactSnapshots.length > 0) {
    await ctx.prisma.contactContent.createMany({ data: contactSnapshots });
  }
  if (siteSettingsSnapshots.length > 0) {
    await ctx.prisma.siteSettings.createMany({ data: siteSettingsSnapshots });
  }
}

async function createCollectionFixtures(): Promise<void> {
  const project = await request(server())
    .post('/projects')
    .set('authorization', `Bearer ${token}`)
    .send({
      title: `Public E2E Project ${SUFFIX}`,
      description: { en: 'Public project', ru: 'Публичный проект' },
      techIcons: ['react'],
      image: 'public-e2e.webp',
      link: 'https://example.com',
      category: 'web',
      status: 'live',
      featured: true,
      year: 2024,
    });
  expect(project.status).toBe(201);
  projectId = project.body.id as string;

  skillCategory = `publice2e-${SUFFIX}`;
  const skill = await request(server())
    .put('/skills')
    .set('authorization', `Bearer ${token}`)
    .send({ category: skillCategory, categoryName: 'Public E2E', technologies: [] });
  expect(skill.status).toBe(200);

  const job = await request(server())
    .post('/jobs')
    .set('authorization', `Bearer ${token}`)
    .send({
      company: `Public E2E Co ${SUFFIX}`,
      position: { en: 'Engineer', ru: 'Инженер' },
      period: '2020 - 2024',
      startDate: '2020-01-01T00:00:00.000Z',
      description: { en: ['Built things'], ru: ['Строил вещи'] },
      technologies: ['typescript'],
      location: 'Remote',
      current: false,
      employmentType: 'Full-time',
      level: 'Senior',
      featured: true,
    });
  expect(job.status).toBe(201);
  jobId = job.body.id as string;

  technologyKey = `publice2e-${SUFFIX}`;
  const technology = await request(server())
    .put('/technologies')
    .set('authorization', `Bearer ${token}`)
    .send({ key: technologyKey, url: 'https://example.com', invertInDark: false });
  expect(technology.status).toBe(200);
}

async function deleteCollectionFixtures(): Promise<void> {
  if (projectId) {
    await request(server())
      .delete(`/projects/${projectId}`)
      .set('authorization', `Bearer ${token}`);
  }
  if (jobId) {
    await request(server()).delete(`/jobs/${jobId}`).set('authorization', `Bearer ${token}`);
  }
  if (skillCategory) {
    await request(server())
      .delete(`/skills/${encodeURIComponent(skillCategory)}`)
      .set('authorization', `Bearer ${token}`);
  }
  if (technologyKey) {
    await request(server())
      .delete(`/technologies/${encodeURIComponent(technologyKey)}`)
      .set('authorization', `Bearer ${token}`);
  }
}

async function createSingletons(): Promise<void> {
  const about = await request(server())
    .put('/about')
    .set('authorization', `Bearer ${token}`)
    .send({
      fullName: `Public E2E ${SUFFIX}`,
      descriptions: [{ en: 'Public about', ru: 'Публичное о себе' }],
      stats: {},
      ctaLabel: null,
    });
  expect(about.status).toBe(200);

  const contact = await request(server())
    .put('/contact')
    .set('authorization', `Bearer ${token}`)
    .send({
      email: `public-e2e-${SUFFIX}@e2e.test`,
      texts: { intro: { en: 'Intro', ru: 'Интро' } },
      formTexts: { name: { en: 'Name', ru: 'Имя' } },
      socialLinks: { github: { name: 'GitHub', href: 'https://github.com/example' } },
    });
  expect(contact.status).toBe(200);

  const siteSettings = await request(server())
    .put('/site/settings')
    .set('authorization', `Bearer ${token}`)
    .send({ resumeUrl: 'https://example.com/resume.pdf' });
  expect(siteSettings.status).toBe(200);
}

beforeAll(async () => {
  assertE2EDatabase();
  ctx = await bootApp(env);
  await createE2EUser(ctx.prisma, EMAIL, PASSWORD);
  const login = await request(server())
    .post('/auth/login')
    .send({ email: EMAIL, password: PASSWORD });
  expect(login.status).toBe(200);
  token = login.body.accessToken as string;

  await snapshotAndClearSingletons();
  await createCollectionFixtures();
});

afterAll(async () => {
  if (!ctx) {
    return;
  }
  try {
    await deleteCollectionFixtures();
  } finally {
    try {
      await restoreSingletons();
    } finally {
      await deleteE2EUser(ctx.prisma, EMAIL);
      await ctx.app.close();
    }
  }
});

describe('GET /public/* (anonymous read model)', () => {
  it('answers 204 with an empty non-JSON body for unconfigured singletons', async () => {
    for (const path of ['/public/about', '/public/contact', '/public/site-settings']) {
      const response = await request(server()).get(path);
      expect(response.status, `${path} status`).toBe(204);
      expect(response.text ?? '').toBe('');
      expect(response.headers['content-type'] ?? '').not.toContain('application/json');
    }
  });

  it('lets an admin configure the singletons used below', async () => {
    await createSingletons();
  });

  it.each(ROUTES)('serves $path with a schema-valid body', async ({ path, schema, nullable }) => {
    const response = await request(server()).get(path);
    if (nullable) {
      // Singleton: configured now, so 200, but 204 is the documented miss class.
      expect([200, 204], `${path} status`).toContain(response.status);
    } else {
      // Collection: always 200 (possibly `[]`), never 204.
      expect(response.status, `${path} status`).toBe(200);
    }

    if (response.status === 200) {
      expect(schema.safeParse(response.body).success, `${path} body`).toBe(true);
      expect(response.body).not.toHaveProperty('props');
      assertNoAdminKeys(response.body, path);
    } else {
      expect(response.text ?? '').toBe('');
      expect(response.headers['content-type'] ?? '').not.toContain('application/json');
    }
  });
});

describe('public cache headers', () => {
  it('sets revalidation headers on /public/projects and 304s on ETag', async () => {
    const first = await request(server()).get('/public/projects');
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('public, max-age=0, must-revalidate');
    expect(first.headers.etag).toBeTruthy();
    expect(first.headers['last-modified']).toBeTruthy();

    const cached = await request(server())
      .get('/public/projects')
      .set('if-none-match', first.headers.etag as string);
    expect(cached.status).toBe(304);
    expect(cached.text ?? '').toBe('');
    expect(cached.headers.etag).toBe(first.headers.etag);
  });

  it.each([
    ['/public/contact', publicContactSchema],
    ['/public/about', publicAboutSchema],
  ] as const)('serves %s with headers and 304s on ETag', async (path, schema) => {
    const first = await request(server()).get(path);
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('public, max-age=0, must-revalidate');
    expect(first.headers.etag).toBeTruthy();
    expect(first.headers['last-modified']).toBeTruthy();
    expect(schema.safeParse(first.body).success).toBe(true);

    const cached = await request(server())
      .get(path)
      .set('if-none-match', first.headers.etag as string);
    expect(cached.status).toBe(304);
    expect(cached.text ?? '').toBe('');
  });
});
