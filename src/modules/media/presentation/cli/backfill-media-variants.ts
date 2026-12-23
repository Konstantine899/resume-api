import 'dotenv/config';

import { parseEnv } from '../../../../config/env';
import { redactErrorMessage } from '../../../../logger/redaction';
import { backfillMediaVariants } from '../../application/media-maintenance';
import { LocalDiskStorage } from '../../infrastructure/local-disk.storage';
import { SharpVariantEncoder } from '../../infrastructure/sharp-variant-encoder';

const env = parseEnv();
const apply = process.argv.includes('--apply');
const storage = new LocalDiskStorage(env.UPLOADS_DIR);
const encoder = new SharpVariantEncoder();

async function main(): Promise<void> {
  const report = await backfillMediaVariants({
    storage,
    encoder,
    apply,
    log: (line) => console.log(line),
  });
  console.log(
    `[backfill-media-variants] mode=${apply ? 'apply' : 'dry-run'} scannedBases=${report.scannedBases} plannedVariants=${report.plannedVariants} generated=${report.generated} skipped=${report.skipped} failed=${report.failed} rootMissing=${report.rootMissing}`,
  );
  if (report.rootMissing) {
    if (apply) {
      process.exitCode = 1;
    } else {
      console.log(
        '[backfill-media-variants] warning: uploads directory not found; dry-run has nothing to scan',
      );
    }
  }
  if (!apply) {
    console.log('Pass --apply to write missing variants.');
  }
  if (report.failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(redactErrorMessage(error));
  process.exitCode = 1;
});
