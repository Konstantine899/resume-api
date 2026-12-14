import { describe, expect, it } from 'vitest';

import { SkillCategory } from './aggregates';
import { ContentDomainError } from './content-domain-error';
import { SafeSvgDomainError } from './safe-svg';
import { assertSafeSkillIcon, isHttpUrl, isSafeSkillIcon } from './skill-icon';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const BASE_KEY = `${UUID}.svg`;
const VARIANT_KEY = `${UUID}-320.webp`;
const INLINE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

function createCategory(iconSvg: string): SkillCategory {
  return SkillCategory.create({
    category: 'frontend',
    categoryName: 'Frontend',
    technologies: [{ name: 'React', iconSvg }],
  });
}

describe('isHttpUrl', () => {
  it('accepts absolute http(s) URLs with a host', () => {
    expect(isHttpUrl('https://example.com/icon.svg')).toBe(true);
    expect(isHttpUrl('http://example.com')).toBe(true);
  });

  it('returns false without throwing for invalid shapes', () => {
    expect(isHttpUrl('http://')).toBe(false);
    expect(isHttpUrl('https://')).toBe(false);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('//evil.example')).toBe(false);
    expect(isHttpUrl('/relative')).toBe(false);
    expect(isHttpUrl(BASE_KEY)).toBe(false);
  });
});

describe('isSafeSkillIcon', () => {
  it('accepts inline SVG, a base media key and an http(s) URL', () => {
    expect(isSafeSkillIcon(INLINE_SVG)).toBe(true);
    expect(isSafeSkillIcon(BASE_KEY)).toBe(true);
    expect(isSafeSkillIcon('https://example.com/icon.svg')).toBe(true);
  });

  it('rejects script SVG, javascript:, data:, relative paths and variant keys', () => {
    expect(isSafeSkillIcon('<svg><script>alert(1)</script></svg>')).toBe(false);
    expect(isSafeSkillIcon('javascript:alert(1)')).toBe(false);
    expect(isSafeSkillIcon('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeSkillIcon('/icons/react.svg')).toBe(false);
    expect(isSafeSkillIcon(VARIANT_KEY)).toBe(false);
  });
});

describe('assertSafeSkillIcon', () => {
  it('returns the trimmed string for valid input', () => {
    expect(assertSafeSkillIcon(`  ${BASE_KEY}  `)).toBe(BASE_KEY);
    expect(assertSafeSkillIcon(`  ${INLINE_SVG}  `)).toBe(INLINE_SVG);
    expect(assertSafeSkillIcon('  https://example.com/icon.svg  ')).toBe(
      'https://example.com/icon.svg',
    );
  });

  it('does not throw for the three allowed forms', () => {
    expect(() => assertSafeSkillIcon(INLINE_SVG)).not.toThrow();
    expect(() => assertSafeSkillIcon(BASE_KEY)).not.toThrow();
    expect(() => assertSafeSkillIcon('https://example.com/icon.svg')).not.toThrow();
  });

  it('throws ContentDomainError (not SafeSvgDomainError) for invalid input', () => {
    for (const invalid of [
      '<svg><script>alert(1)</script></svg>',
      'javascript:alert(1)',
      'data:text/html,x',
      '/icons/react.svg',
      VARIANT_KEY,
    ]) {
      let caught: unknown;
      try {
        assertSafeSkillIcon(invalid);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ContentDomainError);
      expect(caught).not.toBeInstanceOf(SafeSvgDomainError);
      expect((caught as Error).name).toBe('ContentDomainError');
    }
  });
});

describe('SkillCategory icon persistence (E1.1)', () => {
  it('persists a trimmed inline SVG', () => {
    const category = createCategory(`  ${INLINE_SVG}  `);
    expect(category.technologies[0].iconSvg).toBe(INLINE_SVG);
  });

  it('accepts a base media key and an http(s) URL', () => {
    expect(createCategory(BASE_KEY).technologies[0].iconSvg).toBe(BASE_KEY);
    expect(createCategory('https://example.com/icon.svg').technologies[0].iconSvg).toBe(
      'https://example.com/icon.svg',
    );
  });

  it('still rejects a script SVG', () => {
    expect(() => createCategory('<svg><script>alert(1)</script></svg>')).toThrow(
      ContentDomainError,
    );
  });

  it('rejects a variant key', () => {
    expect(() => createCategory(VARIANT_KEY)).toThrow(ContentDomainError);
  });
});
