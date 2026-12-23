import type { PrismaService } from '../../../prisma/prisma.service';
import { mediaReferenceBaseKey } from '../domain/media-reference';

/**
 * Single source of truth for every media key a document may point at
 * (plan WU-2/D8). Used by both `PrismaMediaReferences` (DELETE guard) and the
 * `gc:media` CLI so the two can never drift.
 *
 * Takes the Prisma client as a parameter, so it is unit-testable with a mock
 * and never constructs a client or reads env.
 *
 * Bare keys/variants and own-media wrapped references (`/media/...`,
 * `/images/...`, `http(s)://host/media/...`) normalize to their base key;
 * non-key strings (external URL, inline SVG) are kept verbatim and never match
 * a file name.
 */
export async function collectMediaReferenceKeys(prisma: PrismaService): Promise<Set<string>> {
  const [about, projects, technologies, skillCategories] = await Promise.all([
    prisma.aboutContent.findMany({ select: { portrait: true } }),
    prisma.project.findMany({ select: { image: true } }),
    prisma.technology.findMany({ select: { url: true } }),
    prisma.skillCategory.findMany({ select: { technologies: true } }),
  ]);

  const refs = new Set<string>();
  const add = (value: unknown): void => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (trimmed !== '') refs.add(mediaReferenceBaseKey(trimmed) ?? trimmed);
  };

  for (const row of about) add(row.portrait);
  for (const row of projects) add(row.image);
  for (const row of technologies) add(row.url);
  for (const row of skillCategories) {
    const technologiesJson: unknown = row.technologies;
    if (!Array.isArray(technologiesJson)) continue;
    for (const entry of technologiesJson) {
      if (
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { iconSvg?: unknown }).iconSvg === 'string'
      ) {
        add((entry as { iconSvg: string }).iconSvg);
      }
    }
  }

  return refs;
}
