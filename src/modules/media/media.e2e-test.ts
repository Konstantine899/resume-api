import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import request from 'supertest';
import sharp from 'sharp';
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
import { collectMediaReferenceKeys } from './infrastructure/media-reference-keys';

const uploadsDir = mkdtempSync(join(tmpdir(), 'resume-media-e2e-'));

const PASSWORD = 'e2e-media-password-123';
const EMAIL = `media-e2e-${randomBytes(6).toString('hex')}@e2e.test`;
const ABOUT_NAME = `Media E2E ${randomBytes(4).toString('hex')}`;

const env: Env = prepareE2EEnv({ UPLOADS_DIR: uploadsDir });
let ctx: E2EContext;
let token: string;

function server() {
  return ctx.app.getHttpServer();
}

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 80, b: 160 } },
  })
    .png()
    .toBuffer();
}

async function upload(
  kind: 'portrait' | 'icon' = 'portrait',
  width = 1200,
  height = 900,
): Promise<request.Response> {
  return request(server())
    .post(`/media?kind=${kind}`)
    .set('authorization', `Bearer ${token}`)
    .attach('file', await png(width, height), { filename: 'image.png', contentType: 'image/png' });
}

beforeAll(async () => {
  assertE2EDatabase();
  ctx = await bootApp(env);
  await createE2EUser(ctx.prisma, EMAIL, PASSWORD);
  const login = await request(server())
    .post('/auth/login')
    .send({ email: EMAIL, password: PASSWORD });
  token = login.body.accessToken as string;
});

afterAll(async () => {
  if (!ctx) {
    rmSync(uploadsDir, { recursive: true, force: true });
    return;
  }
  try {
    await ctx.prisma.aboutContent.deleteMany({ where: { fullName: ABOUT_NAME } });
    await deleteE2EUser(ctx.prisma, EMAIL);
  } finally {
    await ctx.app.close();
    rmSync(uploadsDir, { recursive: true, force: true });
  }
});

describe('POST /media (plan WU-2)', () => {
  it('requires an admin token and a valid kind', async () => {
    const anonymous = await request(server())
      .post('/media?kind=portrait')
      .attach('file', await png(1200, 900), { filename: 'image.png', contentType: 'image/png' });
    expect(anonymous.status).toBe(401);

    const wrongKind = await request(server())
      .post('/media?kind=banner')
      .set('authorization', `Bearer ${token}`)
      .attach('file', await png(1200, 900), { filename: 'image.png', contentType: 'image/png' });
    expect(wrongKind.status).toBe(400);
  });

  it('returns { key, width, height, variants } and rejects portraits below 960px', async () => {
    const response = await upload();
    expect(response.status).toBe(201);
    expect(response.body.key).toMatch(/^[0-9a-f-]{36}\.webp$/);
    expect(response.body.width).toBe(1200);
    expect(response.body.height).toBe(900);
    expect(response.body.variants.map((variant: { width: number }) => variant.width)).toEqual([
      320, 640, 960,
    ]);

    const tooSmall = await upload('portrait', 900, 600);
    expect(tooSmall.status).toBe(400);
  });

  it('accepts SVG only as an icon', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>');
    const icon = await request(server())
      .post('/media?kind=icon')
      .set('authorization', `Bearer ${token}`)
      .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });

    expect(icon.status).toBe(201);
    expect(icon.body.key).toMatch(/\.svg$/);
    expect(icon.body.variants).toEqual([]);

    const asPortrait = await request(server())
      .post('/media?kind=portrait')
      .set('authorization', `Bearer ${token}`)
      .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });
    expect(asPortrait.status).toBe(415);
  });
});

describe('GET /media/:key (plan D7)', () => {
  it('serves immutable WebP bytes, honours the ETag, and 404s unknown keys', async () => {
    const created = await upload();
    const key = created.body.key as string;

    const image = await request(server())
      .get(`/media/${key}`)
      .set('authorization', `Bearer ${token}`);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toContain('image/webp');
    expect(image.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.headers.etag).toBeTruthy();

    const cached = await request(server())
      .get(`/media/${key}`)
      .set('authorization', `Bearer ${token}`)
      .set('if-none-match', image.headers.etag);
    expect(cached.status).toBe(304);
    expect(cached.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(cached.headers.etag).toBe(image.headers.etag);
    expect(cached.headers['x-content-type-options']).toBe('nosniff');

    const variant = await request(server())
      .get(`/media/${key.replace(/\.webp$/, '-320.webp')}`)
      .set('authorization', `Bearer ${token}`);
    expect(variant.status).toBe(200);

    expect(
      (
        await request(server())
          .get(`/media/${key.replace(/\.webp$/, '-9999.webp')}`)
          .set('authorization', `Bearer ${token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(server())
          .get('/media/..%2F..%2Fpackage.json')
          .set('authorization', `Bearer ${token}`)
      ).status,
    ).toBe(404);
    expect(
      (await request(server()).get('/media/not-a-key.webp').set('authorization', `Bearer ${token}`))
        .status,
    ).toBe(404);
  });

  it('serves SVG with a sandbox CSP', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>');
    const created = await request(server())
      .post('/media?kind=icon')
      .set('authorization', `Bearer ${token}`)
      .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });

    const served = await request(server())
      .get(`/media/${created.body.key as string}`)
      .set('authorization', `Bearer ${token}`);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/svg+xml');
    expect(served.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
  });

  it('serves media anonymously with public cache + CORP, and honours ETag', async () => {
    const created = await upload();
    const key = created.body.key as string;

    const anonymous = await request(server()).get(`/media/${key}`);
    expect(anonymous.status).toBe(200);
    expect(anonymous.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(anonymous.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(anonymous.headers.etag).toBeTruthy();

    const cached = await request(server())
      .get(`/media/${key}`)
      .set('if-none-match', anonymous.headers.etag);
    expect(cached.status).toBe(304);
    expect(cached.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    // Clean up the anonymous fixture with an admin token.
    await request(server()).delete(`/media/${key}`).set('authorization', `Bearer ${token}`);
  });
});

describe('DELETE /media/:key', () => {
  it('rejects an anonymous DELETE with 401', async () => {
    const created = await upload();
    const key = created.body.key as string;

    const anonymous = await request(server()).delete(`/media/${key}`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.type).toBe('urn:resume-api:auth.required');

    // The image survived the rejected delete; clean it up as admin.
    const survived = await request(server())
      .get(`/media/${key}`)
      .set('authorization', `Bearer ${token}`);
    expect(survived.status).toBe(200);
    await request(server()).delete(`/media/${key}`).set('authorization', `Bearer ${token}`);
  });

  it('deletes an unreferenced base key with its variants', async () => {
    const created = await upload();
    const key = created.body.key as string;
    const variantKey = key.replace(/\.webp$/, '-640.webp');

    expect(
      (await request(server()).delete(`/media/${key}`).set('authorization', `Bearer ${token}`))
        .status,
    ).toBe(204);
    expect(
      (await request(server()).get(`/media/${key}`).set('authorization', `Bearer ${token}`)).status,
    ).toBe(404);
    expect(
      (await request(server()).get(`/media/${variantKey}`).set('authorization', `Bearer ${token}`))
        .status,
    ).toBe(404);
  });

  it('refuses to delete a key still referenced by a document', async () => {
    const created = await upload();
    const key = created.body.key as string;
    const aboutId = `media-e2e-${randomBytes(6).toString('hex')}`;
    await ctx.prisma.aboutContent.create({
      data: { id: aboutId, fullName: ABOUT_NAME, descriptions: [], stats: {}, portrait: key },
    });

    const blocked = await request(server())
      .delete(`/media/${key}`)
      .set('authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(409);
    expect(
      (await request(server()).get(`/media/${key}`).set('authorization', `Bearer ${token}`)).status,
    ).toBe(200);

    await ctx.prisma.aboutContent.deleteMany({ where: { id: aboutId } });
    expect(
      (await request(server()).delete(`/media/${key}`).set('authorization', `Bearer ${token}`))
        .status,
    ).toBe(204);
  });
});

describe('media references from technologies and skills (plan §6.5)', () => {
  it('keeps a base key referenced by a technology URL and a skill icon', async () => {
    const suffix = randomBytes(4).toString('hex');
    const technologyKey = `e2e-media-${suffix}`;
    const skillCategory = `e2e-media-skill-${suffix}`;
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>');
    let keyA: string | undefined;
    let keyB: string | undefined;

    try {
      // a. Upload SVG icon → base key A with no variants.
      const first = await request(server())
        .post('/media?kind=icon')
        .set('authorization', `Bearer ${token}`)
        .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });
      expect(first.status).toBe(201);
      keyA = first.body.key as string;
      expect(keyA).toMatch(/^[0-9a-f-]{36}\.svg$/);
      expect(first.body.variants).toEqual([]);

      // b. Reference A from a technology row.
      const tech = await request(server())
        .put('/technologies')
        .set('authorization', `Bearer ${token}`)
        .send({ key: technologyKey, url: keyA, invertInDark: false });
      expect(tech.status).toBe(200);
      expect(tech.body.url).toBe(keyA);

      // c. Public read returns the flat, admin-free shape.
      const publicTech = await request(server()).get('/public/technologies');
      expect(publicTech.status).toBe(200);
      const techItem = (publicTech.body as Array<Record<string, unknown>>).find(
        (item) => item['key'] === technologyKey,
      );
      expect(techItem).toBeDefined();
      expect(techItem?.['url']).toBe(keyA);
      expect(techItem?.['props']).toBeUndefined();
      expect(techItem?.['updatedAt']).toBeUndefined();

      // d. Media A is served anonymously with immutable caching and a strong ETag.
      const served = await request(server()).get(`/media/${keyA}`);
      expect(served.status).toBe(200);
      expect(served.headers['cache-control']).toContain('immutable');
      expect(served.headers.etag).toBeTruthy();
      expect(String(served.headers.etag).startsWith('W/')).toBe(false);

      // e. A second upload yields a distinct key B.
      const second = await request(server())
        .post('/media?kind=icon')
        .set('authorization', `Bearer ${token}`)
        .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });
      expect(second.status).toBe(201);
      keyB = second.body.key as string;
      expect(keyB).not.toBe(keyA);

      // f. Reference B from a skill entry.
      const skill = await request(server())
        .put('/skills')
        .set('authorization', `Bearer ${token}`)
        .send({
          category: skillCategory,
          categoryName: 'E2E Media',
          technologies: [{ name: 'React', iconSvg: keyB }],
        });
      expect(skill.status).toBe(200);

      // g. Public skills carry the icon key unchanged.
      const publicSkills = await request(server()).get('/public/skills');
      expect(publicSkills.status).toBe(200);
      const category = (publicSkills.body as Array<Record<string, unknown>>).find(
        (item) => item['category'] === skillCategory,
      );
      expect(category).toBeDefined();
      const publicTechList = category?.['technologies'] as Array<Record<string, unknown>>;
      expect(publicTechList[0]?.['iconSvg']).toBe(keyB);

      // h. B is referenced, so DELETE refuses and the reference collector agrees.
      const blocked = await request(server())
        .delete(`/media/${keyB}`)
        .set('authorization', `Bearer ${token}`);
      expect(blocked.status).toBe(409);
      expect((await request(server()).get(`/media/${keyB}`)).status).toBe(200);
      expect((await collectMediaReferenceKeys(ctx.prisma)).has(keyB)).toBe(true);

      // i. Inline safe SVG (trimmed) and an https URL are both preserved.
      const inlineSvg = '  <svg xmlns="http://www.w3.org/2000/svg"></svg>  ';
      const inline = await request(server())
        .put('/skills')
        .set('authorization', `Bearer ${token}`)
        .send({
          category: skillCategory,
          categoryName: 'E2E Media',
          technologies: [{ name: 'React', iconSvg: inlineSvg }],
        });
      expect(inline.status).toBe(200);
      expect((inline.body.technologies as Array<Record<string, unknown>>)[0]?.['iconSvg']).toBe(
        '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      );

      const external = await request(server())
        .put('/skills')
        .set('authorization', `Bearer ${token}`)
        .send({
          category: skillCategory,
          categoryName: 'E2E Media',
          technologies: [{ name: 'React', iconSvg: 'https://example.com/icon.svg' }],
        });
      expect(external.status).toBe(200);
      expect((external.body.technologies as Array<Record<string, unknown>>)[0]?.['iconSvg']).toBe(
        'https://example.com/icon.svg',
      );

      // j. Drop the references first, then both uploads delete cleanly: B is already
      // unreferenced after step i, A only after the technology row is gone.
      expect(
        (await request(server()).delete(`/media/${keyB}`).set('authorization', `Bearer ${token}`))
          .status,
      ).toBe(204);
      keyB = undefined;
      await request(server())
        .delete(`/technologies/${encodeURIComponent(technologyKey)}`)
        .set('authorization', `Bearer ${token}`);
      expect(
        (await request(server()).delete(`/media/${keyA}`).set('authorization', `Bearer ${token}`))
          .status,
      ).toBe(204);
      keyA = undefined;
    } finally {
      await request(server())
        .delete(`/skills/${encodeURIComponent(skillCategory)}`)
        .set('authorization', `Bearer ${token}`);
      await request(server())
        .delete(`/technologies/${encodeURIComponent(technologyKey)}`)
        .set('authorization', `Bearer ${token}`);
      if (keyB) {
        await request(server()).delete(`/media/${keyB}`).set('authorization', `Bearer ${token}`);
      }
      if (keyA) {
        await request(server()).delete(`/media/${keyA}`).set('authorization', `Bearer ${token}`);
      }
    }
  });
});

/**
 * Upload throttler budget: the suites above already spend part of the main
 * app's `@Throttle({ default: { limit: 30, ttl: 60_000 } })` bucket
 * (`media.controller.ts`, media SPEC §5), so this test boots its OWN Nest app.
 * Its in-memory throttler storage starts empty, making the 31-request sequence
 * deterministic. Tiny SVG uploads skip `sharp`, so 30 uploads stay comfortably
 * inside the default timeout.
 */
describe('POST /media throttle (30 per 60s per IP)', () => {
  it('answers the 31st consecutive upload from the same client with 429', async () => {
    const throttleCtx = await bootApp(env);
    const throttleServer = throttleCtx.app.getHttpServer();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>');
    try {
      const statuses: number[] = [];
      for (let attempt = 1; attempt <= 30; attempt += 1) {
        const response = await request(throttleServer)
          .post('/media?kind=icon')
          .set('authorization', `Bearer ${token}`)
          .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });
        statuses.push(response.status);
      }
      expect(statuses).toEqual(Array.from({ length: 30 }, () => 201));

      const blocked = await request(throttleServer)
        .post('/media?kind=icon')
        .set('authorization', `Bearer ${token}`)
        .attach('file', svg, { filename: 'icon.svg', contentType: 'image/svg+xml' });
      expect(blocked.status).toBe(429);
      expect(blocked.headers['content-type']).toContain('application/problem+json');
      expect(blocked.body.status).toBe(429);
    } finally {
      await throttleCtx.app.close();
    }
  });
});
