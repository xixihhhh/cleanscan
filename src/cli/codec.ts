import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { RGBAImage } from '../engine/types.js';

export type SupportedFormat = 'png' | 'jpeg';

/** Detect image format by magic bytes first, falling back to file extension. */
export function detectFormat(buf: Uint8Array, filePath?: string): SupportedFormat {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) {
    return 'jpeg';
  }
  const ext = (filePath ? path.extname(filePath) : '').toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'jpeg';
  if (ext === '.png') return 'png';
  throw new Error(
    `Unsupported image format${filePath ? ` for "${filePath}"` : ''}. Supported formats: PNG, JPEG.`
  );
}

/** Decode PNG or JPEG bytes into a clean RGBAImage. */
export function decodeImageBuffer(
  buf: Buffer | Uint8Array,
  filePath?: string
): RGBAImage {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const fmt = detectFormat(bytes, filePath);

  if (fmt === 'png') {
    const parsed = PNG.sync.read(bytes);
    return {
      width: parsed.width,
      height: parsed.height,
      data: new Uint8ClampedArray(parsed.data)
    };
  }

  const decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data)
  };
}

/** Load PNG or JPEG file from disk into an RGBAImage. */
export function readImageFile(filePath: string): RGBAImage {
  const buf = fs.readFileSync(filePath);
  return decodeImageBuffer(buf, filePath);
}

/** Encode an RGBAImage to lossless PNG bytes. */
export function encodePng(img: RGBAImage): Uint8Array {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return new Uint8Array(PNG.sync.write(png));
}

/** Encode an RGBAImage to high-DPI JPEG bytes (quality 1..100). */
export function encodeJpeg(img: RGBAImage, quality = 92): Uint8Array {
  const encoded = jpeg.encode(
    {
      width: img.width,
      height: img.height,
      data: Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength)
    },
    Math.max(10, Math.min(100, quality))
  );
  return new Uint8Array(encoded.data);
}

/** Write an RGBAImage to disk as PNG or JPEG. */
export function writeImageFile(
  filePath: string,
  img: RGBAImage,
  format?: SupportedFormat,
  jpegQuality = 92
): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const ext = path.extname(filePath).toLowerCase();
  const fmt: SupportedFormat =
    format ?? (ext === '.jpg' || ext === '.jpeg' ? 'jpeg' : 'png');
  const bytes = fmt === 'jpeg' ? encodeJpeg(img, jpegQuality) : encodePng(img);
  fs.writeFileSync(filePath, bytes);
}
