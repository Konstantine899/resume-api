import { randomBytes, randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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

/**
 * Admin CRUD contract for content collections and singletons (epic E3).
 * Singletons have no delete endpoint, so about/contact are snapshotted and
 * restored around the suite; collection fixtures are deleted (by API and, as a
 * safety net, by Prisma in `afterAll`).
 */
const PASSWORD = 'e2e-content-crud-password-123';
const RUN = randomBytes(4).toString('hex');
const EMAIL = `content-crud-e2e-${RUN}@e2e.test`;
const VALID_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>';

const env: Env = prepareE2EEnv();
let ctx: E2EContext | undefined;
let token: string;

let snapshotsCaptured = false;
let aboutSnapshots: Prisma.AboutContentCreateManyInput[] = [];
let contactSnapshots: Prisma.ContactContentCreateManyInput[] = [];

const projectIds: string[] = [];
const jobIds: string[] = [];
const skillCategories: string[] = [];
const technologyKeys: string[] = [];

function server() {
  return ctx!.app.getHttpServer();
}

function admin(): string {
  return `Bearer ${token}`;
}

async function restoreSingletons(): Promise<void> {
  if (!snapshotsCaptured || !ctx) {
    return;
  }
  await ctx.prisma.aboutContent.deleteMany({});
  await ctx.prisma.contactContent.deleteMany({});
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
}

async function cleanupCollections(): Promise<void> {
  if (!ctx) {
    return;
  }
  if (projectIds.length > 0) {
    await ctx.prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }
  if (jobIds.length > 0) {
    await ctx.prisma.job.deleteMany({ where: { id: { in: jobIds } } });
  }
  if (skillCategories.length > 0) {
    await ctx.prisma.skillCategory.deleteMany({ where: { category: { in: skillCategories } } });
  }
  if (technologyKeys.length > 0) {
    await ctx.prisma.technology.deleteMany({ where: { key: { in: technologyKeys } } });
  }
}

function projectBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: `CRUD Project ${RUN}`,
    description: { en: 'CRUD project', ru: 'CRUD проект' },
    techIcons: ['react'],
    image: 'crud.webp',
    link: 'https://example.com',
    category: 'web',
    status: 'live',
    metrics: ['1k users'],
    featured: false,
    year: 2024,
    ...overrides,
  };
}

function jobBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    company: `CRUD Co ${RUN}`,
    position: { en: 'Engineer', ru: 'Инженер' },
    period: '2020 - 2024',
    startDate: '2020-01-01T00:00:00.000Z',
    description: { en: ['Built things'], ru: ['Строил вещи'] },
    technologies: ['typescript'],
    location: 'Remote',
    current: false,
    employmentType: 'Full-time',
    level: 'Senior',
    featured: false,
    ...overrides,
  };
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

  const aboutRows = await ctx.prisma.aboutContent.findMany();
  const contactRows = await ctx.prisma.contactContent.findMany();
  aboutSnapshots = aboutRows as unknown as Prisma.AboutContentCreateManyInput[];
  contactSnapshots = contactRows as unknown as Prisma.ContactContentCreateManyInput[];
  snapshotsCaptured = true;
  await ctx.prisma.aboutContent.deleteMany({});
  await ctx.prisma.contactContent.deleteMany({});
});

afterAll(async () => {
  if (!ctx) {
    return;
  }
  try {
    await cleanupCollections();
  } finally {
    try {
      await restoreSingletons();
    } finally {
      await deleteE2EUser(ctx.prisma, EMAIL);
      await ctx.app.close();
    }
  }
});

describe('GET /about and GET /contact when unconfigured', () => {
  it.each(['/about', '/contact'])('returns 200 with JSON null for %s', async (path) => {
    const response = await request(server()).get(path).set('authorization', admin());
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.text).toBe('null');
    expect(response.body).toBeNull();
  });
});

describe('PUT /about on an empty database', () => {
  it('rejects a body without fullName with 400 RFC 7807 (not 500)', async () => {
    const response = await request(server()).put('/about').set('authorization', admin()).send({});
    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.status).toBe(400);
    expect(response.body.detail).toBe('About.fullName invalid');
  });

  it('creates a partial document with safe defaults', async () => {
    const created = await request(server())
      .put('/about')
      .set('authorization', admin())
      .send({ fullName: `CRUD ${RUN}` });
    expect(created.status).toBe(200);
    expect(created.body.descriptions).toEqual([]);
    expect(created.body.stats).toEqual({});
    expect(created.body.ctaLabel).toBeNull();

    const fetched = await request(server()).get('/about').set('authorization', admin());
    expect(fetched.status).toBe(200);
    expect(fetched.body.fullName).toBe(`CRUD ${RUN}`);
    expect(fetched.body.descriptions).toEqual([]);
  });

  it('clears portrait when updated with null', async () => {
    const withPortrait = await request(server())
      .put('/about')
      .set('authorization', admin())
      .send({ portrait: 'portrait.webp' });
    expect(withPortrait.status).toBe(200);
    expect(withPortrait.body.portrait).toBe('portrait.webp');

    const cleared = await request(server())
      .put('/about')
      .set('authorization', admin())
      .send({ portrait: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.portrait).toBeUndefined();
  });
});

describe('PUT /contact on an empty database', () => {
  it('rejects a body without email with 400 RFC 7807 (not 500)', async () => {
    const response = await request(server()).put('/contact').set('authorization', admin()).send({});
    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.status).toBe(400);
    expect(response.body.detail).toBe('Contact.email required');
  });

  it('creates a partial document with safe defaults', async () => {
    const created = await request(server())
      .put('/contact')
      .set('authorization', admin())
      .send({ email: `crud-${RUN}@e2e.test` });
    expect(created.status).toBe(200);
    expect(created.body.texts).toEqual({});
    expect(created.body.formTexts).toEqual({});
    expect(created.body.socialLinks).toEqual({});

    const fetched = await request(server()).get('/contact').set('authorization', admin());
    expect(fetched.status).toBe(200);
    expect(fetched.body.email).toBe(`crud-${RUN}@e2e.test`);
  });

  it('rejects an { v, content } envelope with 400', async () => {
    const response = await request(server())
      .put('/contact')
      .set('authorization', admin())
      .send({ v: 1, content: { email: 'envelope@e2e.test' } });
    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:content.validation');
  });
});

describe('projects CRUD', () => {
  let projectId: string | undefined;

  it('POST /projects answers 201', async () => {
    const created = await request(server())
      .post('/projects')
      .set('authorization', admin())
      .send(projectBody());
    expect(created.status).toBe(201);
    expect(typeof created.body.id).toBe('string');
    projectId = created.body.id as string;
    projectIds.push(projectId);
  });

  it('GET /projects/:id answers 200 and 404 for an unknown id', async () => {
    const found = await request(server())
      .get(`/projects/${projectId}`)
      .set('authorization', admin());
    expect(found.status).toBe(200);
    expect(found.body.title).toBe(`CRUD Project ${RUN}`);

    const missing = await request(server())
      .get(`/projects/${randomUUID()}`)
      .set('authorization', admin());
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });

  it('PUT /projects/:id supports partial update, rejects 400 and returns 404 for unknown', async () => {
    const updated = await request(server())
      .put(`/projects/${projectId}`)
      .set('authorization', admin())
      .send({ title: `Updated Project ${RUN}` });
    expect(updated.status).toBe(200);
    expect(updated.body.title).toBe(`Updated Project ${RUN}`);
    expect(updated.body.image).toBe('crud.webp');
    expect(updated.body.category).toBe('web');

    const invalid = await request(server())
      .put(`/projects/${projectId}`)
      .set('authorization', admin())
      .send({ title: 'x' });
    expect(invalid.status).toBe(400);
    expect(invalid.headers['content-type']).toContain('application/problem+json');

    const missing = await request(server())
      .put(`/projects/${randomUUID()}`)
      .set('authorization', admin())
      .send({ title: 'Valid Title' });
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });

  it('PUT /projects/:id accepts nullable category/status/metrics to clear them', async () => {
    const cleared = await request(server())
      .put(`/projects/${projectId}`)
      .set('authorization', admin())
      .send({ category: null, status: null, metrics: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.category).toBeUndefined();
    expect(cleared.body.status).toBeUndefined();
    expect(cleared.body.metrics).toBeUndefined();
  });

  it('DELETE /projects/:id answers 204 and a repeated delete answers 404', async () => {
    const deleted = await request(server())
      .delete(`/projects/${projectId}`)
      .set('authorization', admin());
    expect(deleted.status).toBe(204);
    expect(deleted.text ?? '').toBe('');

    const repeated = await request(server())
      .delete(`/projects/${projectId}`)
      .set('authorization', admin());
    expect(repeated.status).toBe(404);
    expect(repeated.headers['content-type']).toContain('application/problem+json');

    const fetched = await request(server())
      .get(`/projects/${projectId}`)
      .set('authorization', admin());
    expect(fetched.status).toBe(404);
  });
});

describe('jobs CRUD', () => {
  let jobId: string | undefined;

  it('POST /jobs answers 201', async () => {
    const created = await request(server())
      .post('/jobs')
      .set('authorization', admin())
      .send(jobBody());
    expect(created.status).toBe(201);
    expect(typeof created.body.id).toBe('string');
    jobId = created.body.id as string;
    jobIds.push(jobId);
  });

  it('GET /jobs/:id answers 200 and 404 for an unknown id', async () => {
    const found = await request(server()).get(`/jobs/${jobId}`).set('authorization', admin());
    expect(found.status).toBe(200);
    expect(found.body.company).toBe(`CRUD Co ${RUN}`);

    const missing = await request(server())
      .get(`/jobs/${randomUUID()}`)
      .set('authorization', admin());
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });

  it('PUT /jobs/:id supports partial update, rejects 400 and returns 404 for unknown', async () => {
    const updated = await request(server())
      .put(`/jobs/${jobId}`)
      .set('authorization', admin())
      .send({ company: `Updated Co ${RUN}` });
    expect(updated.status).toBe(200);
    expect(updated.body.company).toBe(`Updated Co ${RUN}`);
    expect(updated.body.location).toBe('Remote');

    const invalid = await request(server())
      .put(`/jobs/${jobId}`)
      .set('authorization', admin())
      .send({ position: { en: 'x', ru: 'y' } });
    expect(invalid.status).toBe(400);
    expect(invalid.headers['content-type']).toContain('application/problem+json');

    const missing = await request(server())
      .put(`/jobs/${randomUUID()}`)
      .set('authorization', admin())
      .send({ company: 'Valid Co' });
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });

  it('DELETE /jobs/:id answers 204 and a repeated delete answers 404', async () => {
    const deleted = await request(server()).delete(`/jobs/${jobId}`).set('authorization', admin());
    expect(deleted.status).toBe(204);
    expect(deleted.text ?? '').toBe('');

    const repeated = await request(server()).delete(`/jobs/${jobId}`).set('authorization', admin());
    expect(repeated.status).toBe(404);

    const fetched = await request(server()).get(`/jobs/${jobId}`).set('authorization', admin());
    expect(fetched.status).toBe(404);
  });
});

describe('skills and technologies validation, CRUD and delete status', () => {
  it('PUT /skills rejects invalid bodies with 400', async () => {
    const shortName = await request(server())
      .put('/skills')
      .set('authorization', admin())
      .send({ category: 'crud-invalid', categoryName: 'ab', technologies: [] });
    expect(shortName.status).toBe(400);
    expect(shortName.headers['content-type']).toContain('application/problem+json');

    const duplicateTech = await request(server())
      .put('/skills')
      .set('authorization', admin())
      .send({
        category: 'crud-invalid',
        categoryName: 'CRUD Invalid',
        technologies: [
          { name: 'React', iconSvg: VALID_SVG },
          { name: 'React', iconSvg: VALID_SVG },
        ],
      });
    expect(duplicateTech.status).toBe(400);
  });

  it('PUT /skills accepts techKey/invertInDarkOverride and DELETE answers 204', async () => {
    const category = `crud-${RUN}`;
    skillCategories.push(category);
    const saved = await request(server())
      .put('/skills')
      .set('authorization', admin())
      .send({
        category,
        categoryName: 'CRUD Skills',
        technologies: [
          {
            name: 'React',
            iconSvg: VALID_SVG,
            techKey: 'react',
            invertInDarkOverride: true,
          },
        ],
      });
    expect(saved.status).toBe(200);
    expect(saved.body.technologies[0].techKey).toBe('react');
    expect(saved.body.technologies[0].invertInDarkOverride).toBe(true);

    const listed = await request(server()).get('/skills').set('authorization', admin());
    expect(listed.status).toBe(200);
    const persisted = (
      listed.body as Array<{
        category: string;
        technologies: Array<{ techKey?: string; invertInDarkOverride?: boolean }>;
      }>
    ).find((item) => item.category === category);
    expect(persisted).toBeDefined();
    expect(persisted?.technologies[0].techKey).toBe('react');
    expect(persisted?.technologies[0].invertInDarkOverride).toBe(true);

    const deleted = await request(server())
      .delete(`/skills/${encodeURIComponent(category)}`)
      .set('authorization', admin());
    expect(deleted.status).toBe(204);
    expect(deleted.text ?? '').toBe('');

    const repeated = await request(server())
      .delete(`/skills/${encodeURIComponent(category)}`)
      .set('authorization', admin());
    expect(repeated.status).toBe(404);
    expect(repeated.headers['content-type']).toContain('application/problem+json');
  });

  it('DELETE /skills/:category returns 404 for an unknown category', async () => {
    const missing = await request(server())
      .delete('/skills/no-such-category')
      .set('authorization', admin());
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });

  it('PUT /technologies rejects invalid key/url with 400', async () => {
    const badKey = await request(server())
      .put('/technologies')
      .set('authorization', admin())
      .send({ key: 'Bad Key', url: 'https://example.com' });
    expect(badKey.status).toBe(400);
    expect(badKey.headers['content-type']).toContain('application/problem+json');

    const badUrl = await request(server())
      .put('/technologies')
      .set('authorization', admin())
      .send({ key: `bad-url-${RUN}`, url: 'javascript:alert(1)' });
    expect(badUrl.status).toBe(400);

    const missingUrl = await request(server())
      .put('/technologies')
      .set('authorization', admin())
      .send({ key: `missing-url-${RUN}` });
    expect(missingUrl.status).toBe(400);
    expect(missingUrl.headers['content-type']).toContain('application/problem+json');
  });

  it('PUT /technologies merges partial updates and DELETE answers 204', async () => {
    const key = `crud-${RUN}`;
    technologyKeys.push(key);
    const created = await request(server())
      .put('/technologies')
      .set('authorization', admin())
      .send({ key, url: 'https://example.com', invertInDark: true });
    expect(created.status).toBe(200);
    expect(created.body.invertInDark).toBe(true);

    const updated = await request(server())
      .put('/technologies')
      .set('authorization', admin())
      .send({ key, url: 'https://example.com/v2' });
    expect(updated.status).toBe(200);
    expect(updated.body.url).toBe('https://example.com/v2');
    expect(updated.body.invertInDark).toBe(true);

    const merged = await request(server())
      .put('/technologies')
      .set('authorization', admin())
      .send({ key });
    expect(merged.status).toBe(200);
    expect(merged.body.url).toBe('https://example.com/v2');
    expect(merged.body.invertInDark).toBe(true);

    const listed = await request(server()).get('/technologies').set('authorization', admin());
    expect(listed.status).toBe(200);
    const persisted = (
      listed.body as Array<{ key: string; url: string; invertInDark?: boolean }>
    ).find((item) => item.key === key);
    expect(persisted).toBeDefined();
    expect(persisted?.url).toBe('https://example.com/v2');
    expect(persisted?.invertInDark).toBe(true);

    const deleted = await request(server())
      .delete(`/technologies/${encodeURIComponent(key)}`)
      .set('authorization', admin());
    expect(deleted.status).toBe(204);
    expect(deleted.text ?? '').toBe('');

    const repeated = await request(server())
      .delete(`/technologies/${encodeURIComponent(key)}`)
      .set('authorization', admin());
    expect(repeated.status).toBe(404);
    expect(repeated.headers['content-type']).toContain('application/problem+json');
  });

  it('DELETE /technologies/:key returns 404 for an unknown key', async () => {
    const missing = await request(server())
      .delete('/technologies/no-such-key')
      .set('authorization', admin());
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/problem+json');
  });
});
