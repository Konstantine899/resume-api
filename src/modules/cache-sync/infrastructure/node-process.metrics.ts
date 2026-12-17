import { Injectable } from '@nestjs/common';

import type { ProcessMetrics } from '../domain/ports';

/** Node's own process readings, adapted to the `ProcessMetrics` port. */
@Injectable()
export class NodeProcessMetrics implements ProcessMetrics {
  uptimeSeconds(): number {
    return process.uptime();
  }

  residentMemoryBytes(): number {
    return process.memoryUsage().rss;
  }
}
