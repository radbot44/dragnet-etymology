import { PhotonImage, crop, resize, SamplingFilter } from '@cf-wasm/photon';
import { recordClipping } from '../src/lib/recordClippings.ts';

// Only decode a single bounded, still WebP from the proof-plate store.
// Limit pixels before allocating WASM memory, even for highly compressed scans.
function dimensions(bytes: Uint8Array) {
  const u16 = (i: number) => bytes[i] | (bytes[i + 1] << 8);
  const u24 = (i: number) => u16(i) | (bytes[i + 2] << 16);
  if (bytes.length < 30 || bytes.length > 5 * 1024 * 1024) return;
  if (String.fromCharCode(...bytes.subarray(8, 12)) !== 'WEBP') return;
  switch (String.fromCharCode(...bytes.subarray(12, 16))) {
    case 'VP8 ':
      return [u16(26) & 16383, u16(28) & 16383];
    case 'VP8L':
      return [(u16(21) & 16383) + 1, ((u24(22) >> 6) & 16383) + 1];
    case 'VP8X':
      if (!(bytes[20] & 2)) return [u24(24) + 1, u24(27) + 1];
  }
}

export function thumbnail(path: string, bytes: Uint8Array) {
  const [width, height] = dimensions(bytes) || [];
  if (!width || !height || width * height > 6300000) return;
  const id = path.split('/').pop()!.split('.')[0];
  const rect = recordClipping(id, path)?.excerpt;
  const original = PhotonImage.new_from_byteslice(bytes);
  let region: PhotonImage | undefined;
  let small: PhotonImage | undefined;
  try {
    if (rect) {
      const [x, y, w, h] = rect.map((n) => Math.round((n * width) / 1200));
      if (x + w <= width && y + h <= height) region = crop(original, x, y, x + w, y + h);
    }
    const source = region ?? original;
    const w = source.get_width(),
      h = source.get_height();
    const factor = Math.min(400 / w, 400 / h, 1);
    small = resize(
      source,
      Math.max(1, Math.round(w * factor)),
      Math.max(1, Math.round(h * factor)),
      SamplingFilter.Triangle,
    );
    return small.get_bytes_jpeg(83);
  } finally {
    small?.free();
    region?.free();
    original.free();
  }
}
