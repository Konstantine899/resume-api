import { describe, expect, it, vi } from 'vitest';

import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { ContentPrismaClient } from './content-prisma-client';
import { IMPORT_TRANSACTION_OPTIONS, PrismaTransactionRunner } from './prisma-transaction.runner';

const transaction = { marker: 'tx' } as unknown as Prisma.TransactionClient;

function makeRunner(): {
  runner: PrismaTransactionRunner;
  db: ContentPrismaClient;
  prisma: PrismaService;
  transactionMock: ReturnType<typeof vi.fn>;
} {
  const transactionMock = vi.fn(async (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
    fn(transaction),
  );
  const prisma = { $transaction: transactionMock } as unknown as PrismaService;
  const db = new ContentPrismaClient(prisma);
  const runner = new PrismaTransactionRunner(prisma, db);
  return { runner, db, prisma, transactionMock };
}

describe('PrismaTransactionRunner', () => {
  it('passes the transaction client to the work callback', async () => {
    const { runner } = makeRunner();
    const work = vi.fn(async () => 'done');

    await expect(runner.runInTransaction(work)).resolves.toBe('done');
    expect(work).toHaveBeenCalledOnce();
  });

  it('runs the work through ContentPrismaClient.run with the transaction client', async () => {
    const { runner, db } = makeRunner();
    const runSpy = vi.spyOn(db, 'run');
    const work = vi.fn(async () => undefined);

    await runner.runInTransaction(work);

    expect(runSpy).toHaveBeenCalledOnce();
    expect(runSpy).toHaveBeenCalledWith(transaction, work);
  });

  it('opens the transaction with the explicit budget', async () => {
    const { runner, transactionMock } = makeRunner();

    await runner.runInTransaction(async () => undefined);

    expect(transactionMock).toHaveBeenCalledOnce();
    const options = transactionMock.mock.calls[0]?.[1];
    expect(options).toBe(IMPORT_TRANSACTION_OPTIONS);
    expect(options).toEqual({ maxWait: 5_000, timeout: 30_000 });
  });

  it('propagates a rejecting work callback out of runInTransaction', async () => {
    const { runner } = makeRunner();

    await expect(
      runner.runInTransaction(async () => {
        throw new Error('apply failed');
      }),
    ).rejects.toThrow('apply failed');
  });
});
