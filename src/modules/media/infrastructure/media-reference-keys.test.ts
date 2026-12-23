import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../prisma/prisma.service';
import { collectMediaReferenceKeys } from './media-reference-keys';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const BASE_KEY = `${UUID}.svg`;
const PORTRAIT_UUID = '4b3d4c8f-9a1b-7d6e-5f4a-3b2c2f1c9a7e';
const PORTRAIT_KEY = `${PORTRAIT_UUID}.png`;
const IMAGE_KEY = '9a1b7d6e-5f4a-3b2c-2f1c-9a7e4b3d4c8f.webp';
const TECH_KEY = '7d6e5f4a-3b2c-2f1c-9a7e-4b3d4c8f9a1b.webp';

// Variant keys always carry the `.webp` extension, so they normalize to the
// base key of the same uuid with `.webp` (not the original base extension).
const PORTRAIT_VARIANT = `${PORTRAIT_UUID}-320.webp`;
const PORTRAIT_VARIANT_BASE = `${PORTRAIT_UUID}.webp`;
const IMAGE_VARIANT = IMAGE_KEY.replace(/\.webp$/, '-640.webp');
const TECH_VARIANT = TECH_KEY.replace(/\.webp$/, '-960.webp');
const SVG_VARIANT = `${UUID}-320.webp`;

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

  it('normalizes own-media wrapped references to their base key', async () => {
    const prisma = mockPrisma({
      about: [{ portrait: `/media/${PORTRAIT_KEY}` }],
      projects: [{ image: `/images/projects/${IMAGE_KEY}?v=1` }],
      technologies: [{ url: `https://host/media/${TECH_KEY}` }],
      skills: [{ technologies: [{ name: 'React', iconSvg: `/media/${SVG_VARIANT}` }] }],
    });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(PORTRAIT_KEY)).toBe(true);
    expect(keys.has(IMAGE_KEY)).toBe(true);
    expect(keys.has(TECH_KEY)).toBe(true);
    expect(keys.has(`${UUID}.webp`)).toBe(true);
    expect(keys.has(`/media/${PORTRAIT_KEY}`)).toBe(false);
  });

  it('normalizes a stored variant key to its base key (about.portrait)', async () => {
    const prisma = mockPrisma({ about: [{ portrait: PORTRAIT_VARIANT }] });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(PORTRAIT_VARIANT_BASE)).toBe(true);
    expect(keys.has(PORTRAIT_VARIANT)).toBe(false);
  });

  it('normalizes a stored variant key to its base key (projects[].image)', async () => {
    const prisma = mockPrisma({ projects: [{ image: IMAGE_VARIANT }] });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(IMAGE_KEY)).toBe(true);
    expect(keys.has(IMAGE_VARIANT)).toBe(false);
  });

  it('normalizes a stored variant key to its base key (technologies[].url)', async () => {
    const prisma = mockPrisma({ technologies: [{ url: TECH_VARIANT }] });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(TECH_KEY)).toBe(true);
    expect(keys.has(TECH_VARIANT)).toBe(false);
  });

  it('normalizes a stored variant key to its base key (skills[].iconSvg)', async () => {
    const prisma = mockPrisma({
      skills: [{ technologies: [{ name: 'React', iconSvg: SVG_VARIANT }] }],
    });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(`${UUID}.webp`)).toBe(true);
    expect(keys.has(SVG_VARIANT)).toBe(false);
  });

  it('dedupes different variants of the same uuid to one base key', async () => {
    const prisma = mockPrisma({
      skills: [
        { technologies: [{ name: 'A', iconSvg: `${UUID}-320.webp` }] },
        { technologies: [{ name: 'B', iconSvg: `${UUID}-640.webp` }] },
      ],
    });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.size).toBe(1);
    expect(keys.has(`${UUID}.webp`)).toBe(true);
  });

  it('trims before normalizing a padded variant key', async () => {
    const prisma = mockPrisma({ about: [{ portrait: `  ${SVG_VARIANT}  ` }] });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(`${UUID}.webp`)).toBe(true);
    expect(keys.has(`  ${SVG_VARIANT}  `)).toBe(false);
  });

  it('does not extract a base key out of an absolute URL', async () => {
    const prisma = mockPrisma({
      technologies: [{ url: `https://cdn.example/${UUID}.webp` }],
    });
    const keys = await collectMediaReferenceKeys(prisma);
    expect(keys.has(`${UUID}.webp`)).toBe(false);
  });

  it('adds inline SVG / http(s) values verbatim and skips non-string or malformed entries', async () => {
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
