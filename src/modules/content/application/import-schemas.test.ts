import { describe, expect, it } from 'vitest';

import {
  aboutImportSchema,
  legacyImportSchema,
  projectImportSchema,
  skillTechnologyImportSchema,
} from './import-schemas';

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

describe('E12 import schema parity with E3', () => {
  it('accepts null for about.portrait', () => {
    expect(aboutImportSchema.safeParse({ fullName: 'Test User', portrait: null }).success).toBe(
      true,
    );
  });

  it('accepts null for project category, status and metrics', () => {
    const parsed = projectImportSchema.safeParse({
      description: { en: 'desc', ru: 'описание' },
      category: null,
      status: null,
      metrics: null,
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts techKey + invertInDarkOverride and keeps them in parsed data', () => {
    const parsed = skillTechnologyImportSchema.safeParse({
      name: 'Node',
      iconSvg: INLINE_SVG,
      techKey: 'node-js',
      invertInDarkOverride: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.techKey).toBe('node-js');
      expect(parsed.data.invertInDarkOverride).toBe(true);
    }
  });

  it('rejects invalid techKey slugs', () => {
    expect(
      skillTechnologyImportSchema.safeParse({
        name: 'React',
        iconSvg: INLINE_SVG,
        techKey: 'React JS',
      }).success,
    ).toBe(false);
  });

  it('rejects a non-boolean invertInDarkOverride', () => {
    expect(
      skillTechnologyImportSchema.safeParse({
        name: 'React',
        iconSvg: INLINE_SVG,
        invertInDarkOverride: 'yes',
      }).success,
    ).toBe(false);
  });

  it('accepts legacy top-level aliases via normalizeLegacyDump', () => {
    const parsed = legacyImportSchema.safeParse({
      aboutContent: { fullName: 'Test User' },
      project: [{ title: 'One', description: { en: 'desc', ru: 'описание' } }],
      skills: [
        {
          category: 'backend',
          categoryName: 'Backend',
          technologies: [
            {
              name: 'Node',
              iconSvg: INLINE_SVG,
              techKey: 'node',
              invertInDarkOverride: true,
            },
          ],
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.about?.fullName).toBe('Test User');
      expect(parsed.data.projects).toHaveLength(1);
      expect(parsed.data.skillCategories[0]?.technologies[0]?.techKey).toBe('node');
      expect(parsed.data.skillCategories[0]?.technologies[0]?.invertInDarkOverride).toBe(true);
    }
  });
});
