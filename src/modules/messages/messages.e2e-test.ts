import { randomBytes, randomUUID } from 'node:crypto';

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
 * Contact-form vertical (epic E4). One Nest app per file keeps the in-memory
 * throttler storage isolated from the other suites. Inside this file every
 * request to `POST /public/contact/messages` shares ONE per-IP bucket
 * (`@Throttle(5/60s)` on the handler), including requests that fail schema
 * validation, because the throttler guard runs before pipes. The anonymous
 * POST tests therefore spend the budget explicitly — see the throttle suite
 * comment below.
 */
const PASSWORD = 'e2e-messages-password-123';
const RUN = randomBytes(4).toString('hex');
const EMAIL = `messages-e2e-${RUN}@example.test`;
const MESSAGE_EMAIL_PREFIX = `e2e-messages-${RUN}`;

const env: Env = prepareE2EEnv();
let ctx: E2EContext;
let token: string;

function server() {
  return ctx.app.getHttpServer();
}

/** A valid public submission; every test overrides at most one field. */
function submitBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    email: `${MESSAGE_EMAIL_PREFIX}-${randomBytes(3).toString('hex')}@example.test`,
    subject: 'E2E contact subject',
    body: 'Hello from the e2e contact form.',
    source: 'home',
    locale: 'en',
    ...overrides,
  };
}

function adminGet(query = '') {
  const req = request(server()).get(`/contact/messages${query}`);
  return req.set('authorization', `Bearer ${token}`);
}

function adminPatch(id: string, body: Record<string, unknown>) {
  return request(server())
    .patch(`/contact/messages/${id}`)
    .set('authorization', `Bearer ${token}`)
    .send(body);
}

/** Extracts item ids from a `{ items: [...] }` response without relying on `any`. */
function itemIds(body: unknown): unknown[] {
  const items = (body as { items?: Array<Record<string, unknown>> }).items ?? [];
  return items.map((item) => item['id']);
}

let fixtureCount = 0;

/** Admin fixtures go through Prisma: the public POST is budgeted by throttling. */
async function createMessageFixture(
  options: { status?: 'NEW' | 'READ' | 'REPLIED'; createdAt?: Date } = {},
): Promise<string> {
  fixtureCount += 1;
  const createdAt = options.createdAt ?? new Date();
  const status = options.status ?? 'NEW';
  const row = await ctx.prisma.contactMessage.create({
    data: {
      id: randomUUID(),
      email: `${MESSAGE_EMAIL_PREFIX}-fixture-${fixtureCount}@example.test`,
      subject: 'E2E fixture',
      body: 'E2E fixture body, long enough to satisfy the domain rule.',
      source: 'e2e',
      locale: 'en',
      status,
      createdAt,
      readAt: status === 'NEW' ? null : new Date(createdAt.getTime() + 500),
      repliedAt: status === 'REPLIED' ? new Date(createdAt.getTime() + 1000) : null,
    },
  });
  return row.id;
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
    return;
  }
  try {
    // Every row this suite creates (fixtures, submissions, throttle probes)
    // carries the unique run prefix, so repeated runs stay deterministic.
    await ctx.prisma.contactMessage.deleteMany({
      where: { email: { startsWith: MESSAGE_EMAIL_PREFIX } },
    });
    await deleteE2EUser(ctx.prisma, EMAIL);
  } finally {
    await ctx.app.close();
  }
});

describe('POST /public/contact/messages (anonymous contact form)', () => {
  // This describe makes exactly 5 anonymous POSTs (one per test), which is the
  // full `@Throttle(5/60s)` budget of the main app. A 6th POST against `ctx`
  // would answer 429; new POST coverage must boot its own app (see below).

  it('accepts a valid submission and exposes it in the admin list', async () => {
    const response = await request(server()).post('/public/contact/messages').send(submitBody());

    expect(response.status).toBe(201);
    expect(Object.keys(response.body as Record<string, unknown>).sort()).toEqual([
      'createdAt',
      'id',
      'status',
    ]);
    expect(response.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.status).toBe('NEW');
    expect(Number.isNaN(Date.parse(response.body.createdAt as string))).toBe(false);
    // The receipt never echoes the submission itself.
    expect(response.body.email).toBeUndefined();
    expect(response.body.body).toBeUndefined();

    const list = await adminGet('?take=100');
    expect(list.status).toBe(200);
    const items = list.body.items as Array<Record<string, unknown>>;
    const stored = items.find((item) => item['id'] === response.body.id);
    expect(stored).toBeDefined();
    expect(stored?.['status']).toBe('NEW');
    expect(stored?.['readAt']).toBeNull();
    expect(stored?.['repliedAt']).toBeNull();
    expect(stored?.['body']).toBe('Hello from the e2e contact form.');
  });

  it('rejects an invalid email with an RFC 7807 400', async () => {
    const response = await request(server())
      .post('/public/contact/messages')
      .send(submitBody({ email: 'not-an-email' }));

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:messages.validation');
    expect(typeof response.body.title).toBe('string');
    expect(response.body.status).toBe(400);
    expect(typeof response.body.detail).toBe('string');
  });

  it('rejects a body shorter than 10 characters with 400', async () => {
    const response = await request(server())
      .post('/public/contact/messages')
      .send(submitBody({ body: 'too short' }));

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:messages.validation');
    expect(response.body.status).toBe(400);
  });

  it('rejects an unknown extra key with 400 (strict schema)', async () => {
    const response = await request(server())
      .post('/public/contact/messages')
      .send(submitBody({ admin: true }));

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:messages.validation');
    expect(response.body.status).toBe(400);
  });

  it('answers a filled honeypot with a decoy 201 and stores nothing', async () => {
    const before = await adminGet('?take=1');
    const totalBefore = before.body.total as number;

    const response = await request(server())
      .post('/public/contact/messages')
      .send(submitBody({ website: 'http://spam.example' }));

    expect(response.status).toBe(201);
    expect(Object.keys(response.body as Record<string, unknown>).sort()).toEqual([
      'createdAt',
      'id',
      'status',
    ]);
    expect(response.body.status).toBe('NEW');
    const decoyId = response.body.id as string;
    expect(decoyId).toMatch(/^[0-9a-f-]{36}$/);

    const after = await adminGet('?take=1');
    expect(after.body.total).toBe(totalBefore);
    expect(await ctx.prisma.contactMessage.count({ where: { id: decoyId } })).toBe(0);
    expect(itemIds(after.body)).not.toContain(decoyId);
  });
});

/**
 * Throttler budget: the 5 tests above already spend the main app's 5/60s
 * bucket, so this test boots its OWN Nest app. Its in-memory throttler storage
 * starts empty (the 6-request sequence is deterministic), and closing it in
 * `finally` leaves the main app untouched for the admin GET/PATCH suites that
 * follow. The created rows carry the run prefix and are removed both here and
 * by `afterAll`.
 */
describe('POST /public/contact/messages throttle (5 per 60s per IP)', () => {
  it('answers the 6th consecutive submission from the same client with 429', async () => {
    const throttleCtx = await bootApp(env);
    const throttleServer = throttleCtx.app.getHttpServer();
    const createdIds: string[] = [];
    try {
      const statuses: number[] = [];
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const email = `${MESSAGE_EMAIL_PREFIX}-throttle-${attempt}@example.test`;
        const response = await request(throttleServer)
          .post('/public/contact/messages')
          .send(submitBody({ email }));
        statuses.push(response.status);
        if (response.status === 201) {
          createdIds.push(response.body.id as string);
        }
      }
      expect(statuses).toEqual([201, 201, 201, 201, 201]);

      const blockedEmail = `${MESSAGE_EMAIL_PREFIX}-throttle-6@example.test`;
      const blocked = await request(throttleServer)
        .post('/public/contact/messages')
        .send(submitBody({ email: blockedEmail }));
      expect(blocked.status).toBe(429);
      expect(blocked.headers['content-type']).toContain('application/problem+json');
      expect(blocked.body.status).toBe(429);
      expect(createdIds).toHaveLength(5);
    } finally {
      await throttleCtx.app.close();
      await ctx.prisma.contactMessage.deleteMany({ where: { id: { in: createdIds } } });
    }
  });
});

describe('GET /contact/messages (admin)', () => {
  it('rejects an anonymous request with 401 (RFC 7807)', async () => {
    const response = await request(server()).get('/contact/messages');

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.type).toBe('urn:resume-api:auth.required');
    expect(response.body.status).toBe(401);
  });

  it('lists newest first with { items, total }, take/skip and status filter', async () => {
    const base = Date.now() - 30_000;
    const oldestAt = new Date(base);
    const middleAt = new Date(base + 1000);
    const newestAt = new Date(base + 2000);
    const oldest = await createMessageFixture({ createdAt: oldestAt });
    const middle = await createMessageFixture({ createdAt: middleAt });
    const newest = await createMessageFixture({ createdAt: newestAt, status: 'READ' });

    const all = await adminGet('?take=100');
    expect(all.status).toBe(200);
    expect(typeof all.body.total).toBe('number');
    const items = all.body.items as Array<Record<string, unknown>>;
    expect(items.length).toBeLessThanOrEqual(all.body.total as number);

    // Newest first across the whole page.
    const timestamps = items.map((item) => Date.parse(item['createdAt'] as string));
    expect(timestamps).toEqual([...timestamps].sort((a, b) => b - a));

    // The three fixtures appear in descending createdAt order.
    const ids = itemIds(all.body);
    expect(ids.indexOf(newest)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(newest)).toBeLessThan(ids.indexOf(middle));
    expect(ids.indexOf(middle)).toBeLessThan(ids.indexOf(oldest));

    // take/skip slice the same newest-first order; total ignores the page.
    const firstPage = await adminGet('?take=2');
    const secondPage = await adminGet('?skip=2&take=2');
    expect(firstPage.status).toBe(200);
    expect(secondPage.status).toBe(200);
    expect(itemIds(firstPage.body)).toEqual(ids.slice(0, 2));
    expect(itemIds(secondPage.body)).toEqual(ids.slice(2, 4));
    expect(secondPage.body.total).toBe(all.body.total);

    // Status filter narrows the page and the total.
    const read = await adminGet('?status=READ&take=100');
    expect(read.status).toBe(200);
    const readItems = read.body.items as Array<Record<string, unknown>>;
    expect(readItems.length).toBeGreaterThan(0);
    expect(readItems.every((item) => item['status'] === 'READ')).toBe(true);
    expect(itemIds(read.body)).toContain(newest);
    expect(itemIds(read.body)).not.toContain(oldest);
    expect(read.body.total).toBeGreaterThanOrEqual(readItems.length);
  });
});

describe('PATCH /contact/messages/:id (admin lifecycle)', () => {
  it('moves NEW → READ (sets readAt), then READ → REPLIED (sets repliedAt)', async () => {
    const id = await createMessageFixture();

    const toRead = await adminPatch(id, { status: 'READ' });
    expect(toRead.status).toBe(200);
    expect(toRead.body.status).toBe('READ');
    expect(toRead.body.readAt).not.toBeNull();
    expect(Number.isNaN(Date.parse(toRead.body.readAt as string))).toBe(false);
    expect(toRead.body.repliedAt).toBeNull();

    const toReplied = await adminPatch(id, { status: 'REPLIED' });
    expect(toReplied.status).toBe(200);
    expect(toReplied.body.status).toBe('REPLIED');
    expect(toReplied.body.readAt).toBe(toRead.body.readAt);
    expect(toReplied.body.repliedAt).not.toBeNull();
    expect(Number.isNaN(Date.parse(toReplied.body.repliedAt as string))).toBe(false);

    // REPLIED is terminal: even moving back to READ is a conflict.
    const backToRead = await adminPatch(id, { status: 'READ' });
    expect(backToRead.status).toBe(409);
    expect(backToRead.headers['content-type']).toContain('application/problem+json');
    expect(backToRead.body.status).toBe(409);
  });

  it('treats READ → READ as an idempotent 200 no-op (timestamps unchanged)', async () => {
    const id = await createMessageFixture({ status: 'READ' });
    const before = await ctx.prisma.contactMessage.findUniqueOrThrow({ where: { id } });

    const response = await adminPatch(id, { status: 'READ' });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('READ');
    expect(response.body.readAt).toBe(before.readAt?.toISOString());
    expect(response.body.repliedAt).toBeNull();

    const after = await ctx.prisma.contactMessage.findUniqueOrThrow({ where: { id } });
    expect(after.readAt?.toISOString()).toBe(before.readAt?.toISOString());
    expect(after.repliedAt).toBeNull();
  });

  it('rejects NEW → REPLIED with 409, unknown uuid 404, malformed uuid 400', async () => {
    const fresh = await createMessageFixture();

    const illegal = await adminPatch(fresh, { status: 'REPLIED' });
    expect(illegal.status).toBe(409);
    expect(illegal.headers['content-type']).toContain('application/problem+json');
    expect(illegal.body.status).toBe(409);
    expect(illegal.body.title).toBe('Conflict');

    // A rejected transition leaves the row untouched.
    const unchanged = await ctx.prisma.contactMessage.findUniqueOrThrow({ where: { id: fresh } });
    expect(unchanged.status).toBe('NEW');
    expect(unchanged.readAt).toBeNull();
    expect(unchanged.repliedAt).toBeNull();

    const unknown = await adminPatch(randomUUID(), { status: 'READ' });
    expect(unknown.status).toBe(404);
    expect(unknown.headers['content-type']).toContain('application/problem+json');
    expect(unknown.body.status).toBe(404);

    const malformed = await adminPatch('not-a-uuid', { status: 'READ' });
    expect(malformed.status).toBe(400);
    expect(malformed.headers['content-type']).toContain('application/problem+json');
    expect(malformed.body.type).toBe('urn:resume-api:messages.validation');
    expect(malformed.body.status).toBe(400);
  });
});
