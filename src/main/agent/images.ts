import { nativeImage } from 'electron';
import type { PreparedImage } from './compare';

const LONGEST_EDGE = 1920;

/** Shrinks large screenshots. Everything stays in memory. */
export function prepareImage(png: Buffer): PreparedImage {
  let image = nativeImage.createFromBuffer(png);
  const size = image.getSize();
  const scale = LONGEST_EDGE / Math.max(size.width, size.height);
  if (scale < 1) {
    image = image.resize({ width: Math.round(size.width * scale), quality: 'best' });
  }
  const { width, height } = image.getSize();
  return {
    dataUrl: `data:image/png;base64,${image.toPNG().toString('base64')}`,
    width,
    height,
    thumbnail: image.resize({ width: 96, height: 54, quality: 'good' }).toBitmap(),
  };
}
