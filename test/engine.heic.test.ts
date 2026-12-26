import { describe, expect, it, vi } from 'vitest';
import {
  HeicDecodeError,
  HeicDecoderModule,
  HeifDecodedImageHandle,
  decodeHeicBuffer,
  downscaleHeicImage,
  getHeicFallbackTip,
  hasHeicMagicBytes,
  isHeicFile,
  isHeicFileName,
  isHeicMimeType,
  loadLocalHeicDecoder
} from '../src/engine/heic.js';
import {
  detectInAppWebView,
  extractLaunchQueueFiles
} from '../src/web/webviewGuard.js';

function makeIsoBmffHeader(majorBrand: string, compatibleBrands: string[] = []): Uint8Array {
  const boxSize = 16 + compatibleBrands.length * 4;
  const bytes = new Uint8Array(boxSize);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, boxSize, false);
  const writeFourCC = (offset: number, s: string) => {
    for (let i = 0; i < 4; i++) bytes[offset + i] = s.charCodeAt(i);
  };
  writeFourCC(4, 'ftyp');
  writeFourCC(8, majorBrand);
  view.setUint32(12, 0, false);
  compatibleBrands.forEach((b, idx) => writeFourCC(16 + idx * 4, b));
  return bytes;
}

describe('CleanScan Pure-Local HEIC/HEIF Decoder & Detection', () => {
  it('identifies HEIC/HEIF files by extension, MIME type, and ISO BMFF ftyp magic bytes', () => {
    expect(isHeicFileName('IMG_4821.HEIC')).toBe(true);
    expect(isHeicFileName('exam-sheet.heif')).toBe(true);
    expect(isHeicFileName('scan.jpg')).toBe(false);

    expect(isHeicMimeType('image/heic')).toBe(true);
    expect(isHeicMimeType('IMAGE/HEIF')).toBe(true);
    expect(isHeicMimeType('image/jpeg')).toBe(false);

    const heicHeader = makeIsoBmffHeader('heic', ['mif1', 'heic']);
    const mif1Header = makeIsoBmffHeader('mif1', ['msf1', 'hevc']);
    const mp4Header = makeIsoBmffHeader('isom', ['iso2', 'mp41']);
    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

    expect(hasHeicMagicBytes(heicHeader)).toBe(true);
    expect(hasHeicMagicBytes(mif1Header)).toBe(true);
    expect(hasHeicMagicBytes(mp4Header)).toBe(false);
    expect(hasHeicMagicBytes(jpegHeader)).toBe(false);

    // AirDrop / Finder file with missing MIME and generic name still detected via magic bytes
    expect(isHeicFile({ name: 'airdrop-blob', type: '' }, heicHeader)).toBe(true);
    expect(isHeicFile({ name: 'photo.jpg', type: 'image/jpeg' }, jpegHeader)).toBe(false);
  });

  it('decodes HEIC buffer locally, downscales large scans cleanly, and frees WASM handles', async () => {
    const freeSpy = vi.fn();
    const handle: HeifDecodedImageHandle = {
      get_width: () => 4000,
      get_height: () => 3000,
      display(imageData, cb) {
        for (let i = 0; i < imageData.data.length; i += 4) {
          imageData.data[i] = 240;
          imageData.data[i + 1] = 238;
          imageData.data[i + 2] = 230;
          imageData.data[i + 3] = 255;
        }
        cb(imageData);
      },
      free: freeSpy
    };
    const mockModule: HeicDecoderModule = {
      HeifDecoder: class {
        decode() {
          return [handle];
        }
      }
    };

    const header = makeIsoBmffHeader('heic', ['mif1']);
    const res = await decodeHeicBuffer(header, {
      maxDimension: 1200,
      loadDecoder: async () => mockModule
    });

    expect(res.naturalWidth).toBe(4000);
    expect(res.naturalHeight).toBe(3000);
    expect(res.image.width).toBe(1200);
    expect(res.image.height).toBe(900);
    expect(res.image.data[0]).toBe(240);
    expect(res.image.data[3]).toBe(255);
    expect(freeSpy).toHaveBeenCalledTimes(1);
  });

  it('raises structured HeicDecodeError on empty, image-less, or unsupported HDR/10-bit variants', async () => {
    await expect(decodeHeicBuffer(new Uint8Array(4))).rejects.toMatchObject({
      name: 'HeicDecodeError',
      code: 'EMPTY_BUFFER'
    });

    const header = makeIsoBmffHeader('heic');

    await expect(
      decodeHeicBuffer(header, {
        loadDecoder: async () => ({
          HeifDecoder: class {
            decode() {
              return [];
            }
          }
        })
      })
    ).rejects.toMatchObject({ name: 'HeicDecodeError', code: 'NO_IMAGES' });

    const freeSpy = vi.fn();
    const failingHandle: HeifDecodedImageHandle = {
      get_width: () => 100,
      get_height: () => 100,
      display(_img, cb) {
        cb(null);
      },
      free: freeSpy
    };
    await expect(
      decodeHeicBuffer(header, {
        loadDecoder: async () => ({
          HeifDecoder: class {
            decode() {
              return [failingHandle];
            }
          }
        })
      })
    ).rejects.toMatchObject({ name: 'HeicDecodeError', code: 'DISPLAY_FAILED' });
    expect(freeSpy).toHaveBeenCalledTimes(1);

    expect(getHeicFallbackTip('zh', ['IMG_01.HEIC'])).toContain('IMG_01.HEIC');
    expect(getHeicFallbackTip('en', ['a.heic', 'b.heic', 'c.heic'])).toContain('+1 more');
  });

  it('keeps small images untouched in downscaleHeicImage and loads local bundled libheif-js WASM module', async () => {
    const tiny = { width: 40, height: 30, data: new Uint8ClampedArray(40 * 30 * 4).fill(200) };
    expect(downscaleHeicImage(tiny, 2200)).toBe(tiny);

    const mod = await loadLocalHeicDecoder();
    expect(typeof mod.HeifDecoder).toBe('function');
    const decoder = new mod.HeifDecoder();
    expect(typeof decoder.decode).toBe('function');
    // Corrupt buffer throws clean HeicDecodeError via real WASM decoder
    await expect(decodeHeicBuffer(makeIsoBmffHeader('heic'))).rejects.toBeInstanceOf(
      HeicDecodeError
    );
  });
});

describe('CleanScan In-App WebView Guard & PWA launchQueue Helpers', () => {
  it('detects WeChat, Xiaohongshu, QQ, Weibo, Lark UAs and ?webview=1 query flag', () => {
    expect(detectInAppWebView('Mozilla/5.0 Chrome/131.0', '')).toEqual({
      isInApp: false,
      forcedByQuery: false,
      appKind: null
    });

    expect(detectInAppWebView('Mozilla/5.0 MicroMessenger/8.0.50', '')).toMatchObject({
      isInApp: true,
      appKind: 'wechat'
    });
    expect(detectInAppWebView('Mozilla/5.0 XiaoHongShu/8.40', '')).toMatchObject({
      isInApp: true,
      appKind: 'xhs'
    });
    expect(detectInAppWebView('Mozilla/5.0 xhs_webview', '')).toMatchObject({
      isInApp: true,
      appKind: 'xhs'
    });
    expect(detectInAppWebView('Mozilla/5.0 QQ/9.0.65', '')).toMatchObject({
      isInApp: true,
      appKind: 'qq'
    });
    expect(detectInAppWebView('Mozilla/5.0 Weibo (iPhone)', '')).toMatchObject({
      isInApp: true,
      appKind: 'weibo'
    });
    expect(detectInAppWebView('Mozilla/5.0 Lark/7.24', '')).toMatchObject({
      isInApp: true,
      appKind: 'lark'
    });
    expect(detectInAppWebView('Mozilla/5.0 Chrome/131.0', '?webview=1')).toEqual({
      isInApp: true,
      forcedByQuery: true,
      appKind: 'generic'
    });
  });

  it('extracts valid File objects from PWA launchQueue params and skips failing handles', async () => {
    const f1 = new File(['abc'], 'exam.heic', { type: 'image/heic' });
    const f2 = new File(['%PDF-1.4'], 'sheet.pdf', { type: 'application/pdf' });
    const files = await extractLaunchQueueFiles({
      files: [
        { getFile: async () => f1 },
        {
          getFile: async () => {
            throw new Error('denied');
          }
        },
        { getFile: async () => f2 }
      ]
    });
    expect(files).toHaveLength(2);
    expect(files.map((f) => f.name)).toEqual(['exam.heic', 'sheet.pdf']);
    expect(await extractLaunchQueueFiles(undefined)).toEqual([]);
  });
});
