import { Inject, Injectable, Logger } from '@nestjs/common';

import { redactErrorMessage } from '../../../logger/redaction';
import { PrismaService } from '../../../prisma/prisma.service';
import type { HealthProbe, ProbeResult } from '../domain/ports';

const HEALTH_CHECK_TIMEOUT_MS = 2_000;

@Injectable()
export class PrismaHealthProbe implements HealthProbe {
  private readonly logger = new Logger(PrismaHealthProbe.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async check(): Promise<ProbeResult> {
    const startedAt = Date.now();
    try {
      await this.withTimeout(this.prisma.$queryRaw`SELECT 1`);
      return { status: 'up', durationMs: Date.now() - startedAt };
    } catch (error) {
      this.logger.warn(`Database health probe failed: ${redactErrorMessage(error)}`);
      return { status: 'down', durationMs: Date.now() - startedAt };
    }
  }

  /**
   * Bounds a hung pool checkout so the detailed report still answers. The
   * timer is always cleared, even when the ping wins the race.
   */
  private async withTimeout<T>(operation: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`health probe timed out after ${HEALTH_CHECK_TIMEOUT_MS}ms`));
          }, HEALTH_CHECK_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}
