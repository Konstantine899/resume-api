import 'dotenv/config';

import { parseEnv } from '../../../../config/env';
import { redactErrorMessage } from '../../../../logger/redaction';
import { PrismaService } from '../../../../prisma/prisma.service';
import { collectGarbageMedia } from '../../application/media-maintenance';
import { LocalDiskStorage } from '../../infrastructure/local-disk.storage';
import { PrismaMediaReferences } from '../../infrastructure/prisma-media-references';

const env = parseEnv();
const apply = process.argv.includes('--apply');
const prisma = new PrismaService();
const storage = new LocalDiskStorage(env.UPLOADS_DIR);
const references = new PrismaMediaReferences(prisma);

async function main(): Promise<void> {
  try {
    const report = await collectGarbageMedia({
      storage,
      references,
      apply,
      log: (line) => console.log(line),
    });
    console.log(
      `[gc-media] mode=${apply ? 'apply' : 'dry-run'} orphanBases=${report.orphanBases} orphanVariants=${report.orphanVariants} removed=${report.removed} failed=${report.failed} rootMissing=${report.rootMissing}${apply ? '' : ' (pass --apply to delete)'}`,
    );
    if (report.rootMissing) {
      if (apply) {
        process.exitCode = 1;
      } else {
        console.log('[gc-media] warning: uploads directory not found; dry-run has nothing to scan');
      }
    }
    if (report.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(redactErrorMessage(error));
  process.exitCode = 1;
});
