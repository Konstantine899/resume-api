import type { CacheNamespace, CacheStats, CacheStore } from '../domain/ports';

export interface InMemoryCacheStoreOptions {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
  generation: number;
}

interface NamespaceState {
  /** Insertion order is LRU order: the first key is the eviction candidate. */
  entries: Map<string, CacheEntry>;
  generation: number;
  hits: number;
  misses: number;
  sets: number;
  evictions: number;
  expirations: number;
  invalidations: number;
}

const DEFAULT_TTL_MS = 30_000;
const DEFAULT_MAX_ENTRIES = 64;

function emptyState(): NamespaceState {
  return {
    entries: new Map(),
    generation: 1,
    hits: 0,
    misses: 0,
    sets: 0,
    evictions: 0,
    expirations: 0,
    invalidations: 0,
  };
}

/**
 * Single-process LRU cache with a TTL and generation-based invalidation. Every
 * miss path returns `undefined`: a caller cannot distinguish "absent" from
 * "expired" from "stale", so it simply reloads.
 */
export class InMemoryCacheStore implements CacheStore {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly namespaces = new Map<CacheNamespace, NamespaceState>();

  constructor(options: InMemoryCacheStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.now = options.now ?? (() => Date.now());
  }

  generation(namespace: CacheNamespace): number {
    return this.state(namespace).generation;
  }

  get<T>(namespace: CacheNamespace, key: string): T | undefined {
    const state = this.state(namespace);
    const entry = state.entries.get(key);
    if (!entry) {
      state.misses += 1;
      return undefined;
    }
    if (entry.generation !== state.generation) {
      state.entries.delete(key);
      state.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= this.now()) {
      state.entries.delete(key);
      state.expirations += 1;
      state.misses += 1;
      return undefined;
    }
    // Refresh LRU position: delete + set moves the key to the tail.
    state.entries.delete(key);
    state.entries.set(key, entry);
    state.hits += 1;
    return entry.value as T;
  }

  set<T>(namespace: CacheNamespace, key: string, value: T, generation: number): void {
    const state = this.state(namespace);
    if (generation !== state.generation) {
      // An invalidation superseded this read: dropping the write is the point
      // of the generation check, not an error.
      return;
    }
    state.entries.delete(key);
    state.entries.set(key, {
      value,
      expiresAt: this.now() + this.ttlMs,
      generation,
    });
    state.sets += 1;
    const now = this.now();
    for (const [entryKey, entry] of state.entries) {
      if (entry.expiresAt <= now) {
        state.entries.delete(entryKey);
        state.expirations += 1;
      }
    }
    while (state.entries.size > this.maxEntries) {
      const oldest = state.entries.keys().next();
      if (oldest.done) {
        break;
      }
      state.entries.delete(oldest.value);
      state.evictions += 1;
    }
  }

  invalidate(namespace: CacheNamespace): void {
    const state = this.state(namespace);
    state.entries.clear();
    state.generation += 1;
    state.invalidations += 1;
  }

  stats(namespace: CacheNamespace): CacheStats {
    const state = this.state(namespace);
    // Expiry is lazy, so count only entries that are live right now. This is a
    // read-only view: stale entries stay in the map until a later lookup or
    // invalidation drops them, and no counter changes here.
    const now = this.now();
    let liveEntries = 0;
    for (const entry of state.entries.values()) {
      if (entry.generation === state.generation && entry.expiresAt > now) {
        liveEntries += 1;
      }
    }
    return {
      entries: liveEntries,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      generation: state.generation,
      hits: state.hits,
      misses: state.misses,
      sets: state.sets,
      evictions: state.evictions,
      expirations: state.expirations,
      invalidations: state.invalidations,
    };
  }

  private state(namespace: CacheNamespace): NamespaceState {
    let state = this.namespaces.get(namespace);
    if (!state) {
      state = emptyState();
      this.namespaces.set(namespace, state);
    }
    return state;
  }
}
