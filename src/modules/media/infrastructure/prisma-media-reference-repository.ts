import { Inject, Injectable } from '@nestjs/common';

import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { MediaReferenceEntry, MediaReferenceRepository } from '../domain/ports';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Prisma adapter for maintenance CLIs: lists every document-held media
 * reference and applies single-field updates (skill icons patch one JSON entry
 * while preserving the rest of the array verbatim).
 */
@Injectable()
export class PrismaMediaReferenceRepository implements MediaReferenceRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(): Promise<MediaReferenceEntry[]> {
    const [aboutRows, projectRows, technologyRows, skillRows] = await Promise.all([
      this.prisma.aboutContent.findMany({ select: { id: true, portrait: true } }),
      this.prisma.project.findMany({ select: { id: true, image: true } }),
      this.prisma.technology.findMany({ select: { key: true, url: true } }),
      this.prisma.skillCategory.findMany({ select: { category: true, technologies: true } }),
    ]);

    const entries: MediaReferenceEntry[] = [];

    for (const row of aboutRows) {
      if (row.portrait !== null) {
        entries.push({ scope: 'about', id: row.id, field: 'portrait', value: row.portrait });
      }
    }
    for (const row of projectRows) {
      entries.push({ scope: 'project', id: row.id, field: 'image', value: row.image });
    }
    for (const row of technologyRows) {
      entries.push({ scope: 'technology', id: row.key, field: 'url', value: row.url });
    }
    for (const row of skillRows) {
      const technologies: unknown = row.technologies;
      if (!Array.isArray(technologies)) {
        continue;
      }
      technologies.forEach((entry, index) => {
        if (isRecord(entry) && typeof entry.iconSvg === 'string') {
          entries.push({
            scope: 'skill',
            id: row.category,
            index,
            field: 'iconSvg',
            value: entry.iconSvg,
          });
        }
      });
    }

    return entries;
  }

  async update(entry: MediaReferenceEntry, value: unknown): Promise<void> {
    switch (entry.scope) {
      case 'about':
        await this.prisma.aboutContent.update({
          where: { id: entry.id },
          data: { portrait: value as string | null },
        });
        return;
      case 'project':
        await this.prisma.project.update({
          where: { id: entry.id },
          data: { image: value as string },
        });
        return;
      case 'technology':
        await this.prisma.technology.update({
          where: { key: entry.id },
          data: { url: value as string },
        });
        return;
      case 'skill':
        await this.updateSkillIcon(entry, value);
        return;
    }
  }

  private async updateSkillIcon(entry: MediaReferenceEntry, value: unknown): Promise<void> {
    const index = entry.index;
    if (index === undefined) {
      throw new Error(`skill reference ${entry.id} is missing an index`);
    }
    // Read-modify-write of the whole JSON array must be atomic, otherwise a
    // concurrent skill update between findUnique and update would be lost.
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.skillCategory.findUnique({
        where: { category: entry.id },
        select: { technologies: true },
      });
      if (!row) {
        throw new Error(`skill category ${entry.id} not found`);
      }
      const current: unknown = row.technologies;
      if (!Array.isArray(current)) {
        throw new Error(`skill category ${entry.id} technologies is not an array`);
      }
      const currentEntry: unknown = current[index];
      if (!isRecord(currentEntry)) {
        throw new Error(`skill category ${entry.id} entry ${index} is not an object`);
      }
      const next = [...current];
      next[index] = { ...currentEntry, iconSvg: value };
      await tx.skillCategory.update({
        where: { category: entry.id },
        data: { technologies: next as Prisma.InputJsonValue },
      });
    });
  }
}
