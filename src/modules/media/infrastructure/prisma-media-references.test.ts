import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../prisma/prisma.service';
import { PrismaMediaReferences } from './prisma-media-references';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const BASE_KEY = `${UUID}.svg`;
const OTHER_KEY = '4b3d4c8f-9a1b-7d6e-5f4a-3b2c2f1c9a7e.webp';

function createReferences(skillTech: Array<Record<string, unknown>>): PrismaMediaReferences {
  const prisma = {
    aboutContent: { findMany: vi.fn(async () => []) },
    project: { findMany: vi.fn(async () => []) },
    technology: { findMany: vi.fn(async () => []) },
    skillCategory: { findMany: vi.fn(async () => [{ technologies: skillTech }]) },
  } as unknown as PrismaService;
  return new PrismaMediaReferences(prisma);
}

describe('PrismaMediaReferences.isReferenced', () => {
  it('returns true when the key exists only in SkillCategory.technologies[].iconSvg', async () => {
    const references = createReferences([{ name: 'React', iconSvg: BASE_KEY }]);
    await expect(references.isReferenced(BASE_KEY)).resolves.toBe(true);
  });

  it('returns false when the key is referenced nowhere', async () => {
    const references = createReferences([{ name: 'React', iconSvg: BASE_KEY }]);
    await expect(references.isReferenced(OTHER_KEY)).resolves.toBe(false);
  });

  it('treats a stored variant key as a reference to its base key', async () => {
    const references = createReferences([{ name: 'React', iconSvg: `${UUID}-320.webp` }]);
    await expect(references.isReferenced(`${UUID}.webp`)).resolves.toBe(true);
  });
});
