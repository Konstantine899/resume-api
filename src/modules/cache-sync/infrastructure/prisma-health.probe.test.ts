import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../prisma/prisma.service';
import { PrismaHealthProbe } from './prisma-health.probe';

function prismaStub(queryRaw: () => Promise<unknown>): PrismaService {
  return { $queryRaw: vi.fn(queryRaw) } as unknown as PrismaService;
}

describe('PrismaHealthProbe', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports up with a numeric duration when the ping succeeds', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const probe = new PrismaHealthProbe(prismaStub(async () => [{ '?column?': 1 }]));

    const result = await probe.check();

    expect(result).toEqual({ status: 'up', durationMs: expect.any(Number) });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports down without propagating the error and never logs credentials', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const probe = new PrismaHealthProbe(
      prismaStub(async () => {
        throw new Error('connect failed: postgresql://user:secret@host:5432/db');
      }),
    );

    const result = await probe.check();

    expect(result).toEqual({ status: 'down', durationMs: expect.any(Number) });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = warn.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(logged).not.toContain('postgresql://');
    expect(logged).not.toContain('user:secret');
    expect(JSON.stringify(result)).not.toContain('postgresql://');
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});
