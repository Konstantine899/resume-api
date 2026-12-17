import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MediaStorage } from '../../media/domain/ports';
import { UploadsHealthProbe } from './uploads-health.probe';

function storageStub(writable: () => Promise<boolean>): MediaStorage {
  return { writable: vi.fn(writable) } as unknown as MediaStorage;
}

describe('UploadsHealthProbe', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports up with a numeric duration when storage is writable', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const probe = new UploadsHealthProbe(storageStub(async () => true));

    const result = await probe.check();

    expect(result).toEqual({ status: 'up', durationMs: expect.any(Number) });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports down without propagating the error and never logs paths or credentials', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const probe = new UploadsHealthProbe(
      storageStub(async () => {
        throw new Error(
          'EACCES: cannot write /srv/app/uploads via postgresql://user:secret@host:5432/db',
        );
      }),
    );

    const result = await probe.check();

    expect(result).toEqual({ status: 'down', durationMs: expect.any(Number) });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = warn.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(logged).not.toContain('/srv/app/uploads');
    expect(logged).not.toContain('postgresql://');
    expect(logged).not.toContain('user:secret');
    expect(JSON.stringify(result)).not.toContain('/srv/app/uploads');
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});
