import 'dotenv/config';

import { parseEnv } from '../../../../config/env';
import { redactErrorMessage } from '../../../../logger/redaction';
import { PrismaService } from '../../../../prisma/prisma.service';
import { migrateMediaPaths } from '../../application/media-maintenance';
import { MediaNotFoundError } from '../../domain/media-errors';
import { LocalDiskStorage } from '../../infrastructure/local-disk.storage';
import { PrismaMediaReferenceRepository } from '../../infrastructure/prisma-media-reference-repository';

const env = parseEnv();
const apply = process.argv.includes('--apply');
const prisma = new PrismaService();
const repository = new PrismaMediaReferenceRepository(prisma);
const storage = new LocalDiskStorage(env.UPLOADS_DIR);

async function loadExistingKeys(): Promise<Set<string>> {
  try {
    return new Set(await storage.list());
  } catch (error) {
    if (error instanceof MediaNotFoundError) {
      console.log(
        '[migrate-document-image-paths] uploads directory not found; variant references whose base is not on disk will be skipped as ambiguous',
      );
      return new Set();
    }
    throw error;
  }
}

async function main(): Promise<void> {
  try {
    const existingKeys = await loadExistingKeys();
    const report = await migrateMediaPaths({
      repository,
      existingKeys,
      apply,
      log: (line) => console.log(line),
    });
    console.log(
      `[migrate-document-image-paths] mode=${apply ? 'apply' : 'dry-run'} scanned=${report.scanned} about=${report.about} projects=${report.projects} technologies=${report.technologies} skillIconEntries=${report.skillIcons} skipped=${report.skipped} skippedAmbiguous=${report.skippedAmbiguous}`,
    );
    if (!apply) {
      console.log('Pass --apply to persist changes.');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(redactErrorMessage(error));
  process.exitCode = 1;
});
