// Single source of truth for normalizing document-held media references.
// Domain-only: no NestJS, Prisma, HTTP or sharp imports.
//
// A document may hold a flat base key, a legacy variant key, or an own-media
// path/URL (`/media/...`, `/images/...`, `http(s)://host/media/...`). Only
// references whose basename parses as a media key are rewritten to the flat
// base key; everything else is left untouched.

import { parseMediaKey, toBaseMediaKey } from './media-key';

const IMAGE_EXTENSION_RE = /\.(?:png|jpe?g|webp|gif|svg|avif)$/i;
const OWN_MEDIA_PREFIXES = ['/media/', '/images/'] as const;

export interface NormalizeMediaReferenceOptions {
  /**
   * Resolves the real base key for a variant UUID (migration only). Returning
   * `null` marks the variant reference as ambiguous instead of guessing `.webp`.
   */
  baseKeyForUuid?: (uuid: string) => string | null;
}

export interface NormalizedMediaReference {
  value: unknown;
  changed: boolean;
  skippedLegacy: boolean;
  skippedAmbiguous: boolean;
}

interface ReferenceAnalysis {
  baseKey: string | null;
  uuid: string | null;
  skippedLegacy: boolean;
  skippedAmbiguous: boolean;
}

function unchanged(
  value: unknown,
  skippedLegacy = false,
  skippedAmbiguous = false,
): NormalizedMediaReference {
  return { value, changed: false, skippedLegacy, skippedAmbiguous };
}

function rejected(skippedLegacy: boolean): ReferenceAnalysis {
  return { baseKey: null, uuid: null, skippedLegacy, skippedAmbiguous: false };
}

function stripQueryAndFragment(value: string): string {
  const hashIndex = value.indexOf('#');
  const withoutHash = hashIndex >= 0 ? value.slice(0, hashIndex) : value;
  const queryIndex = withoutHash.indexOf('?');
  return queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
}

function basename(value: string): string {
  const segments = value.replace(/\/+$/, '').split('/');
  return segments.at(-1) ?? '';
}

function hasOwnMediaPrefix(pathname: string): boolean {
  return OWN_MEDIA_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function hasTraversalSegment(pathname: string): boolean {
  return pathname.split('/').some((segment) => segment === '.' || segment === '..');
}

function looksLikeImageBasename(value: string): boolean {
  return IMAGE_EXTENSION_RE.test(value);
}

/**
 * Raw path portion of an absolute URL, before the WHATWG URL parser collapses
 * dot segments — traversal must be detected on the original path.
 */
function rawUrlPathname(trimmed: string): string {
  const afterScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const pathStart = afterScheme.search(/[/?#]/);
  if (pathStart < 0) {
    return '/';
  }
  const rest = afterScheme.slice(pathStart);
  if (rest.startsWith('?') || rest.startsWith('#')) {
    return '/';
  }
  const end = rest.search(/[?#]/);
  return end >= 0 ? rest.slice(0, end) : rest;
}

function resolveVariantBaseKey(
  uuid: string,
  options: NormalizeMediaReferenceOptions,
): string | null {
  if (!options.baseKeyForUuid) {
    return `${uuid}.webp`;
  }
  return options.baseKeyForUuid(uuid);
}

function analyzeKeyCandidate(
  candidate: string,
  options: NormalizeMediaReferenceOptions,
): ReferenceAnalysis | null {
  const parsed = parseMediaKey(candidate);
  if (!parsed) {
    return null;
  }
  if (parsed.variantWidth !== null) {
    const baseKey = resolveVariantBaseKey(parsed.uuid, options);
    if (baseKey === null) {
      return {
        baseKey: null,
        uuid: parsed.uuid,
        skippedLegacy: false,
        skippedAmbiguous: true,
      };
    }
    return {
      baseKey,
      uuid: parsed.uuid,
      skippedLegacy: false,
      skippedAmbiguous: false,
    };
  }
  return {
    baseKey: toBaseMediaKey(candidate),
    uuid: parsed.uuid,
    skippedLegacy: false,
    skippedAmbiguous: false,
  };
}

function analyze(trimmed: string, options: NormalizeMediaReferenceOptions): ReferenceAnalysis {
  const bare = analyzeKeyCandidate(trimmed, options);
  if (bare) {
    return bare;
  }

  // Protocol-relative URLs are external, never own-media paths.
  if (trimmed.startsWith('//')) {
    const name = basename(stripQueryAndFragment(trimmed));
    return rejected(looksLikeImageBasename(name));
  }

  if (trimmed.startsWith('/')) {
    const pathname = stripQueryAndFragment(trimmed);
    const name = basename(pathname);
    const ownPrefix = hasOwnMediaPrefix(pathname);
    if (!hasTraversalSegment(pathname) && ownPrefix) {
      const candidate = analyzeKeyCandidate(name, options);
      if (candidate) {
        return candidate;
      }
    }
    return rejected(looksLikeImageBasename(name) || ownPrefix);
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const rawPath = rawUrlPathname(trimmed);
      if (hasTraversalSegment(rawPath)) {
        return rejected(looksLikeImageBasename(basename(rawPath)) || hasOwnMediaPrefix(rawPath));
      }
      const url = new URL(trimmed);
      const name = basename(url.pathname);
      if (hasOwnMediaPrefix(url.pathname)) {
        const candidate = analyzeKeyCandidate(name, options);
        if (candidate) {
          return candidate;
        }
      }
      return rejected(looksLikeImageBasename(name));
    } catch {
      return rejected(false);
    }
  }

  return rejected(false);
}

/**
 * Normalizes a stored media reference to its base media key when it is a bare
 * key/variant, an own-media relative path, or an own-media http(s) URL.
 * Everything else (inline SVG, external URLs, protocol-relative URLs, traversal
 * paths, unknown paths/strings) is left untouched; legacy-looking unparseable
 * paths are flagged so callers can report them. Variant references whose base
 * extension cannot be resolved uniquely are left untouched and flagged as
 * ambiguous.
 */
export function normalizeMediaReference(
  value: unknown,
  options: NormalizeMediaReferenceOptions = {},
): NormalizedMediaReference {
  if (typeof value !== 'string') {
    return unchanged(value);
  }
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.startsWith('<')) {
    return unchanged(value);
  }

  const analysis = analyze(trimmed, options);
  if (analysis.baseKey === null) {
    return unchanged(value, analysis.skippedLegacy, analysis.skippedAmbiguous);
  }
  return {
    value: analysis.baseKey,
    changed: analysis.baseKey !== value,
    skippedLegacy: false,
    skippedAmbiguous: false,
  };
}

/**
 * Extracts the normalized base key from a stored reference, or `null` when the
 * value does not point at an own media key (inline SVG, external URL,
 * protocol-relative URL, traversal path, non-key string, non-string).
 */
export function mediaReferenceBaseKey(
  value: unknown,
  options: NormalizeMediaReferenceOptions = {},
): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.startsWith('<')) {
    return null;
  }
  return analyze(trimmed, options).baseKey;
}

/**
 * Extracts the UUID a stored reference points at (bare key/variant or wrapped
 * own-media path/URL), regardless of extension. Used to protect a whole media
 * object by UUID in the delete guard, GC and migration.
 */
export function mediaReferenceUuid(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.startsWith('<')) {
    return null;
  }
  return analyze(trimmed, {}).uuid;
}

/**
 * Shared delete-guard rule: protect when the reference set contains the
 * candidate's normalized base key, or any reference shares the candidate's
 * UUID (a legacy variant reference such as `<uuid>-320.webp` normalizes to
 * `<uuid>.webp` but still refers to a legacy `.png`/`.jpg` base).
 */
export function isMediaKeyReferenced(references: ReadonlySet<string>, key: string): boolean {
  const trimmed = key.trim();
  if (trimmed === '') {
    return false;
  }
  if (references.has(trimmed)) {
    return true;
  }
  const candidateBaseKey = mediaReferenceBaseKey(trimmed) ?? toBaseMediaKey(trimmed);
  if (candidateBaseKey !== null && references.has(candidateBaseKey)) {
    return true;
  }
  const candidateUuid = mediaReferenceUuid(trimmed);
  if (candidateUuid === null) {
    return false;
  }
  for (const reference of references) {
    if (mediaReferenceUuid(reference) === candidateUuid) {
      return true;
    }
  }
  return false;
}
