import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../prisma/prisma.service';
import { collectMediaReferenceKeys } from './media-reference-keys';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const BASE_KEY = `${UUID}.svg`;
const PORTRAIT_KEY = '4b3d4c8f-9a1b-7d6e-5f4a-3b2c2f1c9a7e.png';
const IMAGE_KEY = '9a1b7d6e-5f4a-3b2c-2f1c-9a7e4b3d4c8f.webp';
const TECH_KEY = '7d6e5f4a-3b2c-2f1c-9a7e-4b3d4c8f9a1b.webp';

interface MockData {
  about: Array<{ portrait: string | null }>;
  projects: Array<{ image: string }>;
  technologies: Array<{ url: string }>;
  skills: Array<{ technologies: unknown }>;
}

function mockPrisma(data: Partial<MockData>): PrismaService {
  return {
    aboutContent: { findMany: vi.fn(async () => data.about ?? []) },
    project: { findMany: vi.fn(async () => data.projects ?? []) },
    technology: { findMany: vi.fn(async () => data.technologies ?? []) },
    skillCategory: { findMany: vi.fn(async () => data.skills ?? []) },
  } as unknown as PrismaService;
}

describe('collectMediaReferenceKeys', () => {
  it('collects a base media key stored in SkillCategory.technologies[].iconSvg', async () => {
    const prisma = mockPrisma({
      skills: [{ technologies: [{ name: 'React', iconSvg: BASE_KEY }] }],
    });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(BASE_KEY)).toBe(true);
  });

  it('trims portrait, image, url and iconSvg references', async () => {
    const prisma = mockPrisma({
      about: [{ portrait: `  ${PORTRAIT_KEY}  ` }],
      projects: [{ image: `  ${IMAGE_KEY}  ` }],
      technologies: [{ url: `  ${TECH_KEY}  ` }],
      skills: [{ technologies: [{ name: 'React', iconSvg: `  ${BASE_KEY}  ` }] }],
    });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(PORTRAIT_KEY)).toBe(true);
    expect(keys.has(IMAGE_KEY)).toBe(true);
    expect(keys.has(TECH_KEY)).toBe(true);
    expect(keys.has(BASE_KEY)).toBe(true);
  });

  it('ignores inline SVG / http(s) values and skips malformed entries without throwing', async () => {
    const prisma = mockPrisma({
      about: [{ portrait: null }],
      skills: [
        {
          technologies: [
            { name: 'Svg', iconSvg: '<svg><script>alert(1)</script></svg>' },
            { name: 'Url', iconSvg: 'https://example.com/icon.svg' },
            { name: 'Number', iconSvg: 42 },
            null,
            'not-an-object',
          ],
        },
        { technologies: 'not-an-array' },
        { technologies: null },
      ],
    });

    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(BASE_KEY)).toBe(false);
    // Inline SVG / URL strings are added verbatim but never match real file names.
    expect(keys.has('<svg><script>alert(1)</script></svg>')).toBe(true);
    expect(keys.has('https://example.com/icon.svg')).toBe(true);
    // Non-string and malformed entries are skipped; only the two string icons remain.
    expect(keys.size).toBe(2);
  });
});
