import { RGBAImage } from './types.js';

const HEIC_EXT_RE = /\.(heic|heif)$/i;
const HEIC_MIME_SET = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence'
]);
const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1'
]);

export type HeicDecodeErrorCode =
  | 'EMPTY_BUFFER'
  | 'NO_IMAGES'
  | 'UNSUPPORTED_VARIANT'
  | 'DECODER_UNAVAILABLE'
  | 'DISPLAY_FAILED';

export class HeicDecodeError extends Error {
  readonly code: HeicDecodeErrorCode;

  constructor(code: HeicDecodeErrorCode, message: string) {
    super(message);
    this.name = 'HeicDecodeError';
    this.code = code;
  }
}

export interface HeifDecodedImageHandle {
  get_width(): number;
  get_height(): number;
  display(
    imageData: { data: Uint8ClampedArray; width: number; height: number },
    callback: (
      displayData: { data: Uint8ClampedArray; width: number; height: number } | null
    ) => void
  ): void;
  free?: () => void;
}

export interface HeicDecoderModule {
  HeifDecoder: new () => {
    decode(data: Uint8Array | ArrayBuffer): HeifDecodedImageHandle[];
  };
}

export interface DecodedHeicResult {
  image: RGBAImage;
  naturalWidth: number;
  naturalHeight: number;
}

export function isHeicFileName(name: string): boolean {
  return HEIC_EXT_RE.test(name.trim());
}

export function isHeicMimeType(mime: string): boolean {
  return HEIC_MIME_SET.has(mime.trim().toLowerCase());
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 4 > bytes.byteLength) return '';
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

/**
 * Inspects ISO Base Media File Format `ftyp` header box to detect HEIC/HEIF containers
 * regardless of file extension or missing browser MIME type (common via AirDrop/Finder).
 */
export function hasHeicMagicBytes(buffer: Uint8Array | ArrayBuffer): boolean {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 12) return false;
  if (readFourCC(bytes, 4) !== 'ftyp') return false;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredBoxSize = view.getUint32(0, false);
  const boxEnd =
    declaredBoxSize >= 12
      ? Math.min(bytes.byteLength, declaredBoxSize)
      : Math.min(bytes.byteLength, 64);

  const majorBrand = readFourCC(bytes, 8).toLowerCase();
  if (HEIC_BRANDS.has(majorBrand)) return true;

  // Check compatible brands starting at byte 16 (after 4-byte minor_version)
  for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
    const brand = readFourCC(bytes, offset).toLowerCase();
    if (HEIC_BRANDS.has(brand)) return true;
  }
  return false;
}

export function isHeicFile(
  file: { name?: string; type?: string },
  headerBytes?: Uint8Array | ArrayBuffer
): boolean {
  if (file.type && isHeicMimeType(file.type)) return true;
  if (file.name && isHeicFileName(file.name)) return true;
  if (headerBytes && hasHeicMagicBytes(headerBytes)) return true;
  return false;
}

/**
 * Bilinearly scales RGBA document scans down to fit `maxDimension` so fine printed text
 * stays sharp while keeping local RAM usage responsive. Pure JS (Node + Browser safe).
 */
export function downscaleHeicImage(
  image: RGBAImage,
  maxDimension: number
): RGBAImage {
  if (maxDimension <= 0) return image;
  const longEdge = Math.max(image.width, image.height);
  if (longEdge <= maxDimension) return image;

  const scale = maxDimension / longEdge;
  const targetW = Math.max(16, Math.round(image.width * scale));
  const targetH = Math.max(16, Math.round(image.height * scale));
  const out = new Uint8ClampedArray(targetW * targetH * 4);
  const src = image.data;
  const xRatio = (image.width - 1) / Math.max(1, targetW - 1);
  const yRatio = (image.height - 1) / Math.max(1, targetH - 1);

  for (let y = 0; y < targetH; y++) {
    const sy = y * yRatio;
    const y0 = Math.floor(sy);
    const y1 = Math.min(image.height - 1, y0 + 1);
    const fy = sy - y0;
    const fy0 = 1 - fy;

    const row0 = y0 * image.width;
    const row1 = y1 * image.width;
    const dstRow = y * targetW;

    for (let x = 0; x < targetW; x++) {
      const sx = x * xRatio;
      const x0 = Math.floor(sx);
      const x1 = Math.min(image.width - 1, x0 + 1);
      const fx = sx - x0;
      const fx0 = 1 - fx;

      const i00 = (row0 + x0) * 4;
      const i10 = (row0 + x1) * 4;
      const i01 = (row1 + x0) * 4;
      const i11 = (row1 + x1) * 4;

      const w00 = fx0 * fy0;
      const w10 = fx * fy0;
      const w01 = fx0 * fy;
      const w11 = fx * fy;

      const di = (dstRow + x) * 4;
      out[di] = Math.round(
        src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11
      );
      out[di + 1] = Math.round(
        src[i00 + 1] * w00 +
          src[i10 + 1] * w10 +
          src[i01 + 1] * w01 +
          src[i11 + 1] * w11
      );
      out[di + 2] = Math.round(
        src[i00 + 2] * w00 +
          src[i10 + 2] * w10 +
          src[i01 + 2] * w01 +
          src[i11 + 2] * w11
      );
      out[di + 3] = 255;
    }
  }

  return { width: targetW, height: targetH, data: out };
}

let cachedDecoderPromise: Promise<HeicDecoderModule> | null = null;

/**
 * Lazy-loads the pure-local bundled `libheif-js` WASM decoder chunk (ZERO external CDN).
 * Emitted as a separate async Vite chunk so initial studio JS bundle stays compact.
 */
export async function loadLocalHeicDecoder(): Promise<HeicDecoderModule> {
  if (!cachedDecoderPromise) {
    cachedDecoderPromise = import('libheif-js/libheif-wasm/libheif-bundle.mjs')
      .then((mod) => {
        const factory = mod.default;
        if (typeof factory !== 'function') {
          throw new HeicDecodeError(
            'DECODER_UNAVAILABLE',
            'Bundled local HEIC decoder module did not export a factory.'
          );
        }
        return Promise.resolve(factory());
      })
      .catch((err) => {
        cachedDecoderPromise = null;
        if (err instanceof HeicDecodeError) throw err;
        throw new HeicDecodeError(
          'DECODER_UNAVAILABLE',
          err instanceof Error
            ? err.message
            : 'Failed to initialize local HEIC WASM decoder.'
        );
      });
  }
  return cachedDecoderPromise;
}

/**
 * Decodes an iPhone `.HEIC` / `.HEIF` buffer 100% locally in RAM via lazy-loaded WASM `libheif-js`.
 * Never uploads bytes or fetches external CDNs. Throws structured `HeicDecodeError` for unsupported variants.
 */
export async function decodeHeicBuffer(
  buffer: Uint8Array | ArrayBuffer,
  options?: {
    maxDimension?: number;
    loadDecoder?: () => Promise<HeicDecoderModule>;
  }
): Promise<DecodedHeicResult> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 12) {
    throw new HeicDecodeError('EMPTY_BUFFER', 'HEIC file is empty or truncated.');
  }

  const loader = options?.loadDecoder ?? loadLocalHeicDecoder;
  const libheif = await loader();
  if (!libheif || typeof libheif.HeifDecoder !== 'function') {
    throw new HeicDecodeError(
      'DECODER_UNAVAILABLE',
      'Local HEIC decoder is unavailable.'
    );
  }

  let images: HeifDecodedImageHandle[];
  try {
    const decoder = new libheif.HeifDecoder();
    images = decoder.decode(bytes);
  } catch (err) {
    throw new HeicDecodeError(
      'UNSUPPORTED_VARIANT',
      err instanceof Error
        ? err.message
        : 'Unsupported HEIC/HEIF bitstream variant (e.g. 10-bit HDR or damaged container).'
    );
  }

  if (!Array.isArray(images) || images.length === 0) {
    throw new HeicDecodeError(
      'NO_IMAGES',
      'No decodable primary image found in this HEIC/HEIF container.'
    );
  }

  const primary = images[0];
  try {
    const naturalWidth = primary.get_width();
    const naturalHeight = primary.get_height();
    if (
      !Number.isFinite(naturalWidth) ||
      !Number.isFinite(naturalHeight) ||
      naturalWidth <= 0 ||
      naturalHeight <= 0
    ) {
      throw new HeicDecodeError(
        'UNSUPPORTED_VARIANT',
        'HEIC frame reported invalid dimensions.'
      );
    }

    const rgba = new Uint8ClampedArray(naturalWidth * naturalHeight * 4);
    const displayResult = await new Promise<{
      data: Uint8ClampedArray;
      width: number;
      height: number;
    }>((resolve, reject) => {
      try {
        primary.display(
          { data: rgba, width: naturalWidth, height: naturalHeight },
          (out) => {
            if (!out) {
              reject(
                new HeicDecodeError(
                  'DISPLAY_FAILED',
                  'This HEIC variant (such as 10-bit ProRAW/HDR HEIF) could not be rasterized by the local decoder.'
                )
              );
              return;
            }
            resolve(out);
          }
        );
      } catch (err) {
        reject(
          new HeicDecodeError(
            'UNSUPPORTED_VARIANT',
            err instanceof Error ? err.message : 'HEIC rasterization failed.'
          )
        );
      }
    });

    const fullImage: RGBAImage = {
      width: displayResult.width,
      height: displayResult.height,
      data: displayResult.data
    };
    const maxDimension = options?.maxDimension ?? 2200;
    const scaled = downscaleHeicImage(fullImage, maxDimension);

    return {
      image: scaled,
      naturalWidth: displayResult.width,
      naturalHeight: displayResult.height
    };
  } finally {
    for (const img of images) {
      try {
        img.free?.();
      } catch {
        // Ignore double free cleanly
      }
    }
  }
}

/** Convenience wrapper to decode a browser File or Blob HEIC locally into RGBAImage. */
export async function decodeHeicFile(
  file: Blob,
  options?: {
    maxDimension?: number;
    loadDecoder?: () => Promise<HeicDecoderModule>;
  }
): Promise<DecodedHeicResult> {
  const ab = await file.arrayBuffer();
  return decodeHeicBuffer(new Uint8Array(ab), options);
}

export function getHeicFallbackTip(locale: 'en' | 'zh', fileNames: string[]): string {
  const previewNames = fileNames.slice(0, 2).join(', ');
  const extra =
    fileNames.length > 2
      ? locale === 'zh'
        ? ` 等 ${fileNames.length} 张`
        : ` +${fileNames.length - 2} more`
      : '';
  if (locale === 'zh') {
    return `HEIC 文件（${previewNames}${extra}）使用了暂不支持的 10-bit/HDR 变体或已损坏。建议在 macOS「预览」导出为 JPG，或在 iPhone「设置 → 相机 → 格式」选「兼容性最佳」。`;
  }
  return `Unsupported HEIC variant (${previewNames}${extra}). Tip: export as JPEG in macOS Preview, or set iPhone Settings → Camera → Formats → Most Compatible.`;
}
