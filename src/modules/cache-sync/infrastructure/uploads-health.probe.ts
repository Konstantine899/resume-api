import { Inject, Injectable, Logger } from '@nestjs/common';

import type { MediaStorage } from '../../media/domain/ports';
import { MEDIA_STORAGE } from '../../media/media.tokens';
import type { HealthProbe, ProbeResult } from '../domain/ports';

/**
 * Describes a failure without its message: filesystem errors commonly embed
 * absolute paths, so only the constructor name and, when present, the errno
 * code are safe to log.
 */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return typeof error;
  }
  const name = error.constructor.name || 'Error';
  const code = (error as NodeJS.ErrnoException).code;
  return typeof code === 'string' || typeof code === 'number' ? `${name} (code=${code})` : name;
}

@Injectable()
export class UploadsHealthProbe implements HealthProbe {
  private readonly logger = new Logger(UploadsHealthProbe.name);

  constructor(@Inject(MEDIA_STORAGE) private readonly storage: MediaStorage) {}

  async check(): Promise<ProbeResult> {
    const startedAt = Date.now();
    try {
      const writable = await this.storage.writable();
      return {
        status: writable ? 'up' : 'down',
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      this.logger.warn(`Uploads health probe failed (${describeError(error)})`);
      return { status: 'down', durationMs: Date.now() - startedAt };
    }
  }
}
