import { describe, expect, it } from 'vitest';

import { InMemoryCacheStore } from './in-memory-cache.store';

function clock(start = 1_000): { now: () => number; advance: (ms: number) => void } {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('InMemoryCacheStore', () => {
  it('returns a hit for a live entry and a miss for an unknown key', () => {
    const store = new InMemoryCacheStore();
    const generation = store.generation('content');

    store.set('content', 'public:about', { title: 'About' }, generation);

    expect(store.get<{ title: string }>('content', 'public:about')).toEqual({ title: 'About' });
    expect(store.get('content', 'public:contact')).toBeUndefined();

    const stats = store.stats('content');
    expect(stats.hits).toBe(1);
    expect(stats.misses).toBe(1);
    expect(stats.sets).toBe(1);
    expect(stats.entries).toBe(1);
  });

  it('expires an entry once its TTL elapses and counts the expiration', () => {
    const time = clock();
    const store = new InMemoryCacheStore({ ttlMs: 30_000, maxEntries: 64, now: time.now });
    const generation = store.generation('content');

    store.set('content', 'public:projects', ['p1'], generation);
    expect(store.get('content', 'public:projects')).toEqual(['p1']);

    time.advance(30_000);
    expect(store.get('content', 'public:projects')).toBeUndefined();

    const stats = store.stats('content');
    expect(stats.expirations).toBe(1);
    expect(stats.entries).toBe(0);
    expect(stats.misses).toBe(1);
  });

  it('counts only live entries in stats without mutating counters', () => {
    const time = clock();
    const store = new InMemoryCacheStore({ ttlMs: 1_000, now: time.now });
    const generation = store.generation('content');

    store.set('content', 'live', 1, generation);
    store.set('content', 'dead', 2, generation);
    time.advance(1_000);
    store.set('content', 'fresh', 3, generation);

    const stats = store.stats('content');
    expect(stats.entries).toBe(1);
    expect(stats.expirations).toBe(2);
    expect(stats.misses).toBe(0);
    expect(stats.hits).toBe(0);
    expect(store.stats('content').entries).toBe(1);
    expect(store.stats('content').expirations).toBe(2);
  });

  it('sweeps expired entries before evicting live ones on set', () => {
    const time = clock();
    const store = new InMemoryCacheStore({ ttlMs: 1_000, maxEntries: 2, now: time.now });
    const generation = store.generation('content');

    store.set('content', 'old', 1, generation);
    time.advance(500);
    store.set('content', 'live-a', 2, generation);
    time.advance(600);
    store.set('content', 'live-b', 3, generation);

    expect(store.get('content', 'old')).toBeUndefined();
    expect(store.get('content', 'live-a')).toBe(2);
    expect(store.get('content', 'live-b')).toBe(3);

    const stats = store.stats('content');
    expect(stats.entries).toBe(2);
    expect(stats.evictions).toBe(0);
    expect(stats.expirations).toBe(1);
  });

  it('evicts the least recently used entry when full and counts the eviction', () => {
    const store = new InMemoryCacheStore({ ttlMs: 30_000, maxEntries: 2 });
    const generation = store.generation('content');

    store.set('content', 'a', 1, generation);
    store.set('content', 'b', 2, generation);
    // Touch `a`, so `b` becomes the eviction candidate.
    expect(store.get('content', 'a')).toBe(1);
    store.set('content', 'c', 3, generation);

    expect(store.get('content', 'b')).toBeUndefined();
    expect(store.get('content', 'a')).toBe(1);
    expect(store.get('content', 'c')).toBe(3);

    const stats = store.stats('content');
    expect(stats.entries).toBe(2);
    expect(stats.evictions).toBe(1);
  });

  it('invalidate clears entries, bumps generation and counts invalidations', () => {
    const store = new InMemoryCacheStore();
    const first = store.generation('content');
    store.set('content', 'public:skills', ['ts'], first);

    store.invalidate('content');

    expect(store.generation('content')).toBe(first + 1);
    expect(store.get('content', 'public:skills')).toBeUndefined();
    const stats = store.stats('content');
    expect(stats.invalidations).toBe(1);
    expect(stats.generation).toBe(first + 1);
    expect(stats.entries).toBe(0);
  });

  it('ignores a set carrying a stale generation', () => {
    const store = new InMemoryCacheStore();
    const stale = store.generation('content');
    store.invalidate('content');
    const current = store.generation('content');

    store.set('content', 'public:jobs', ['old'], stale);

    expect(store.get('content', 'public:jobs')).toBeUndefined();
    expect(store.stats('content').sets).toBe(0);

    store.set('content', 'public:jobs', ['new'], current);
    expect(store.get('content', 'public:jobs')).toEqual(['new']);
  });

  it('rejects a value written under a previous generation even if not cleared', () => {
    const store = new InMemoryCacheStore();
    const generation = store.generation('content');
    store.set('content', 'stale-key', 'old', generation);
    store.invalidate('content');
    // `invalidate` clears the namespace; a second write under the old
    // generation must still be dropped.
    store.set('content', 'stale-key', 'older', generation);
    expect(store.get('content', 'stale-key')).toBeUndefined();
  });

  it('reports the full stats shape', () => {
    const store = new InMemoryCacheStore({ ttlMs: 1_000, maxEntries: 3 });
    expect(store.stats('content')).toEqual({
      entries: 0,
      maxEntries: 3,
      ttlMs: 1_000,
      generation: 1,
      hits: 0,
      misses: 0,
      sets: 0,
      evictions: 0,
      expirations: 0,
      invalidations: 0,
    });
  });

  it('returns a copy of stats, not a live view of internal state', () => {
    const store = new InMemoryCacheStore();
    const stats = store.stats('content');
    store.set('content', 'k', true, store.generation('content'));

    expect(stats.entries).toBe(0);
    expect(store.stats('content').entries).toBe(1);
  });

  it('stores falsy values as hits rather than misses', () => {
    const store = new InMemoryCacheStore();
    const generation = store.generation('content');

    store.set('content', 'zero', 0, generation);
    store.set('content', 'false', false, generation);

    expect(store.get<number>('content', 'zero')).toBe(0);
    expect(store.get<boolean>('content', 'false')).toBe(false);
    expect(store.stats('content').hits).toBe(2);
  });
});
