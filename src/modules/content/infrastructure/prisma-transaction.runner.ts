import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import type { ContentTransactionRunner } from '../application/ports';

@Injectable()
export class PrismaTransactionRunner implements ContentTransactionRunner {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async runInTransaction<T>(work: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async () => work());
  }
}
