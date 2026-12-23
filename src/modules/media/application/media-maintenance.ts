// Maintenance use cases (migration/backfill/GC). Application layer only:
// depends on domain helpers and ports, never on Prisma, sharp, fs or NestJS.

import { redactErrorMessage, stripUrlUserinfo } from '../../../logger/redaction';
import { MediaNotFoundError } from '../domain/media-errors';
import {
  parseMediaKey,
  variantMediaKey,
  VARIANT_WIDTHS,
  type VariantWidth,
} from '../domain/media-key';
import { mediaReferenceUuid, normalizeMediaReference } from '../domain/media-reference';
import type {
  MediaReferenceEntry,
  MediaReferenceRepository,
  MediaReferences,
  MediaStorage,
  MediaVariantEncoder,
} from '../domain/ports';

export type MaintenanceLog = (line: string) => void;

// ---------- pure helpers ----------

/**
 * Missing variant widths for a base key: only widths <= the oriented source
 * width whose variant key is not already present. SVG bases have no variants.
 */
export function planMissingVariants(
  baseKey: string,
  sourceWidth: number,
  existingKeys: ReadonlySet<string>,
): VariantWidth[] {
  const parsed = parseMediaKey(baseKey);
  if (!parsed || parsed.variantWidth !== null || parsed.extension === 'svg') {
    return [];
  }
  if (!Number.isFinite(sourceWidth) || sourceWidth <= 0) {
    return [];
  }
  return VARIANT_WIDTHS.filter(
    (width) => width <= sourceWidth && !existingKeys.has(variantMediaKey(parsed.uuid, width)),
  );
}

export interface MediaGcClassification {
  protectedBases: string[];
  orphanBases: string[];
  protectedVariants: string[];
  orphanVariants: string[];
  ignoredEntries: string[];
}

/**
 * Classifies directory entry names against referenced base keys by UUID:
 * variants are always WebP even when the base uses a legacy extension, so
 * protection cannot rely on exact base-key equality. Any entry whose UUID is
 * referenced is protected; unreferenced base/variant entries are orphans.
 *
 * UUID-wide protection is intentionally conservative: a stale legacy-extension
 * file sharing a referenced UUID is over-protected (kept on disk) rather than
 * risking deletion of a file the document still references.
 */
export function classifyMediaGc(
  entries: readonly string[],
  references: ReadonlySet<string>,
): MediaGcClassification {
  const referencedUuids = new Set<string>();
  for (const reference of references) {
    const uuid = mediaReferenceUuid(reference);
    if (uuid !== null) {
      referencedUuids.add(uuid);
    }
  }

  const classification: MediaGcClassification = {
    protectedBases: [],
    orphanBases: [],
    protectedVariants: [],
    orphanVariants: [],
    ignoredEntries: [],
  };

  for (const entry of entries) {
    const parsed = parseMediaKey(entry);
    if (!parsed) {
      classification.ignoredEntries.push(entry);
      continue;
    }
    const protectedByUuid = referencedUuids.has(parsed.uuid);
    if (parsed.variantWidth === null) {
      if (protectedByUuid) {
        classification.protectedBases.push(entry);
      } else {
        classification.orphanBases.push(entry);
      }
    } else if (protectedByUuid) {
      classification.protectedVariants.push(entry);
    } else {
      classification.orphanVariants.push(entry);
    }
  }

  return classification;
}

// ---------- migrate document image paths ----------

export interface MigrateMediaPathsDeps {
  repository: MediaReferenceRepository;
  /** Base keys found on disk; disambiguates variant references' base extension. */
  existingKeys: ReadonlySet<string>;
  apply: boolean;
  log: MaintenanceLog;
}

export interface MigrateMediaPathsReport {
  about: number;
  projects: number;
  technologies: number;
  /** Changed skill icon entries (`SkillCategory.technologies[].iconSvg`), not categories. */
  skillIcons: number;
  skipped: number;
  /** Variant references whose base extension could not be resolved uniquely. */
  skippedAmbiguous: number;
  scanned: number;
}

/** Strip query/fragment and URL userinfo before logging untrusted stored values. */
function redactForLog(value: unknown): string {
  if (typeof value !== 'string') {
    return String(value);
  }
  const hashIndex = value.indexOf('#');
  const withoutHash = hashIndex >= 0 ? value.slice(0, hashIndex) : value;
  const queryIndex = withoutHash.indexOf('?');
  const cleaned = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  return stripUrlUserinfo(cleaned);
}

/**
 * Migration resolver: among base keys on disk sharing the UUID, exactly one
 * wins; zero or multiple candidates are ambiguous (`null`).
 */
export function buildBaseKeyResolver(
  existingKeys: ReadonlySet<string>,
): (uuid: string) => string | null {
  const basesByUuid = new Map<string, string[]>();
  for (const key of existingKeys) {
    const parsed = parseMediaKey(key);
    if (!parsed || parsed.variantWidth !== null) {
      continue;
    }
    const list = basesByUuid.get(parsed.uuid) ?? [];
    list.push(key);
    basesByUuid.set(parsed.uuid, list);
  }
  return (uuid) => {
    const bases = basesByUuid.get(uuid);
    return bases !== undefined && bases.length === 1 ? bases[0] : null;
  };
}

function incrementScope(report: MigrateMediaPathsReport, entry: MediaReferenceEntry): void {
  switch (entry.scope) {
    case 'about':
      report.about += 1;
      return;
    case 'project':
      report.projects += 1;
      return;
    case 'technology':
      report.technologies += 1;
      return;
    case 'skill':
      report.skillIcons += 1;
      return;
  }
}

function entryLocation(entry: MediaReferenceEntry): string {
  if (entry.scope === 'skill') {
    return `[skill:${entry.id}] technologies[${entry.index ?? '?'}].${entry.field}`;
  }
  return `[${entry.scope}:${entry.id}] ${entry.field}`;
}

/** Logs each reference that would change and optionally persists normalized values. */
export async function migrateMediaPaths({
  repository,
  existingKeys,
  apply,
  log,
}: MigrateMediaPathsDeps): Promise<MigrateMediaPathsReport> {
  const entries = await repository.list();
  const options = { baseKeyForUuid: buildBaseKeyResolver(existingKeys) };
  const report: MigrateMediaPathsReport = {
    about: 0,
    projects: 0,
    technologies: 0,
    skillIcons: 0,
    skipped: 0,
    skippedAmbiguous: 0,
    scanned: entries.length,
  };

  for (const entry of entries) {
    const result = normalizeMediaReference(entry.value, options);
    const location = entryLocation(entry);
    if (result.skippedLegacy) {
      report.skipped += 1;
      log(`[skipped] ${location} ${redactForLog(entry.value)}`);
    }
    if (result.skippedAmbiguous) {
      report.skippedAmbiguous += 1;
      log(`[skipped-ambiguous] ${location} ${redactForLog(entry.value)}`);
    }
    if (!result.changed) {
      continue;
    }
    incrementScope(report, entry);
    const line = `${location} ${redactForLog(entry.value)} -> ${redactForLog(result.value)}`;
    if (apply) {
      await repository.update(entry, result.value);
      log(`[applied] ${line}`);
    } else {
      log(`[dry-run] ${line}`);
    }
  }

  return report;
}

// ---------- backfill media variants ----------

export interface BackfillMediaVariantsDeps {
  storage: MediaStorage;
  encoder: MediaVariantEncoder;
  apply: boolean;
  log: MaintenanceLog;
}

export interface BackfillMediaVariantsReport {
  scannedBases: number;
  plannedVariants: number;
  generated: number;
  skipped: number;
  failed: number;
  rootMissing: boolean;
}

/** Plans and (with `apply`) writes missing WebP variants for raster bases. */
export async function backfillMediaVariants({
  storage,
  encoder,
  apply,
  log,
}: BackfillMediaVariantsDeps): Promise<BackfillMediaVariantsReport> {
  let entries: string[];
  try {
    entries = await storage.list();
  } catch (error) {
    if (error instanceof MediaNotFoundError) {
      log('[backfill-media-variants] uploads directory not found');
      return {
        scannedBases: 0,
        plannedVariants: 0,
        generated: 0,
        skipped: 0,
        failed: 0,
        rootMissing: true,
      };
    }
    throw error;
  }

  if (apply) {
    await storage.ensureReady();
  }

  const existingKeys = new Set(entries);
  const updates: Array<{ base: string; data: Buffer; widths: VariantWidth[] }> = [];
  let scannedBases = 0;
  let skipped = 0;
  let failed = 0;

  for (const entry of entries) {
    const parsed = parseMediaKey(entry);
    if (!parsed || parsed.variantWidth !== null) {
      continue;
    }
    if (parsed.extension === 'svg') {
      skipped += 1;
      continue;
    }
    scannedBases += 1;

    let data: Buffer | null;
    try {
      data = await storage.read(entry);
    } catch (error) {
      failed += 1;
      log(`[failed] ${entry}: base file could not be read: ${redactErrorMessage(error)}`);
      continue;
    }
    if (data === null) {
      failed += 1;
      log(`[failed] ${entry}: base file could not be read`);
      continue;
    }
    let sourceWidth: number | null;
    try {
      sourceWidth = await encoder.orientedWidth(data);
    } catch {
      sourceWidth = null;
    }
    if (sourceWidth === null) {
      failed += 1;
      log(`[failed] ${entry}: unreadable metadata`);
      continue;
    }

    const missing = planMissingVariants(entry, sourceWidth, existingKeys);
    if (missing.length > 0) {
      updates.push({ base: entry, data, widths: missing });
    }
  }

  let generated = 0;
  for (const update of updates) {
    const parsed = parseMediaKey(update.base);
    if (!parsed) {
      continue;
    }
    for (const width of update.widths) {
      const variantKey = variantMediaKey(parsed.uuid, width);
      const plan = `${update.base} -> ${variantKey}`;
      if (!apply) {
        log(`[dry-run] ${plan}`);
        continue;
      }
      try {
        const encoded = await encoder.encodeVariant(update.data, width);
        await storage.put(variantKey, encoded);
        generated += 1;
        log(`[applied] ${plan}`);
      } catch (error) {
        failed += 1;
        log(`[failed] ${plan}: ${redactErrorMessage(error)}`);
      }
    }
  }

  return {
    scannedBases,
    plannedVariants: updates.reduce((sum, update) => sum + update.widths.length, 0),
    generated,
    skipped,
    failed,
    rootMissing: false,
  };
}

// ---------- garbage collect media ----------

export interface CollectGarbageMediaDeps {
  storage: MediaStorage;
  references: MediaReferences;
  apply: boolean;
  log: MaintenanceLog;
}

export interface CollectGarbageMediaReport {
  orphanBases: number;
  orphanVariants: number;
  removed: number;
  failed: number;
  rootMissing: boolean;
}

/** Deletes (with `apply`) media files whose UUID is referenced by no document. */
export async function collectGarbageMedia({
  storage,
  references,
  apply,
  log,
}: CollectGarbageMediaDeps): Promise<CollectGarbageMediaReport> {
  let entries: string[];
  try {
    entries = await storage.list();
  } catch (error) {
    if (error instanceof MediaNotFoundError) {
      log('[gc-media] uploads directory not found');
      return { orphanBases: 0, orphanVariants: 0, removed: 0, failed: 0, rootMissing: true };
    }
    throw error;
  }

  const refs = await references.collectAll();
  const classification = classifyMediaGc(entries, refs);
  let removed = 0;
  let failed = 0;

  const processEntry = async (key: string, label: string): Promise<void> => {
    if (!apply) {
      log(`[dry-run] orphan ${label} ${key}`);
      return;
    }
    try {
      await storage.delete(key);
      removed += 1;
      log(`[applied] removed ${key}`);
    } catch (error) {
      failed += 1;
      log(`[failed] ${key}: ${redactErrorMessage(error)}`);
    }
  };

  for (const key of classification.orphanBases) {
    await processEntry(key, 'base');
  }
  for (const key of classification.orphanVariants) {
    await processEntry(key, 'variant');
  }

  return {
    orphanBases: classification.orphanBases.length,
    orphanVariants: classification.orphanVariants.length,
    removed,
    failed,
    rootMissing: false,
  };
}
