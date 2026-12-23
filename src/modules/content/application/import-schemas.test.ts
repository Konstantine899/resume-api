import { describe, expect, it } from 'vitest';

import { skillTechnologyImportSchema } from './import-schemas';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const INLINE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

function parseIconSvg(iconSvg: string) {
  return skillTechnologyImportSchema.safeParse({ name: 'React', iconSvg });
}

describe('skillTechnologyImportSchema iconSvg alignment', () => {
  it.each([
    ['inline safe SVG', INLINE_SVG],
    ['base media key', `${UUID}.svg`],
    ['https URL', 'https://example.com/icon.svg'],
    ['http URL', 'http://example.com/icon.svg'],
  ])('accepts %s', (_label, iconSvg) => {
    expect(parseIconSvg(iconSvg).success).toBe(true);
  });

  it.each([
    ['script SVG', '<svg><script>alert(1)</script></svg>'],
    ['onload SVG', '<svg onload="alert(1)"></svg>'],
    ['variant key', `${UUID}-320.webp`],
    ['relative path', '/icons/react.svg'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['data URI', 'data:text/html,<script>alert(1)</script>'],
    ['non-http scheme', 'ftp://example.com/icon.svg'],
  ])('rejects %s', (_label, iconSvg) => {
    expect(parseIconSvg(iconSvg).success).toBe(false);
  });
});
