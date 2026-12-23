import sharp from 'sharp';

import type { VariantWidth } from '../domain/media-key';
import type { MediaVariantEncoder } from '../domain/ports';
import { LIMIT_INPUT_PIXELS, WEBP_QUALITY } from './sharp.constants';

/**
 * sharp adapter for backfilling missing variants from an existing raster base.
 * Mirrors `SharpMediaProcessor` limits and auto-orientation so generated
 * variants match upload-time output.
 */
export class SharpVariantEncoder implements MediaVariantEncoder {
  async orientedWidth(input: Buffer): Promise<number | null> {
    try {
      const metadata = await sharp(input, { limitInputPixels: LIMIT_INPUT_PIXELS }).metadata();
      const width = metadata.width ?? 0;
      const height = metadata.height ?? 0;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return null;
      }
      // EXIF orientations 5–8 rotate by 90°, swapping the axes.
      const swap = (metadata.orientation ?? 1) >= 5;
      return swap ? height : width;
    } catch {
      return null;
    }
  }

  async encodeVariant(input: Buffer, width: VariantWidth): Promise<Buffer> {
    return sharp(input, { limitInputPixels: LIMIT_INPUT_PIXELS })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  }
}
