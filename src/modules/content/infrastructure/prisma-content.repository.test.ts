import { describe, expect, it, vi } from 'vitest';

import { Prisma } from '../../../generated/prisma/client';
import { ContentNotFoundError } from '../application/errors';
import type { ContentPrismaClient } from './content-prisma-client';
import {
  PrismaJobRepository,
  PrismaProjectRepository,
  PrismaSkillCategoryRepository,
  PrismaTechnologyRepository,
} from './prisma-content.repository';

function prismaRecordNotFound(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Record not found', {
    code: 'P2025',
    clientVersion: 'test',
  });
}

function dbWith(client: Record<string, unknown>): ContentPrismaClient {
  return { client: () => client } as unknown as ContentPrismaClient;
}

describe('content repositories map Prisma P2025 to ContentNotFoundError', () => {
  interface DeletableRepository {
    delete(key: string): Promise<void>;
  }
  const cases: Array<{
    name: string;
    build: (client: Record<string, unknown>) => DeletableRepository;
    invoke: (repository: DeletableRepository) => Promise<void>;
  }> = [
    {
      name: 'project',
      build: (client) => new PrismaProjectRepository(dbWith({ project: client })),
      invoke: (repository) => repository.delete('missing-id'),
    },
    {
      name: 'skill category',
      build: (client) => new PrismaSkillCategoryRepository(dbWith({ skillCategory: client })),
      invoke: (repository) => repository.delete('missing'),
    },
    {
      name: 'job',
      build: (client) => new PrismaJobRepository(dbWith({ job: client })),
      invoke: (repository) => repository.delete('missing-id'),
    },
    {
      name: 'technology',
      build: (client) => new PrismaTechnologyRepository(dbWith({ technology: client })),
      invoke: (repository) => repository.delete('missing'),
    },
  ];

  it.each(cases)(
    'maps a lost delete race for $name to 404 (ContentNotFoundError)',
    async ({ build, invoke }) => {
      const deleteRow = vi.fn().mockRejectedValue(prismaRecordNotFound());
      const repository = build({ delete: deleteRow });

      await expect(invoke(repository)).rejects.toBeInstanceOf(ContentNotFoundError);
      expect(deleteRow).toHaveBeenCalledOnce();
    },
  );

  it('rethrows unrelated Prisma errors unchanged', async () => {
    const failure = new Prisma.PrismaClientKnownRequestError('FK violation', {
      code: 'P2003',
      clientVersion: 'test',
    });
    const repository = new PrismaProjectRepository(
      dbWith({ project: { delete: vi.fn().mockRejectedValue(failure) } }),
    );

    await expect(repository.delete('id')).rejects.toBe(failure);
  });

  it('resolves when the row still exists', async () => {
    const repository = new PrismaTechnologyRepository(
      dbWith({ technology: { delete: vi.fn().mockResolvedValue({}) } }),
    );

    await expect(repository.delete('react')).resolves.toBeUndefined();
  });
});
