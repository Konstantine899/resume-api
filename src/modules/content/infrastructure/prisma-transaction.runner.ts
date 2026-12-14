import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import type { ContentTransactionRunner } from '../application/ports';
import { ContentPrismaClient } from './content-prisma-client';

export const IMPORT_TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 30_000 } as const;

@Injectable()
export class PrismaTransactionRunner implements ContentTransactionRunner {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentPrismaClient) private readonly db: ContentPrismaClient,
  ) {}

  async runInTransaction<T>(work: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => this.db.run(tx, work), IMPORT_TRANSACTION_OPTIONS);
  }
}
