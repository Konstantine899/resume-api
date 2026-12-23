import { describe, expect, it } from 'vitest';

import { MediaNotFoundError } from '../domain/media-errors';
import type {
  MediaReferenceEntry,
  MediaReferenceRepository,
  MediaReferences,
  MediaStorage,
  MediaVariantEncoder,
} from '../domain/ports';
import {
  backfillMediaVariants,
  collectGarbageMedia,
  migrateMediaPaths,
  planMissingVariants,
} from './media-maintenance';

const UUID_A = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const UUID_B = '4b3d4c8f-9a1b-7d6e-5f4a-3b2c2f1c9a7e';
const UUID_C = '9a1b7d6e-5f4a-3b2c-2f1c-9a7e4b3d4c8f';
const INLINE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

class FakeReferenceRepository implements MediaReferenceRepository {
  readonly updates: Array<{ entry: MediaReferenceEntry; value: unknown }> = [];

  constructor(private readonly entries: MediaReferenceEntry[]) {}

  async list(): Promise<MediaReferenceEntry[]> {
    return this.entries.map((entry) => ({ ...entry }));
  }

  async update(entry: MediaReferenceEntry, value: unknown): Promise<void> {
    this.updates.push({ entry: { ...entry }, value });
    const target = this.entries.find(
      (candidate) =>
        candidate.scope === entry.scope &&
        candidate.id === entry.id &&
        candidate.index === entry.index &&
        candidate.field === entry.field,
    );
    if (target) {
      target.value = value;
    }
  }
}

class FakeStorage implements MediaStorage {
  readonly files = new Map<string, Buffer>();
  readonly putCalls: string[] = [];
  readonly deleted: string[] = [];
  readonly failDelete = new Set<string>();
  readonly failPut = new Set<string>();
  readonly failRead = new Set<string>();
  notFound = false;
  ensureReadyCalls = 0;

  async ensureReady(): Promise<void> {
    this.ensureReadyCalls += 1;
  }
  async list(): Promise<string[]> {
    if (this.notFound) {
      throw new MediaNotFoundError('uploads directory not found');
    }
    return [...this.files.keys()];
  }
  async put(key: string, data: Buffer): Promise<void> {
    if (this.failPut.has(key)) {
      throw new Error('EACCES');
    }
    this.putCalls.push(key);
    this.files.set(key, data);
  }
  async read(key: string): Promise<Buffer | null> {
    if (this.failRead.has(key)) {
      throw new Error('EIO: read failed');
    }
    return this.files.get(key) ?? null;
  }
  async delete(key: string): Promise<void> {
    this.deleted.push(key);
    if (this.failDelete.has(key)) {
      throw new Error('EACCES');
    }
    this.files.delete(key);
  }
  async writable(): Promise<boolean> {
    return true;
  }
}

class FakeEncoder implements MediaVariantEncoder {
  readonly encoded: Array<{ input: string; width: number }> = [];
  failWidths = new Set<number>();
  widthByContent: Record<string, number | null> = {};
  defaultWidth: number | null = 1000;

  async orientedWidth(input: Buffer): Promise<number | null> {
    const key = input.toString('utf8');
    return key in this.widthByContent ? (this.widthByContent[key] ?? null) : this.defaultWidth;
  }
  async encodeVariant(input: Buffer, width: number): Promise<Buffer> {
    this.encoded.push({ input: input.toString('utf8'), width });
    if (this.failWidths.has(width)) {
      throw new Error('encode failed');
    }
    return Buffer.from(`variant-${width}`);
  }
}

class FakeReferences implements MediaReferences {
  collectAllCalls = 0;

  constructor(private readonly keys: Set<string>) {}

  async isReferenced(key: string): Promise<boolean> {
    return this.keys.has(key.trim());
  }
  async collectAll(): Promise<ReadonlySet<string>> {
    this.collectAllCalls += 1;
    return new Set(this.keys);
  }
}

describe('planMissingVariants', () => {
  it('returns widths <= source width that are not already present', () => {
    expect(planMissingVariants(`${UUID_A}.webp`, 1000, new Set())).toEqual([320, 640, 960]);
    expect(planMissingVariants(`${UUID_A}.webp`, 700, new Set())).toEqual([320, 640]);
    expect(planMissingVariants(`${UUID_A}.webp`, 1000, new Set([`${UUID_A}-640.webp`]))).toEqual([
      320, 960,
    ]);
  });

  it('skips svg bases and invalid keys', () => {
    expect(planMissingVariants(`${UUID_A}.svg`, 1000, new Set())).toEqual([]);
    expect(planMissingVariants(`${UUID_A}-320.webp`, 1000, new Set())).toEqual([]);
    expect(planMissingVariants('not-a-key', 1000, new Set())).toEqual([]);
  });
});

describe('migrateMediaPaths', () => {
  function fixtureEntries(): MediaReferenceEntry[] {
    return [
      {
        scope: 'about',
        id: 'singleton',
        field: 'portrait',
        value: `/media/${UUID_A}.svg?token=secret#frag`,
      },
      {
        scope: 'project',
        id: 'p1',
        field: 'image',
        value: `${UUID_B}-640.webp`,
      },
      {
        scope: 'technology',
        id: 'ext',
        field: 'url',
        value: `https://cdn.example/assets/icon.webp?api_key=secret#frag`,
      },
      {
        scope: 'skill',
        id: 'frontend',
        index: 0,
        field: 'iconSvg',
        value: `/images/projects/${UUID_C}-320.webp?v=2#top`,
      },
      {
        scope: 'skill',
        id: 'frontend',
        index: 1,
        field: 'iconSvg',
        value: INLINE_SVG,
      },
      {
        scope: 'project',
        id: 'p2',
        field: 'image',
        value: '/images/projects/hero.webp?x=1',
      },
    ];
  }

  it('dry-run reports changes without updating anything and redacts query/fragment in logs', async () => {
    const repository = new FakeReferenceRepository(fixtureEntries());
    const lines: string[] = [];

    const report = await migrateMediaPaths({
      repository,
      existingKeys: new Set([`${UUID_B}.webp`, `${UUID_C}.webp`]),
      apply: false,
      log: (line) => lines.push(line),
    });

    expect(repository.updates).toEqual([]);
    expect(report).toEqual({
      about: 1,
      projects: 1,
      technologies: 0,
      skillIcons: 1,
      skipped: 2,
      skippedAmbiguous: 0,
      scanned: 6,
    });
    const output = lines.join('\n');
    expect(output).toContain('[dry-run]');
    expect(output).toContain('[skipped]');
    expect(output).toContain(`${UUID_A}.svg`);
    expect(output).not.toContain('token=secret');
    expect(output).not.toContain('api_key=secret');
    expect(output).not.toContain('?');
    expect(output).not.toContain('#');
  });

  it('apply updates only changed values and a rerun is a no-op', async () => {
    const repository = new FakeReferenceRepository(fixtureEntries());
    const lines: string[] = [];

    const existingKeys = new Set([`${UUID_B}.webp`, `${UUID_C}.webp`]);
    const first = await migrateMediaPaths({
      repository,
      existingKeys,
      apply: true,
      log: (line) => lines.push(line),
    });

    expect(first).toEqual({
      about: 1,
      projects: 1,
      technologies: 0,
      skillIcons: 1,
      skipped: 2,
      skippedAmbiguous: 0,
      scanned: 6,
    });
    expect(repository.updates).toEqual([
      expect.objectContaining({
        entry: expect.objectContaining({ scope: 'about', id: 'singleton' }),
        value: `${UUID_A}.svg`,
      }),
      expect.objectContaining({
        entry: expect.objectContaining({ scope: 'project', id: 'p1' }),
        value: `${UUID_B}.webp`,
      }),
      expect.objectContaining({
        entry: expect.objectContaining({ scope: 'skill', id: 'frontend', index: 0 }),
        value: `${UUID_C}.webp`,
      }),
    ]);
    // Inline SVG and external URL were left untouched.
    const untouched = await repository.list();
    expect(untouched.find((entry) => entry.id === 'ext')?.value).toBe(
      `https://cdn.example/assets/icon.webp?api_key=secret#frag`,
    );
    expect(untouched.find((entry) => entry.index === 1)?.value).toBe(INLINE_SVG);
    expect(lines.join('\n')).toContain('[applied]');

    repository.updates.length = 0;
    const second = await migrateMediaPaths({
      repository,
      existingKeys,
      apply: true,
      log: () => undefined,
    });
    expect(second).toEqual({
      about: 0,
      projects: 0,
      technologies: 0,
      skillIcons: 0,
      skipped: 2,
      skippedAmbiguous: 0,
      scanned: 6,
    });
    expect(repository.updates).toEqual([]);
  });

  it('resolves variant references to a legacy .png base when that base exists on disk', async () => {
    const repository = new FakeReferenceRepository([
      { scope: 'project', id: 'p1', field: 'image', value: `${UUID_A}-640.webp` },
    ]);
    const lines: string[] = [];

    const report = await migrateMediaPaths({
      repository,
      existingKeys: new Set([`${UUID_A}.png`, `${UUID_A}-640.webp`]),
      apply: true,
      log: (line) => lines.push(line),
    });

    expect(report.projects).toBe(1);
    expect(report.skippedAmbiguous).toBe(0);
    expect(repository.updates).toEqual([
      expect.objectContaining({
        entry: expect.objectContaining({ scope: 'project', id: 'p1' }),
        value: `${UUID_A}.png`,
      }),
    ]);

    // Rerun is a no-op.
    repository.updates.length = 0;
    const second = await migrateMediaPaths({
      repository,
      existingKeys: new Set([`${UUID_A}.png`, `${UUID_A}-640.webp`]),
      apply: true,
      log: () => undefined,
    });
    expect(second.projects).toBe(0);
    expect(second.skippedAmbiguous).toBe(0);
    expect(repository.updates).toEqual([]);
  });

  it('leaves variant references unchanged and flags them when no base exists on disk', async () => {
    const value = `/media/${UUID_A}-640.webp`;
    const repository = new FakeReferenceRepository([
      { scope: 'project', id: 'p1', field: 'image', value },
    ]);
    const lines: string[] = [];

    const report = await migrateMediaPaths({
      repository,
      existingKeys: new Set(),
      apply: true,
      log: (line) => lines.push(line),
    });

    expect(report.skippedAmbiguous).toBe(1);
    expect(report.skipped).toBe(0);
    expect(repository.updates).toEqual([]);
    expect(lines.join('\n')).toContain('[skipped-ambiguous]');
    expect(lines.join('\n')).toContain(value);
  });

  it('leaves variant references unchanged when two base candidates share the UUID', async () => {
    const repository = new FakeReferenceRepository([
      { scope: 'project', id: 'p1', field: 'image', value: `${UUID_A}-640.webp` },
    ]);

    const report = await migrateMediaPaths({
      repository,
      existingKeys: new Set([`${UUID_A}.png`, `${UUID_A}.jpg`]),
      apply: true,
      log: () => undefined,
    });

    expect(report.skippedAmbiguous).toBe(1);
    expect(repository.updates).toEqual([]);
  });

  it('migrates non-variant own-media references even when the uploads directory is empty', async () => {
    const repository = new FakeReferenceRepository([
      { scope: 'about', id: 'singleton', field: 'portrait', value: `/media/${UUID_A}.svg` },
    ]);

    const report = await migrateMediaPaths({
      repository,
      existingKeys: new Set(),
      apply: true,
      log: () => undefined,
    });

    expect(report.about).toBe(1);
    expect(report.skippedAmbiguous).toBe(0);
    expect(repository.updates).toEqual([
      expect.objectContaining({
        entry: expect.objectContaining({ scope: 'about', id: 'singleton' }),
        value: `${UUID_A}.svg`,
      }),
    ]);
  });

  it('redacts URL userinfo in skipped log lines', async () => {
    const repository = new FakeReferenceRepository([
      {
        scope: 'technology',
        id: 'ext',
        field: 'url',
        value: 'https://user:pass@cdn.example/assets/icon.webp?api_key=secret',
      },
    ]);
    const lines: string[] = [];

    await migrateMediaPaths({
      repository,
      existingKeys: new Set(),
      apply: false,
      log: (line) => lines.push(line),
    });

    const output = lines.join('\n');
    expect(output).toContain('https://cdn.example/assets/icon.webp');
    expect(output).not.toContain('user:pass');
    expect(output).not.toContain('api_key=secret');
  });
});

describe('backfillMediaVariants', () => {
  it('dry-run neither creates the root nor writes variants', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('base-a'));
    const encoder = new FakeEncoder();
    const lines: string[] = [];

    const report = await backfillMediaVariants({
      storage,
      encoder,
      apply: false,
      log: (line) => lines.push(line),
    });

    expect(report).toEqual({
      scannedBases: 1,
      plannedVariants: 3,
      generated: 0,
      skipped: 0,
      failed: 0,
      rootMissing: false,
    });
    expect(storage.ensureReadyCalls).toBe(0);
    expect(storage.putCalls).toEqual([]);
    expect(encoder.encoded).toEqual([]);
    expect(lines.join('\n')).toContain('[dry-run]');
  });

  it('returns rootMissing when the uploads directory does not exist, even in apply mode', async () => {
    const storage = new FakeStorage();
    storage.notFound = true;
    const lines: string[] = [];

    const report = await backfillMediaVariants({
      storage,
      encoder: new FakeEncoder(),
      apply: true,
      log: (line) => lines.push(line),
    });

    expect(report).toEqual({
      scannedBases: 0,
      plannedVariants: 0,
      generated: 0,
      skipped: 0,
      failed: 0,
      rootMissing: true,
    });
    expect(storage.ensureReadyCalls).toBe(0);
    expect(lines.join('\n')).toContain('uploads directory not found');
  });

  it('uses encoder oriented width and skips existing variants and svg bases', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.png`, Buffer.from('legacy-png'));
    storage.files.set(`${UUID_A}-640.webp`, Buffer.from('existing'));
    storage.files.set(`${UUID_B}.svg`, Buffer.from('<svg/>'));
    const encoder = new FakeEncoder();
    encoder.widthByContent = { 'legacy-png': 700 };
    const lines: string[] = [];

    const report = await backfillMediaVariants({
      storage,
      encoder,
      apply: false,
      log: (line) => lines.push(line),
    });

    // 700px oriented width plans 320 + 640; 640 already exists, so only 320.
    expect(report.scannedBases).toBe(1);
    expect(report.plannedVariants).toBe(1);
    expect(report.skipped).toBe(1);
    expect(lines.join('\n')).toContain(`${UUID_A}.png -> ${UUID_A}-320.webp`);
  });

  it('apply writes missing variants via storage.put and counts encode failures per variant', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('base-a'));
    const encoder = new FakeEncoder();
    encoder.failWidths.add(640);
    const lines: string[] = [];

    const report = await backfillMediaVariants({
      storage,
      encoder,
      apply: true,
      log: (line) => lines.push(line),
    });

    expect(storage.ensureReadyCalls).toBe(1);
    expect(report.scannedBases).toBe(1);
    expect(report.plannedVariants).toBe(3);
    expect(report.generated).toBe(2);
    expect(report.failed).toBe(1);
    expect(storage.putCalls).toEqual([`${UUID_A}-320.webp`, `${UUID_A}-960.webp`]);
    expect(storage.files.get(`${UUID_A}-320.webp`)?.toString('utf8')).toBe('variant-320');
    expect(lines.join('\n')).toContain('[failed]');
  });

  it('counts a failing storage.read and continues with the remaining bases', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('unreadable'));
    storage.files.set(`${UUID_B}.webp`, Buffer.from('readable'));
    storage.failRead.add(`${UUID_A}.webp`);
    const encoder = new FakeEncoder();
    const lines: string[] = [];

    const report = await backfillMediaVariants({
      storage,
      encoder,
      apply: false,
      log: (line) => lines.push(line),
    });

    expect(report.scannedBases).toBe(2);
    expect(report.failed).toBe(1);
    expect(report.plannedVariants).toBe(3);
    expect(lines.join('\n')).toContain(`[failed] ${UUID_A}.webp`);
    expect(lines.join('\n')).toContain(`${UUID_B}.webp -> ${UUID_B}-320.webp`);
  });

  it('scannedBases counts every raster base, not only bases with missing variants', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('complete'));
    for (const width of [320, 640, 960]) {
      storage.files.set(`${UUID_A}-${width}.webp`, Buffer.from('v'));
    }
    storage.files.set(`${UUID_B}.webp`, Buffer.from('missing'));
    const encoder = new FakeEncoder();
    encoder.widthByContent = { complete: 1000, missing: 320 };

    const report = await backfillMediaVariants({
      storage,
      encoder,
      apply: false,
      log: () => undefined,
    });

    expect(report.scannedBases).toBe(2);
    expect(report.plannedVariants).toBe(1);
  });
});

describe('collectGarbageMedia', () => {
  it('dry-run reports orphans without deleting anything', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('a'));
    storage.files.set(`${UUID_A}-320.webp`, Buffer.from('v'));
    const references = new FakeReferences(new Set());
    const lines: string[] = [];

    const report = await collectGarbageMedia({
      storage,
      references,
      apply: false,
      log: (line) => lines.push(line),
    });

    expect(report).toEqual({
      orphanBases: 1,
      orphanVariants: 1,
      removed: 0,
      failed: 0,
      rootMissing: false,
    });
    expect(storage.deleted).toEqual([]);
    expect(lines.join('\n')).toContain('[dry-run] orphan base');
    expect(lines.join('\n')).toContain('[dry-run] orphan variant');
  });

  it('apply deletes orphan bases, their variants and standalone orphan variants', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('a'));
    storage.files.set(`${UUID_A}-320.webp`, Buffer.from('v'));
    storage.files.set(`${UUID_B}-960.webp`, Buffer.from('standalone'));
    storage.files.set(`${UUID_C}.webp`, Buffer.from('referenced'));
    storage.files.set(`${UUID_C}-320.webp`, Buffer.from('referenced-variant'));
    const references = new FakeReferences(new Set([`${UUID_C}.webp`]));

    const report = await collectGarbageMedia({
      storage,
      references,
      apply: true,
      log: () => undefined,
    });

    expect(report).toEqual({
      orphanBases: 1,
      orphanVariants: 2,
      removed: 3,
      failed: 0,
      rootMissing: false,
    });
    expect(storage.deleted.sort()).toEqual(
      [`${UUID_A}.webp`, `${UUID_A}-320.webp`, `${UUID_B}-960.webp`].sort(),
    );
    expect(storage.files.has(`${UUID_C}.webp`)).toBe(true);
    expect(storage.files.has(`${UUID_C}-320.webp`)).toBe(true);
  });

  it('protects legacy .png base and .webp variants by UUID', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.png`, Buffer.from('a'));
    storage.files.set(`${UUID_A}-320.webp`, Buffer.from('v'));

    const byBase = await collectGarbageMedia({
      storage,
      references: new FakeReferences(new Set([`${UUID_A}.png`])),
      apply: true,
      log: () => undefined,
    });
    expect(byBase.removed).toBe(0);
    expect(storage.files.has(`${UUID_A}.png`)).toBe(true);
    expect(storage.files.has(`${UUID_A}-320.webp`)).toBe(true);

    const byVariant = await collectGarbageMedia({
      storage,
      references: new FakeReferences(new Set([`${UUID_A}-320.webp`])),
      apply: true,
      log: () => undefined,
    });
    expect(byVariant.removed).toBe(0);
    expect(storage.files.has(`${UUID_A}.png`)).toBe(true);
  });

  it('protects base and variants when the reference is a wrapped own-media path', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('a'));
    storage.files.set(`${UUID_A}-320.webp`, Buffer.from('v'));

    const report = await collectGarbageMedia({
      storage,
      references: new FakeReferences(new Set([`/media/${UUID_A}.webp`])),
      apply: true,
      log: () => undefined,
    });

    expect(report.removed).toBe(0);
    expect(report.orphanBases).toBe(0);
    expect(report.orphanVariants).toBe(0);
  });

  it('counts failed deletes and continues with the rest', async () => {
    const storage = new FakeStorage();
    storage.files.set(`${UUID_A}.webp`, Buffer.from('a'));
    storage.files.set(`${UUID_B}.webp`, Buffer.from('b'));
    storage.failDelete.add(`${UUID_A}.webp`);

    const report = await collectGarbageMedia({
      storage,
      references: new FakeReferences(new Set()),
      apply: true,
      log: () => undefined,
    });

    expect(report.failed).toBe(1);
    expect(report.removed).toBe(1);
    expect(storage.files.has(`${UUID_A}.webp`)).toBe(true);
    expect(storage.files.has(`${UUID_B}.webp`)).toBe(false);
  });

  it('reports rootMissing without touching references', async () => {
    const storage = new FakeStorage();
    storage.notFound = true;
    const references = new FakeReferences(new Set());
    const lines: string[] = [];

    const report = await collectGarbageMedia({
      storage,
      references,
      apply: true,
      log: (line) => lines.push(line),
    });

    expect(report).toEqual({
      orphanBases: 0,
      orphanVariants: 0,
      removed: 0,
      failed: 0,
      rootMissing: true,
    });
    expect(references.collectAllCalls).toBe(0);
    expect(lines.join('\n')).toContain('uploads directory not found');
  });
});
