import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  crc32,
  createSolidImage,
  createZipArchive,
  deduplicateZipEntryName,
  deflateRawSync,
  formatBatchPageFilename,
  renderComparisonCard,
  sanitizeZipEntryName
} from '../src/engine/index.js';

interface ParsedZipEntry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  data: Uint8Array;
}

/** Minimal strict PKZIP 2.0 reader verifying Local Header, Central Directory, EOCD, CRC-32 & DEFLATE. */
function parseAndVerifyZip(zipBytes: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  // Verify EOCD signature at end (assuming 0-length comment)
  const eocdOffset = zipBytes.length - 22;
  expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  expect(cdOffset + cdSize).toBe(eocdOffset);

  const entries: ParsedZipEntry[] = [];
  let ptr = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    expect(view.getUint32(ptr, true)).toBe(0x02014b50);
    const flags = view.getUint16(ptr + 8, true);
    const method = view.getUint16(ptr + 10, true);
    const crc = view.getUint32(ptr + 16, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);

    const name = decoder.decode(zipBytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    // Cross-check Local File Header
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    expect(localFlags).toBe(flags);
    expect(localMethod).toBe(method);

    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawPayload = zipBytes.subarray(dataStart, dataStart + compressedSize);
    const unpacked =
      method === 0
        ? new Uint8Array(rawPayload)
        : new Uint8Array(zlib.inflateRawSync(rawPayload));

    expect(unpacked.length).toBe(uncompressedSize);
    expect(crc32(unpacked)).toBe(crc);

    entries.push({
      name,
      flags,
      method,
      crc,
      compressedSize,
      uncompressedSize,
      data: unpacked
    });
  }

  return entries;
}

describe('Zero-Dependency Local ZIP Packager & Comparison Card Renderer', () => {
  it('computes standard IEEE 802.3 CRC-32 ("123456789" === 0xCBF43926)', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32(bytes)).toBe(0xcbf43926);
  });

  it('compresses & round-trips repetitive and arbitrary payloads via pure-TS RFC 1951 DEFLATE', () => {
    const repeated = new TextEncoder().encode(
      'CleanScan 净扫台 100% Local-First Offline Exam Scanner — Zero Cloud Upload!\n'.repeat(80)
    );
    const deflated = deflateRawSync(repeated);
    expect(deflated.length).toBeLessThan(repeated.length * 0.25);

    const inflated = zlib.inflateRawSync(deflated);
    expect(new Uint8Array(inflated)).toEqual(repeated);

    // Random-ish non-compressible bytes
    const pseudoRandom = new Uint8Array(512);
    for (let i = 0; i < pseudoRandom.length; i++) {
      pseudoRandom[i] = (i * 73 + 19) & 0xff;
    }
    const deflatedRand = deflateRawSync(pseudoRandom);
    expect(new Uint8Array(zlib.inflateRawSync(deflatedRand))).toEqual(pseudoRandom);
  });

  it('packs valid STORE + DEFLATE entries with UTF-8 Chinese filenames, CRC-32 and deduplication', () => {
    const pngFake = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]);
    const textPayload = new TextEncoder().encode('错题重练卷清单 CleanScan v0.4.0 '.repeat(40));

    const archive = createZipArchive([
      { name: '01_高三数学周测卷.png', data: pngFake },
      { name: '01_高三数学周测卷.png', data: pngFake },
      { name: 'readme.txt', data: textPayload, compression: 'deflate' },
      { name: '../unsafe\\path/02_合同.jpg', data: pngFake, compression: 'store' }
    ]);

    const parsed = parseAndVerifyZip(archive);
    expect(parsed.length).toBe(4);
    expect(parsed[0].name).toBe('01_高三数学周测卷.png');
    expect(parsed[0].flags & 0x0800).toBe(0x0800);
    expect(parsed[0].method).toBe(0); // auto STORE for .png

    expect(parsed[1].name).toBe('01_高三数学周测卷_2.png'); // deduplicated
    expect(parsed[2].name).toBe('readme.txt');
    expect(parsed[2].method).toBe(8); // explicit DEFLATE
    expect(parsed[2].compressedSize).toBeLessThan(textPayload.length);
    expect(parsed[2].data).toEqual(textPayload);

    expect(parsed[3].name).toBe('unsafe/path/02_合同.jpg');
    expect(parsed[3].method).toBe(0);
  });

  it('sanitizes and formats batch page filenames cleanly', () => {
    expect(sanitizeZipEntryName('/../../a/b:c*d?.png')).toBe('a/b_c_d_.png');
    expect(formatBatchPageFilename(1, '', 'png')).toBe('01_page.png');
    expect(formatBatchPageFilename(2, '高三数学:周测/卷', 'jpg')).toBe('02_高三数学_周测_卷.jpg');

    const used = new Set<string>();
    expect(deduplicateZipEntryName('01_page.png', used)).toBe('01_page.png');
    expect(deduplicateZipEntryName('01_page.png', used)).toBe('01_page_2.png');
  });

  it('renders a side-by-side Before/After comparison card with both panels and badges', () => {
    const orig = createSolidImage(400, 560, 225, 220, 200, 255);
    const clean = createSolidImage(400, 560, 255, 255, 255, 255);
    const card = renderComparisonCard(orig, clean, {
      title: 'PAGE 01 EXAM',
      maxPanelHeight: 600
    });

    expect(card.width).toBeGreaterThan(800);
    expect(card.height).toBeGreaterThan(560);

    // Verify vermilion CLEANED badge exists on the right half
    let vermilionPx = 0;
    for (let y = 0; y < card.height; y++) {
      for (let x = Math.floor(card.width / 2); x < card.width; x++) {
        const idx = (y * card.width + x) * 4;
        if (card.data[idx] === 220 && card.data[idx + 1] === 38 && card.data[idx + 2] === 38) {
          vermilionPx++;
        }
      }
    }
    expect(vermilionPx).toBeGreaterThan(100);
  });
});
