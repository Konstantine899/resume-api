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
} from '../auth/e2e-helpers';
import { publicContactSchema } from './presentation/public-content.schema';

/**
 * Social-link href scheme validation (epic E1, stage 5). The contact singleton
 * has no delete endpoint, so it is snapshotted and restored around the suite.
 */
const PASSWORD = 'e2e-contact-password-123';
const EMAIL = `contact-e2e-${Math.random().toString(36).slice(2, 10)}@e2e.test`;

const env: Env = prepareE2EEnv();
let ctx: E2EContext | undefined;
let token: string;
let contactSnapshots: Prisma.ContactContentCreateManyInput[] = [];
let snapshotsCaptured = false;

function server() {
  return ctx!.app.getHttpServer();
}

const baseContact = {
  email: 'contact-e2e@e2e.test',
  texts: { intro: { en: 'Intro', ru: 'Интро' } },
  formTexts: { name: { en: 'Name', ru: 'Имя' } },
};

async function restoreContact(): Promise<void> {
  if (!snapshotsCaptured || !ctx) {
    return;
  }
  await ctx.prisma.contactContent.deleteMany({});
  if (contactSnapshots.length > 0) {
    await ctx.prisma.contactContent.createMany({ data: contactSnapshots });
  }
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

  const rows = await ctx.prisma.contactContent.findMany();
  contactSnapshots = rows as unknown as Prisma.ContactContentCreateManyInput[];
  snapshotsCaptured = true;
});

afterAll(async () => {
  if (!ctx) {
    return;
  }
  try {
    await restoreContact();
  } finally {
    await deleteE2EUser(ctx.prisma, EMAIL);
    await ctx.app.close();
  }
});

describe('PUT /contact validates social-link href schemes', () => {
  it.each([
    ['javascript:alert(1)', 'javascript scheme'],
    ['data:text/html,<script>alert(1)</script>', 'data scheme'],
    ['//evil.example', 'protocol-relative'],
    ['ftp://example.com/file', 'ftp scheme'],
  ])('rejects %s (%s) with 400 RFC 7807', async (href) => {
    const response = await request(server())
      .put('/contact')
      .set('authorization', `Bearer ${token}`)
      .send({ ...baseContact, socialLinks: { link: { name: 'Link', href } } });

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.status).toBe(400);
    expect(response.body.type).toBe('urn:resume-api:content.validation');
  });

  it('accepts an https href and exposes it through /public/contact', async () => {
    const accepted = await request(server())
      .put('/contact')
      .set('authorization', `Bearer ${token}`)
      .send({
        ...baseContact,
        socialLinks: { site: { name: 'Site', href: 'https://example.com' } },
      });
    expect(accepted.status).toBe(200);
    expect(accepted.body).not.toHaveProperty('props');

    const publicContact = await request(server()).get('/public/contact');
    expect(publicContact.status).toBe(200);
    expect(publicContactSchema.safeParse(publicContact.body).success).toBe(true);
    expect(publicContact.body).not.toHaveProperty('props');
    expect(publicContact.body.socialLinks.site.href).toBe('https://example.com');
  });
});
