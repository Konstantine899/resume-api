import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { SharpVariantEncoder } from './sharp-variant-encoder';

const encoder = new SharpVariantEncoder();

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 51, g: 102, b: 153 } },
  })
    .png()
    .toBuffer();
}

describe('SharpVariantEncoder', () => {
  it('reports the oriented width of a raster base and null when undecodable', async () => {
    expect(await encoder.orientedWidth(await png(800, 400))).toBe(800);

    const rotated = await sharp({
      create: { width: 900, height: 1200, channels: 3, background: '#336699' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect(await encoder.orientedWidth(rotated)).toBe(1200);

    expect(await encoder.orientedWidth(Buffer.from('not an image'))).toBeNull();
  });

  it('encodes WebP variants without enlargement', async () => {
    const source = await png(800, 400);

    const variant = await encoder.encodeVariant(source, 320);
    const meta = await sharp(variant).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(320);
    expect(meta.height).toBe(160);

    const capped = await encoder.encodeVariant(source, 960);
    const cappedMeta = await sharp(capped).metadata();
    expect(cappedMeta.format).toBe('webp');
    expect(cappedMeta.width).toBe(800);
  });
});
