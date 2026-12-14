import { describe, expect, it } from 'vitest';

import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { ContentPrismaClient } from './content-prisma-client';

function tx(id: string): Prisma.TransactionClient {
  return { id } as unknown as Prisma.TransactionClient;
}

function makeClient(): { db: ContentPrismaClient; root: PrismaService } {
  const root = { marker: 'root' } as unknown as PrismaService;
  return { db: new ContentPrismaClient(root), root };
}

describe('ContentPrismaClient', () => {
  it('returns the root client outside run', () => {
    const { db, root } = makeClient();
    expect(db.client()).toBe(root);
  });

  it('returns the transaction client inside run and the root client again after it resolves', async () => {
    const { db, root } = makeClient();
    const transaction = tx('tx-1');

    let seenInside: Prisma.TransactionClient | undefined;
    await db.run(transaction, async () => {
      seenInside = db.client();
    });

    expect(seenInside).toBe(transaction);
    expect(db.client()).toBe(root);
  });

  it('keeps concurrent runs isolated', async () => {
    const { db } = makeClient();
    const first = tx('tx-1');
    const second = tx('tx-2');

    const resolveAfterMicrotask = (): Promise<void> => Promise.resolve();

    const firstSeen = db.run(first, async () => {
      await resolveAfterMicrotask();
      return db.client();
    });
    const secondSeen = db.run(second, async () => db.client());

    const [seenFirst, seenSecond] = await Promise.all([firstSeen, secondSeen]);
    expect(seenFirst).toBe(first);
    expect(seenSecond).toBe(second);
  });

  it('does not leak the transaction client into a run that already finished', async () => {
    const { db, root } = makeClient();
    const transaction = tx('tx-1');

    await db.run(transaction, async () => {
      expect(db.client()).toBe(transaction);
    });

    await Promise.resolve();
    expect(db.client()).toBe(root);
  });
});
