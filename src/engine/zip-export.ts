import { RGBAImage, createSolidImage } from './types.js';
import { drawBitmapText, resizeImage } from './composer.js';

export type ZipCompressionMode = 'auto' | 'store' | 'deflate';

export interface ZipInputEntry {
  /** UTF-8 path inside the archive (forward slashes, e.g. "01_page.png") */
  name: string;
  /** Raw uncompressed bytes */
  data: Uint8Array;
  /** Compression mode override for this entry (default: archive-level setting) */
  compression?: ZipCompressionMode;
  /** Optional modification timestamp (default: current time) */
  modDate?: Date;
}

export interface CreateZipOptions {
  /** Compression strategy: 'auto' uses STORE for already-compressed media & DEFLATE for text/raw */
  compression?: ZipCompressionMode;
  /** Default modification timestamp for deterministic archives */
  modDate?: Date;
}

export interface ComparisonCardOptions {
  /** Optional ASCII header subtitle (e.g. page name or stats) */
  title?: string;
  /** Target max height of each half-sheet in pixels (default 1280) */
  maxPanelHeight?: number;
}

const utf8Encoder = new TextEncoder();

// ============================================================================
// 1. IEEE 802.3 CRC-32 (zero-dependency)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ============================================================================
// 2. Pure-TS RFC 1951 Raw DEFLATE Compressor (LZ77 + Fixed Huffman Codes)
// ============================================================================

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10,
  11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115,
  131, 163, 195, 227, 258
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0,
  1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4,
  5, 5, 5, 5, 0
];

const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13,
  17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073,
  4097, 6145, 8193, 12289, 16385, 24577
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2,
  3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10,
  11, 11, 12, 12, 13, 13
];

function reverseBits(value: number, bitLen: number): number {
  let out = 0;
  for (let i = 0; i < bitLen; i++) {
    out = (out << 1) | ((value >>> i) & 1);
  }
  return out;
}

class BitWriter {
  private buf: Uint8Array;
  private bytePos = 0;
  private bitBuf = 0;
  private bitCount = 0;

  constructor(initialCapacity = 256) {
    this.buf = new Uint8Array(Math.max(64, initialCapacity));
  }

  private ensure(extra: number): void {
    if (this.bytePos + extra <= this.buf.length) return;
    let nextLen = this.buf.length * 2;
    while (nextLen < this.bytePos + extra) nextLen *= 2;
    const next = new Uint8Array(nextLen);
    next.set(this.buf.subarray(0, this.bytePos));
    this.buf = next;
  }

  writeBits(value: number, count: number): void {
    this.bitBuf |= (value & ((1 << count) - 1)) << this.bitCount;
    this.bitCount += count;
    while (this.bitCount >= 8) {
      this.ensure(1);
      this.buf[this.bytePos++] = this.bitBuf & 0xff;
      this.bitBuf >>>= 8;
      this.bitCount -= 8;
    }
  }

  writeHuffman(codeMsb: number, bitLen: number): void {
    this.writeBits(reverseBits(codeMsb, bitLen), bitLen);
  }

  finish(): Uint8Array {
    if (this.bitCount > 0) {
      this.ensure(1);
      this.buf[this.bytePos++] = this.bitBuf & 0xff;
      this.bitBuf = 0;
      this.bitCount = 0;
    }
    return this.buf.slice(0, this.bytePos);
  }
}

function writeFixedLiteralOrLength(writer: BitWriter, sym: number): void {
  if (sym <= 143) {
    writer.writeHuffman(0x30 + sym, 8);
  } else if (sym <= 255) {
    writer.writeHuffman(0x190 + (sym - 144), 9);
  } else if (sym <= 279) {
    writer.writeHuffman(sym - 256, 7);
  } else {
    writer.writeHuffman(0xc0 + (sym - 280), 8);
  }
}

function findLengthCode(length: number): number {
  if (length === 258) return 28;
  for (let i = 0; i < LEN_BASE.length - 1; i++) {
    if (length < LEN_BASE[i + 1]) return i;
  }
  return 27;
}

function findDistanceCode(dist: number): number {
  for (let i = 0; i < DIST_BASE.length - 1; i++) {
    if (dist < DIST_BASE[i + 1]) return i;
  }
  return DIST_BASE.length - 1;
}

/**
 * Pure TypeScript zero-dependency RFC 1951 raw DEFLATE stream compressor
 * using a 3-byte hash LZ77 matcher and fixed Huffman coding.
 */
export function deflateRawSync(input: Uint8Array): Uint8Array {
  const writer = new BitWriter(Math.max(64, Math.ceil(input.length * 0.75)));
  // BFINAL = 1 (final block), BTYPE = 01 (fixed Huffman)
  writer.writeBits(1, 1);
  writer.writeBits(1, 2);

  const n = input.length;
  const HASH_BITS = 15;
  const HASH_SIZE = 1 << HASH_BITS;
  const HASH_MASK = HASH_SIZE - 1;
  const head = new Int32Array(HASH_SIZE).fill(-1);
  const prev = new Int32Array(n).fill(-1);

  const hash3 = (pos: number): number =>
    (((input[pos] << 10) ^ (input[pos + 1] << 5) ^ input[pos + 2]) * 2654435761 >>> (32 - HASH_BITS)) &
    HASH_MASK;

  let pos = 0;
  while (pos < n) {
    let bestLen = 0;
    let bestDist = 0;

    if (pos + 2 < n) {
      const h = hash3(pos);
      let candidate = head[h];
      prev[pos] = candidate;
      head[h] = pos;

      let steps = 0;
      const maxLen = Math.min(258, n - pos);
      while (candidate >= 0 && steps < 48) {
        const dist = pos - candidate;
        if (dist > 32768) break;
        if (
          input[candidate] === input[pos] &&
          input[candidate + 1] === input[pos + 1] &&
          input[candidate + 2] === input[pos + 2]
        ) {
          let len = 3;
          while (len < maxLen && input[candidate + len] === input[pos + len]) {
            len++;
          }
          if (len > bestLen) {
            bestLen = len;
            bestDist = dist;
            if (len >= 128) break;
          }
        }
        candidate = prev[candidate];
        steps++;
      }
    }

    if (bestLen >= 3) {
      const lenIdx = findLengthCode(bestLen);
      writeFixedLiteralOrLength(writer, 257 + lenIdx);
      if (LEN_EXTRA[lenIdx] > 0) {
        writer.writeBits(bestLen - LEN_BASE[lenIdx], LEN_EXTRA[lenIdx]);
      }
      const distIdx = findDistanceCode(bestDist);
      writer.writeHuffman(distIdx, 5);
      if (DIST_EXTRA[distIdx] > 0) {
        writer.writeBits(bestDist - DIST_BASE[distIdx], DIST_EXTRA[distIdx]);
      }

      // Update hash chain for skipped positions
      for (let k = 1; k < bestLen; k++) {
        const p = pos + k;
        if (p + 2 < n) {
          const h = hash3(p);
          prev[p] = head[h];
          head[h] = p;
        }
      }
      pos += bestLen;
    } else {
      writeFixedLiteralOrLength(writer, input[pos]);
      pos++;
    }
  }

  // End-of-block symbol (256)
  writeFixedLiteralOrLength(writer, 256);
  return writer.finish();
}

// ============================================================================
// 3. Standards-Compliant ZIP Archive Packager (UTF-8 + CRC-32 + STORE/DEFLATE)
// ============================================================================

const ALREADY_COMPRESSED_RE = /\.(?:png|jpe?g|webp|gif|pdf|zip|gz|heic|heif)$/i;

/** Sanitize a ZIP entry path to prevent traversal, illegal Windows chars, or empty segments. */
export function sanitizeZipEntryName(rawPath: string): string {
  const segments = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) =>
      seg
        .replace(/[\x00-\x1f<>:"|?*]/g, '_')
        .replace(/^\.+$/, '')
        .trim()
    )
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');

  return segments.length > 0 ? segments.join('/') : 'file.bin';
}

/** Deduplicate a ZIP entry path against an existing case-insensitive set. */
export function deduplicateZipEntryName(
  rawPath: string,
  usedLower: Set<string>
): string {
  const clean = sanitizeZipEntryName(rawPath);
  if (!usedLower.has(clean.toLowerCase())) {
    usedLower.add(clean.toLowerCase());
    return clean;
  }

  const slashIdx = clean.lastIndexOf('/');
  const dir = slashIdx >= 0 ? clean.slice(0, slashIdx + 1) : '';
  const base = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const ext = dotIdx > 0 ? base.slice(dotIdx) : '';

  let counter = 2;
  while (true) {
    const candidate = `${dir}${stem}_${counter}${ext}`;
    if (!usedLower.has(candidate.toLowerCase())) {
      usedLower.add(candidate.toLowerCase());
      return candidate;
    }
    counter++;
  }
}

/** Format a clean print-shop-friendly batch page filename (e.g. "01_page.png" or "01_高三数学周测卷.png"). */
export function formatBatchPageFilename(
  indexOneBased: number,
  pageName: string | undefined,
  ext: 'png' | 'jpg'
): string {
  const prefix = String(Math.max(1, indexOneBased)).padStart(2, '0');
  const cleaned = (pageName ?? '')
    .replace(/[\x00-\x1f/\\<>:"|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const stem = cleaned || 'page';
  return `${prefix}_${stem}.${ext}`;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function writeU16(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
}

function writeU32(view: DataView, offset: number, val: number): void {
  view.setUint32(offset, val >>> 0, true);
}

/**
 * Create a standards-compliant ZIP archive (PKZIP 2.0) with:
 * - UTF-8 filename flag (general purpose bit 11 = 0x0800)
 * - Exact IEEE 802.3 CRC-32 checksums
 * - STORE (method 0) and pure-TS RFC 1951 DEFLATE (method 8)
 * - Automatic path sanitization & deduplication
 */
export function createZipArchive(
  entries: readonly ZipInputEntry[],
  options: CreateZipOptions = {}
): Uint8Array {
  const defaultMode: ZipCompressionMode = options.compression ?? 'auto';
  const defaultDate = options.modDate ?? new Date();
  const usedNames = new Set<string>();

  interface BuiltEntry {
    nameBytes: Uint8Array;
    method: 0 | 8;
    crc: number;
    compressed: Uint8Array;
    uncompressedSize: number;
    dosTime: number;
    dosDate: number;
    localHeaderOffset: number;
  }

  const built: BuiltEntry[] = [];
  let localSectionSize = 0;
  let centralDirSize = 0;

  for (const entry of entries) {
    const safeName = deduplicateZipEntryName(entry.name, usedNames);
    const nameBytes = utf8Encoder.encode(safeName);
    const raw = entry.data;
    const crc = crc32(raw);
    const mode = entry.compression ?? defaultMode;

    let method: 0 | 8 = 0;
    let payload: Uint8Array = raw;

    if (mode === 'deflate') {
      method = 8;
      payload = deflateRawSync(raw);
    } else if (mode === 'auto' && raw.length > 32 && !ALREADY_COMPRESSED_RE.test(safeName)) {
      const deflated = deflateRawSync(raw);
      if (deflated.length < raw.length) {
        method = 8;
        payload = deflated;
      }
    }

    const { dosTime, dosDate } = toDosTimeDate(entry.modDate ?? defaultDate);
    const localHeaderOffset = localSectionSize;
    localSectionSize += 30 + nameBytes.length + payload.length;
    centralDirSize += 46 + nameBytes.length;

    built.push({
      nameBytes,
      method,
      crc,
      compressed: payload,
      uncompressedSize: raw.length,
      dosTime,
      dosDate,
      localHeaderOffset
    });
  }

  const totalSize = localSectionSize + centralDirSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  const UTF8_FLAG = 0x0800;

  // 1. Write Local File Headers + File Data
  let offset = 0;
  for (const item of built) {
    writeU32(view, offset, 0x04034b50); // Local file header signature
    writeU16(view, offset + 4, 20); // Version needed: 2.0
    writeU16(view, offset + 6, UTF8_FLAG); // General purpose bit flag (UTF-8)
    writeU16(view, offset + 8, item.method); // Compression method
    writeU16(view, offset + 10, item.dosTime);
    writeU16(view, offset + 12, item.dosDate);
    writeU32(view, offset + 14, item.crc);
    writeU32(view, offset + 18, item.compressed.length);
    writeU32(view, offset + 22, item.uncompressedSize);
    writeU16(view, offset + 26, item.nameBytes.length);
    writeU16(view, offset + 28, 0); // Extra field length
    offset += 30;
    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
    out.set(item.compressed, offset);
    offset += item.compressed.length;
  }

  // 2. Write Central Directory Headers
  const centralDirOffset = offset;
  for (const item of built) {
    writeU32(view, offset, 0x02014b50); // Central directory signature
    writeU16(view, offset + 4, 0x0314); // Version made by: Unix (3) + PKZIP 2.0 (20)
    writeU16(view, offset + 6, 20); // Version needed: 2.0
    writeU16(view, offset + 8, UTF8_FLAG); // UTF-8 filename flag
    writeU16(view, offset + 10, item.method);
    writeU16(view, offset + 12, item.dosTime);
    writeU16(view, offset + 14, item.dosDate);
    writeU32(view, offset + 16, item.crc);
    writeU32(view, offset + 20, item.compressed.length);
    writeU32(view, offset + 24, item.uncompressedSize);
    writeU16(view, offset + 28, item.nameBytes.length);
    writeU16(view, offset + 30, 0); // Extra field length
    writeU16(view, offset + 32, 0); // File comment length
    writeU16(view, offset + 34, 0); // Disk number start
    writeU16(view, offset + 36, 0); // Internal file attributes
    writeU32(view, offset + 38, 0o100644 << 16); // External file attributes (-rw-r--r--)
    writeU32(view, offset + 42, item.localHeaderOffset);
    offset += 46;
    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // 3. Write End of Central Directory (EOCD)
  writeU32(view, offset, 0x06054b50); // EOCD signature
  writeU16(view, offset + 4, 0); // Number of this disk
  writeU16(view, offset + 6, 0); // Disk where CD starts
  writeU16(view, offset + 8, built.length);
  writeU16(view, offset + 10, built.length);
  writeU32(view, offset + 12, centralDirSize);
  writeU32(view, offset + 16, centralDirOffset);
  writeU16(view, offset + 20, 0); // ZIP comment length

  return out;
}

// ============================================================================
// 4. Side-by-Side Before / After Archival Comparison Card Renderer
// ============================================================================

function fillRect(
  dst: RGBAImage,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number
): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(dst.width, Math.round(x + w));
  const y1 = Math.min(dst.height, Math.round(y + h));
  for (let py = y0; py < y1; py++) {
    const row = py * dst.width * 4;
    for (let px = x0; px < x1; px++) {
      const idx = row + px * 4;
      dst.data[idx] = r;
      dst.data[idx + 1] = g;
      dst.data[idx + 2] = b;
      dst.data[idx + 3] = 255;
    }
  }
}

function blit(dst: RGBAImage, src: RGBAImage, dx: number, dy: number): void {
  const x0 = Math.round(dx);
  const y0 = Math.round(dy);
  for (let y = 0; y < src.height; y++) {
    const ty = y0 + y;
    if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < src.width; x++) {
      const tx = x0 + x;
      if (tx < 0 || tx >= dst.width) continue;
      const si = (y * src.width + x) * 4;
      const di = (ty * dst.width + tx) * 4;
      dst.data[di] = src.data[si];
      dst.data[di + 1] = src.data[si + 1];
      dst.data[di + 2] = src.data[si + 2];
      dst.data[di + 3] = 255;
    }
  }
}

/**
 * Render a crisp archival side-by-side Before / After comparison card PNG
 * for sharing or print-shop verification (works identically in Browser & Node).
 */
export function renderComparisonCard(
  original: RGBAImage,
  cleaned: RGBAImage,
  options: ComparisonCardOptions = {}
): RGBAImage {
  const maxPanelH = Math.max(200, options.maxPanelHeight ?? 1200);
  const targetH = Math.min(maxPanelH, Math.max(cleaned.height, original.height));

  const scaleOrig = targetH / Math.max(1, original.height);
  const scaleClean = targetH / Math.max(1, cleaned.height);
  const origW = Math.max(40, Math.round(original.width * scaleOrig));
  const cleanW = Math.max(40, Math.round(cleaned.width * scaleClean));

  const leftImg =
    origW === original.width && targetH === original.height
      ? original
      : resizeImage(original, origW, targetH);
  const rightImg =
    cleanW === cleaned.width && targetH === cleaned.height
      ? cleaned
      : resizeImage(cleaned, cleanW, targetH);

  const pad = Math.max(16, Math.round(targetH * 0.028));
  const gutter = Math.max(14, Math.round(targetH * 0.022));
  const headerH = Math.max(38, Math.round(targetH * 0.052));
  const scale = targetH >= 900 ? 2 : 1;

  const totalW = pad * 2 + origW + gutter + cleanW;
  const totalH = pad * 2 + headerH + targetH;

  // Warm Alabaster paper studio backdrop (#F7F6F2)
  const card = createSolidImage(totalW, totalH, 247, 246, 242, 255);

  const headerText =
    (options.title ?? 'CLEANSCAN BEFORE / AFTER')
      .replace(/[^\x20-\x7E]/g, '')
      .trim() || 'CLEANSCAN BEFORE / AFTER';

  drawBitmapText(
    card,
    headerText,
    pad,
    pad + Math.round((headerH - 7 * scale) / 2),
    scale,
    12,
    12,
    14
  );

  // Subtle top hairline
  fillRect(card, pad, pad + headerH - 4, totalW - pad * 2, 1, 218, 214, 205);

  const imgY = pad + headerH + 4;
  const leftX = pad;
  const rightX = pad + origW + gutter;

  // Hairline frames around both panels
  fillRect(card, leftX - 1, imgY - 1, origW + 2, targetH + 2, 204, 200, 190);
  fillRect(card, rightX - 1, imgY - 1, cleanW + 2, targetH + 2, 204, 200, 190);

  blit(card, leftImg, leftX, imgY);
  blit(card, rightImg, rightX, imgY);

  // Crisp pill badges on top-left of each panel
  const badgeH = 7 * scale + 12;
  const origLabel = 'BEFORE';
  const cleanLabel = 'CLEANED';
  const origBadgeW = origLabel.length * 6 * scale + 14;
  const cleanBadgeW = cleanLabel.length * 6 * scale + 14;

  fillRect(card, leftX + 10, imgY + 10, origBadgeW, badgeH, 12, 12, 14);
  drawBitmapText(card, origLabel, leftX + 17, imgY + 16, scale, 255, 255, 255);

  fillRect(card, rightX + 10, imgY + 10, cleanBadgeW, badgeH, 220, 38, 38);
  drawBitmapText(card, cleanLabel, rightX + 17, imgY + 16, scale, 255, 255, 255);

  return card;
}
