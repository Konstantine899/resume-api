import { AsyncLocalStorage } from 'node:async_hooks';

import { Inject, Injectable } from '@nestjs/common';

import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Supplies the Prisma client content repositories must use: the transaction
 * client while a unit of work is running inside `run`, otherwise the root
 * client. `Prisma.TransactionClient` deliberately omits `$transaction`, so a
 * repository cannot open a nested transaction — Prisma has no nested
 * interactive transactions.
 */
@Injectable()
export class ContentPrismaClient {
  private readonly store = new AsyncLocalStorage<Prisma.TransactionClient>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  client(): Prisma.TransactionClient {
    return this.store.getStore() ?? this.prisma;
  }

  async run<T>(tx: Prisma.TransactionClient, work: () => Promise<T>): Promise<T> {
    return this.store.run(tx, work);
  }
}
