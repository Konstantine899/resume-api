import { describe, expect, it } from 'vitest';

import {
  isMediaKeyReferenced,
  mediaReferenceBaseKey,
  mediaReferenceUuid,
  normalizeMediaReference,
} from './media-reference';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const OTHER_UUID = '4b3d4c8f-9a1b-7d6e-5f4a-3b2c2f1c9a7e';
const BASE_WEBP = `${UUID}.webp`;
const BASE_PNG = `${UUID}.png`;
const BASE_SVG = `${UUID}.svg`;
const VARIANT_640 = `${UUID}-640.webp`;
const INLINE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

describe('normalizeMediaReference / mediaReferenceBaseKey', () => {
  it('leaves bare base keys unchanged', () => {
    expect(normalizeMediaReference(BASE_SVG)).toEqual({
      value: BASE_SVG,
      changed: false,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(BASE_SVG)).toBe(BASE_SVG);
  });

  it('normalizes bare variant keys to their base key', () => {
    expect(normalizeMediaReference(VARIANT_640)).toEqual({
      value: BASE_WEBP,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(VARIANT_640)).toBe(BASE_WEBP);
  });

  it('trims whitespace around keys', () => {
    expect(normalizeMediaReference(`  ${BASE_WEBP}  `)).toEqual({
      value: BASE_WEBP,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`  ${VARIANT_640}  `)).toEqual({
      value: BASE_WEBP,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`  ${VARIANT_640}  `)).toBe(BASE_WEBP);
  });

  it('extracts base keys from own /media/ and /images/ relative paths', () => {
    expect(normalizeMediaReference(`/media/${BASE_SVG}`)).toEqual({
      value: BASE_SVG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`/images/projects/${BASE_WEBP}`)).toEqual({
      value: BASE_WEBP,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`/media/${BASE_SVG}?x=1#top`)).toEqual({
      value: BASE_SVG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`/images/projects/${VARIANT_640}?v=2`)).toEqual({
      value: BASE_WEBP,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`/media/${BASE_SVG}?x=1`)).toBe(BASE_SVG);
  });

  it('accepts trailing slashes on own-media paths and URLs', () => {
    expect(normalizeMediaReference(`/media/${BASE_SVG}/`)).toEqual({
      value: BASE_SVG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`https://host/media/${BASE_SVG}/`)).toEqual({
      value: BASE_SVG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`/images/projects/${VARIANT_640}/`)).toBe(BASE_WEBP);
  });

  it('extracts base keys from own /media/ and /images/ absolute URLs', () => {
    expect(normalizeMediaReference(`https://host/media/${BASE_SVG}?x=1#top`)).toEqual({
      value: BASE_SVG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`http://localhost:3000/images/projects/${BASE_WEBP}`)).toEqual({
      value: BASE_WEBP,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`https://host/media/${BASE_SVG}?x=1`)).toBe(BASE_SVG);
  });

  it('accepts uppercase URL schemes', () => {
    expect(normalizeMediaReference(`HTTPS://HOST/media/${BASE_SVG}?x=1`)).toEqual({
      value: BASE_SVG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`HTTP://localhost/images/${BASE_WEBP}`)).toBe(BASE_WEBP);
  });

  it('rejects traversal path segments instead of treating them as own media', () => {
    for (const value of [
      `/media/../${BASE_SVG}`,
      `/images/x/../../${BASE_SVG}`,
      `https://host/media/x/../${BASE_SVG}`,
      `https://host/images/../${BASE_SVG}`,
    ]) {
      expect(normalizeMediaReference(value)).toEqual({
        value,
        changed: false,
        skippedLegacy: true,
        skippedAmbiguous: false,
      });
      expect(mediaReferenceBaseKey(value)).toBeNull();
      expect(mediaReferenceUuid(value)).toBeNull();
    }
  });

  it('resolves variant references through an optional base-key resolver', () => {
    const resolver = (uuid: string) => (uuid === UUID ? BASE_PNG : null);
    expect(normalizeMediaReference(VARIANT_640, { baseKeyForUuid: resolver })).toEqual({
      value: BASE_PNG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`/media/${VARIANT_640}`, { baseKeyForUuid: resolver })).toEqual({
      value: BASE_PNG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(
      mediaReferenceBaseKey(`https://host/media/${VARIANT_640}`, { baseKeyForUuid: resolver }),
    ).toBe(BASE_PNG);
  });

  it('leaves ambiguous variant references untouched and flags them', () => {
    expect(normalizeMediaReference(VARIANT_640, { baseKeyForUuid: () => null })).toEqual({
      value: VARIANT_640,
      changed: false,
      skippedLegacy: false,
      skippedAmbiguous: true,
    });
    expect(
      mediaReferenceBaseKey(`/media/${VARIANT_640}`, { baseKeyForUuid: () => null }),
    ).toBeNull();
    // Non-variant references never invoke the resolver.
    expect(
      normalizeMediaReference(`/media/${BASE_PNG}`, {
        baseKeyForUuid: () => {
          throw new Error('resolver should not run for base keys');
        },
      }),
    ).toEqual({
      value: BASE_PNG,
      changed: true,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
  });

  it('leaves external URLs and protocol-relative URLs untouched', () => {
    expect(normalizeMediaReference(`https://cdn.example/${BASE_WEBP}`)).toEqual({
      value: `https://cdn.example/${BASE_WEBP}`,
      changed: false,
      skippedLegacy: true,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`https://cdn.example/${BASE_WEBP}`)).toBeNull();

    expect(normalizeMediaReference('https://example.com/icon.svg')).toEqual({
      value: 'https://example.com/icon.svg',
      changed: false,
      skippedLegacy: true,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey('https://example.com/icon.svg')).toBeNull();

    expect(normalizeMediaReference(`//host/media/${BASE_SVG}`)).toEqual({
      value: `//host/media/${BASE_SVG}`,
      changed: false,
      skippedLegacy: true,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`//host/media/${BASE_SVG}`)).toBeNull();
  });

  it('does not rewrite non-own leading-slash paths', () => {
    expect(normalizeMediaReference(`/assets/${BASE_SVG}`)).toEqual({
      value: `/assets/${BASE_SVG}`,
      changed: false,
      skippedLegacy: true,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`/assets/${BASE_SVG}`)).toBeNull();

    expect(normalizeMediaReference(`/foo/${BASE_WEBP}`)).toEqual({
      value: `/foo/${BASE_WEBP}`,
      changed: false,
      skippedLegacy: true,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(`/foo/${BASE_WEBP}`)).toBeNull();
  });

  it('leaves inline SVG untouched', () => {
    expect(normalizeMediaReference(INLINE_SVG)).toEqual({
      value: INLINE_SVG,
      changed: false,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(normalizeMediaReference(`  ${INLINE_SVG}  `)).toEqual({
      value: `  ${INLINE_SVG}  `,
      changed: false,
      skippedLegacy: false,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey(INLINE_SVG)).toBeNull();
  });

  it('preserves legacy non-key own-media paths and flags them as skipped', () => {
    expect(normalizeMediaReference('/images/projects/hero.webp')).toEqual({
      value: '/images/projects/hero.webp',
      changed: false,
      skippedLegacy: true,
      skippedAmbiguous: false,
    });
    expect(mediaReferenceBaseKey('/images/projects/hero.webp')).toBeNull();
  });

  it('leaves non-string, empty and ordinary strings unchanged', () => {
    for (const value of [null, undefined, 42, '   ', 'react']) {
      expect(normalizeMediaReference(value)).toEqual({
        value,
        changed: false,
        skippedLegacy: false,
        skippedAmbiguous: false,
      });
      expect(mediaReferenceBaseKey(value)).toBeNull();
      expect(mediaReferenceUuid(value)).toBeNull();
    }
  });
});

describe('mediaReferenceUuid', () => {
  it('extracts the UUID from bare keys, variants and own-media wrappers', () => {
    expect(mediaReferenceUuid(BASE_PNG)).toBe(UUID);
    expect(mediaReferenceUuid(VARIANT_640)).toBe(UUID);
    expect(mediaReferenceUuid(`/media/${VARIANT_640}`)).toBe(UUID);
    expect(mediaReferenceUuid(`https://host/media/${BASE_SVG}`)).toBe(UUID);
    expect(mediaReferenceUuid(`https://cdn.example/${BASE_SVG}`)).toBeNull();
  });
});

describe('isMediaKeyReferenced', () => {
  it('matches normalized base keys and UUID-wide references', () => {
    expect(isMediaKeyReferenced(new Set([BASE_WEBP]), BASE_WEBP)).toBe(true);
    expect(isMediaKeyReferenced(new Set([`${UUID}-320.webp`]), BASE_WEBP)).toBe(true);
    // A stored legacy variant reference must protect a legacy-extension base.
    expect(isMediaKeyReferenced(new Set([`${UUID}-320.webp`]), BASE_PNG)).toBe(true);
    expect(isMediaKeyReferenced(new Set([`/media/${UUID}-320.webp`]), BASE_PNG)).toBe(true);
    expect(isMediaKeyReferenced(new Set([BASE_PNG]), `${OTHER_UUID}.png`)).toBe(false);
    expect(isMediaKeyReferenced(new Set(), BASE_PNG)).toBe(false);
  });
});
