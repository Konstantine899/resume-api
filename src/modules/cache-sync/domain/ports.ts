// Ports of the cache-sync context: caching, health probing and metric
// collection. The domain layer knows nothing about Nest, HTTP or Prisma, so the
// infrastructure adapters below are the only place those concerns appear.

/** Cached read models. A single namespace keeps invalidation coarse and safe. */
export type CacheNamespace = 'content';

export interface CacheStats {
  entries: number;
  maxEntries: number;
  ttlMs: number;
  generation: number;
  hits: number;
  misses: number;
  sets: number;
  evictions: number;
  expirations: number;
  invalidations: number;
}

/**
 * Generation-guarded cache. A reader snapshots `generation()`, loads data and
 * only `set`s it when the generation is still current, so an invalidation that
 * lands mid-read can never re-populate stale content.
 */
export interface CacheStore {
  generation(namespace: CacheNamespace): number;
  /** `undefined` means a miss: no value, an expired value or a stale generation. */
  get<T>(namespace: CacheNamespace, key: string): T | undefined;
  set<T>(namespace: CacheNamespace, key: string, value: T, generation: number): void;
  invalidate(namespace: CacheNamespace): void;
  stats(namespace: CacheNamespace): CacheStats;
}

export type ProbeStatus = 'up' | 'down';

export interface ProbeResult {
  status: ProbeStatus;
  durationMs: number;
}

export interface HealthProbe {
  check(): Promise<ProbeResult>;
}

/**
 * Operator-facing health report. Deliberately carries no paths, environment,
 * connection strings or exception text — only statuses and scalars.
 */
export interface DetailedHealthReport {
  status: 'ok' | 'error';
  checks: {
    database: ProbeStatus;
    uploads: ProbeStatus;
  };
  cache: CacheStats;
  uptimeSeconds: number;
  app: {
    name: string;
    version: string;
  };
}

export type MetricKind = 'counter' | 'gauge' | 'histogram';

export type MetricLabels = Readonly<Record<string, string>>;

export interface ScalarMetricSnapshot {
  name: string;
  help: string;
  kind: 'counter' | 'gauge';
  labels: MetricLabels;
  value: number;
}

export interface HistogramMetricSnapshot {
  name: string;
  help: string;
  kind: 'histogram';
  labels: MetricLabels;
  /** Upper bounds of the finite buckets, ascending. */
  buckets: readonly number[];
  /** Cumulative observation count per boundary in `buckets`. */
  counts: readonly number[];
  sum: number;
  count: number;
}

export type MetricSnapshot = ScalarMetricSnapshot | HistogramMetricSnapshot;

/**
 * Minimal in-process metrics facade. Labels are canonicalised (sorted keys) by
 * the adapter, so a snapshot is deterministic for a given registry state.
 */
export interface MetricsRegistry {
  incrementCounter(name: string, help: string, amount?: number, labels?: MetricLabels): void;
  setGauge(name: string, help: string, value: number, labels?: MetricLabels): void;
  observeHistogram(name: string, help: string, value: number, labels?: MetricLabels): void;
  snapshot(): MetricSnapshot[];
}

export interface ProcessMetrics {
  uptimeSeconds(): number;
  residentMemoryBytes(): number;
}
