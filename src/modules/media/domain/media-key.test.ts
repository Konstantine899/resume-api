import { describe, expect, it } from 'vitest';

import {
  allVariantKeys,
  baseMediaKey,
  isBaseMediaKey,
  isMediaKey,
  parseMediaKey,
  toBaseMediaKey,
  variantMediaKey,
} from './media-key';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';

describe('media keys (plan D1/D2)', () => {
  it('parses a base key', () => {
    expect(parseMediaKey(`${UUID}.webp`)).toEqual({
      uuid: UUID,
      extension: 'webp',
      variantWidth: null,
    });
    expect(parseMediaKey(`${UUID}.svg`)?.extension).toBe('svg');
  });

  it('parses the three variant widths', () => {
    for (const width of [320, 640, 960] as const) {
      expect(parseMediaKey(`${UUID}-${width}.webp`)).toEqual({
        uuid: UUID,
        extension: 'webp',
        variantWidth: width,
      });
    }
  });

  it('rejects traversal, unknown widths and unknown extensions', () => {
    expect(parseMediaKey(`../${UUID}.webp`)).toBeNull();
    expect(parseMediaKey(`${UUID}/x.webp`)).toBeNull();
    expect(parseMediaKey(`${UUID}-9999.webp`)).toBeNull();
    expect(parseMediaKey(`${UUID}-320.png`)).toBeNull();
    expect(parseMediaKey(`${UUID}.exe`)).toBeNull();
    expect(parseMediaKey('')).toBeNull();
    expect(isMediaKey('not-a-key')).toBe(false);
  });

  it('accepts legacy readable extensions (plan D10)', () => {
    expect(parseMediaKey(`${UUID}.jpg`)?.extension).toBe('jpg');
    expect(parseMediaKey(`${UUID}.jpeg`)?.extension).toBe('jpeg');
    expect(parseMediaKey(`${UUID}.gif`)?.extension).toBe('gif');
    expect(parseMediaKey(`${UUID}.png`)?.extension).toBe('png');
  });

  it('builds base, variant and the full variant set', () => {
    expect(baseMediaKey(UUID, 'webp')).toBe(`${UUID}.webp`);
    expect(variantMediaKey(UUID, 640)).toBe(`${UUID}-640.webp`);
    expect(allVariantKeys(UUID)).toEqual([
      `${UUID}-320.webp`,
      `${UUID}-640.webp`,
      `${UUID}-960.webp`,
    ]);
  });

  it('isBaseMediaKey accepts only base keys', () => {
    expect(isBaseMediaKey(`${UUID}.svg`)).toBe(true);
    expect(isBaseMediaKey(`${UUID}.jpeg`)).toBe(true);
    expect(isBaseMediaKey(`${UUID}-320.webp`)).toBe(false);
    expect(isBaseMediaKey('nope.svg')).toBe(false);
    expect(isBaseMediaKey('../evil.svg')).toBe(false);
  });

  describe('toBaseMediaKey', () => {
    it('maps every variant width to the base key', () => {
      for (const width of [320, 640, 960] as const) {
        expect(toBaseMediaKey(`${UUID}-${width}.webp`)).toBe(`${UUID}.webp`);
      }
    });

    it('leaves base keys unchanged', () => {
      expect(toBaseMediaKey(`${UUID}.webp`)).toBe(`${UUID}.webp`);
      expect(toBaseMediaKey(`${UUID}.svg`)).toBe(`${UUID}.svg`);
      expect(toBaseMediaKey(`${UUID}.jpeg`)).toBe(`${UUID}.jpeg`);
    });

    it('returns null for values outside the key allowlist', () => {
      expect(toBaseMediaKey('https://example.com/icon.svg')).toBeNull();
      expect(toBaseMediaKey('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBeNull();
      expect(toBaseMediaKey('')).toBeNull();
      expect(toBaseMediaKey(`${UUID}-9999.webp`)).toBeNull();
      expect(toBaseMediaKey(`${UUID}-320.png`)).toBeNull();
      expect(toBaseMediaKey(`../${UUID}.webp`)).toBeNull();
      expect(toBaseMediaKey(`${UUID}/x.webp`)).toBeNull();
    });
  });
});
