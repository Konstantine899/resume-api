import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../prisma/prisma.service';
import type { MediaReferenceEntry } from '../domain/ports';
import { PrismaMediaReferenceRepository } from './prisma-media-reference-repository';

const UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const ICON_KEY = `${UUID}.svg`;

interface MockData {
  about: Array<{ id: string; portrait: string | null }>;
  projects: Array<{ id: string; image: string }>;
  technologies: Array<{ key: string; url: string }>;
  skills: Array<{ category: string; technologies: unknown }>;
}

function createRepository(data: Partial<MockData> = {}) {
  const state: MockData = {
    about: data.about ?? [],
    projects: data.projects ?? [],
    technologies: data.technologies ?? [],
    skills: data.skills ?? [],
  };
  const updates = {
    about: vi.fn(async ({ where, data: patch }: { where: { id: string }; data: unknown }) => {
      state.about = state.about.map((row) =>
        row.id === where.id ? { ...row, ...(patch as { portrait: string | null }) } : row,
      );
    }),
    project: vi.fn(async ({ where, data: patch }: { where: { id: string }; data: unknown }) => {
      state.projects = state.projects.map((row) =>
        row.id === where.id ? { ...row, ...(patch as { image: string }) } : row,
      );
    }),
    technology: vi.fn(async ({ where, data: patch }: { where: { key: string }; data: unknown }) => {
      state.technologies = state.technologies.map((row) =>
        row.key === where.key ? { ...row, ...(patch as { url: string }) } : row,
      );
    }),
    skill: vi.fn(async ({ where, data: patch }: { where: { category: string }; data: unknown }) => {
      state.skills = state.skills.map((row) =>
        row.category === where.category ? { ...row, ...(patch as { technologies: unknown }) } : row,
      );
    }),
  };

  const client = {
    aboutContent: {
      findMany: vi.fn(async () =>
        state.about.map((row) => ({ id: row.id, portrait: row.portrait })),
      ),
      update: updates.about,
    },
    project: {
      findMany: vi.fn(async () => state.projects.map((row) => ({ id: row.id, image: row.image }))),
      update: updates.project,
    },
    technology: {
      findMany: vi.fn(async () =>
        state.technologies.map((row) => ({ key: row.key, url: row.url })),
      ),
      update: updates.technology,
    },
    skillCategory: {
      findMany: vi.fn(async () =>
        state.skills.map((row) => ({ category: row.category, technologies: row.technologies })),
      ),
      findUnique: vi.fn(
        async ({ where }: { where: { category: string } }) =>
          state.skills.find((row) => row.category === where.category) ?? null,
      ),
      update: updates.skill,
    },
  };
  const transaction = vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(client));
  const prisma = { ...client, $transaction: transaction } as unknown as PrismaService;

  return {
    repository: new PrismaMediaReferenceRepository(prisma),
    updates,
    state,
    transaction,
  };
}

describe('PrismaMediaReferenceRepository.list', () => {
  it('flattens about, project, technology and skill references with indices', async () => {
    const { repository } = createRepository({
      about: [{ id: 'singleton', portrait: `${UUID}.png` }],
      projects: [{ id: 'p1', image: `${UUID}.webp` }],
      technologies: [{ key: 'react', url: `${UUID}.webp` }],
      skills: [
        {
          category: 'frontend',
          technologies: [
            { name: 'No icon' },
            { name: 'React', iconSvg: ICON_KEY, invertInDark: true },
            'not-an-object',
            null,
            { name: 'Other', iconSvg: `${UUID}.webp` },
          ],
        },
        { category: 'broken', technologies: 'not-an-array' },
        { category: 'default-icon', technologies: [{ name: 'Empty', iconSvg: 42 }] },
        { category: 'null-portrait-base', technologies: [] },
      ],
    });
    const entries = await repository.list();
    // `state.about` has only one row; a null portrait row is excluded below.
    expect(entries).toEqual([
      { scope: 'about', id: 'singleton', field: 'portrait', value: `${UUID}.png` },
      { scope: 'project', id: 'p1', field: 'image', value: `${UUID}.webp` },
      { scope: 'technology', id: 'react', field: 'url', value: `${UUID}.webp` },
      { scope: 'skill', id: 'frontend', index: 1, field: 'iconSvg', value: ICON_KEY },
      { scope: 'skill', id: 'frontend', index: 4, field: 'iconSvg', value: `${UUID}.webp` },
    ]);
  });

  it('skips about rows without a portrait', async () => {
    const { repository } = createRepository({
      about: [{ id: 'singleton', portrait: null }],
    });
    await expect(repository.list()).resolves.toEqual([]);
  });
});

describe('PrismaMediaReferenceRepository.update', () => {
  it('updates each scalar scope by its identifier', async () => {
    const { repository, updates, state } = createRepository({
      about: [{ id: 'singleton', portrait: `${UUID}.png` }],
      projects: [{ id: 'p1', image: `${UUID}.webp` }],
      technologies: [{ key: 'react', url: `${UUID}.webp` }],
    });

    await repository.update(
      { scope: 'about', id: 'singleton', field: 'portrait', value: `${UUID}.png` },
      `${UUID}.png`,
    );
    await repository.update(
      { scope: 'project', id: 'p1', field: 'image', value: `${UUID}.webp` },
      `${UUID}.webp`,
    );
    await repository.update(
      { scope: 'technology', id: 'react', field: 'url', value: `${UUID}.webp` },
      `${UUID}.webp`,
    );

    expect(updates.about).toHaveBeenCalledWith({
      where: { id: 'singleton' },
      data: { portrait: `${UUID}.png` },
    });
    expect(updates.project).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { image: `${UUID}.webp` },
    });
    expect(updates.technology).toHaveBeenCalledWith({
      where: { key: 'react' },
      data: { url: `${UUID}.webp` },
    });
    expect(state.about[0]?.portrait).toBe(`${UUID}.png`);
  });

  it('patches only the selected skill icon while preserving siblings and fields', async () => {
    const original = [
      { name: 'React', iconSvg: `/media/${ICON_KEY}`, invertInDark: true, iconFilter: 'none' },
      { name: 'Vue', iconSvg: `${UUID}.webp`, invertInDark: false, iconFilter: 'invert' },
      { name: 'Plain' },
    ];
    const { repository, updates, state, transaction } = createRepository({
      skills: [{ category: 'frontend', technologies: original }],
    });
    const entry: MediaReferenceEntry = {
      scope: 'skill',
      id: 'frontend',
      index: 0,
      field: 'iconSvg',
      value: `/media/${ICON_KEY}`,
    };

    await repository.update(entry, ICON_KEY);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(updates.skill).toHaveBeenCalledTimes(1);
    expect(state.skills[0]?.technologies).toEqual([
      { name: 'React', iconSvg: ICON_KEY, invertInDark: true, iconFilter: 'none' },
      { name: 'Vue', iconSvg: `${UUID}.webp`, invertInDark: false, iconFilter: 'invert' },
      { name: 'Plain' },
    ]);
    // Original array was not mutated in place.
    expect(original[0]?.iconSvg).toBe(`/media/${ICON_KEY}`);

    // Idempotent single-field patch: a second update changes nothing.
    const snapshot = state.skills[0]?.technologies;
    await repository.update(entry, ICON_KEY);
    expect(state.skills[0]?.technologies).toEqual(snapshot);
  });
});
