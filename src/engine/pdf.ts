import { zlibSync } from 'fflate';
import { RGBAImage } from './types.js';
import { PAPER_SIZES_MM, PaperSizePreset } from './composer.js';

/** Exact ISO 216 A4 physical dimensions in PDF points (1 pt = 1/72 inch). */
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;

const MM_TO_PT = 72 / 25.4;

export const PAPER_SIZES_PT: Record<PaperSizePreset, { widthPt: number; heightPt: number }> = {
  A4: { widthPt: A4_WIDTH_PT, heightPt: A4_HEIGHT_PT },
  B5: {
    widthPt: Number((PAPER_SIZES_MM.B5.widthMm * MM_TO_PT).toFixed(2)),
    heightPt: Number((PAPER_SIZES_MM.B5.heightMm * MM_TO_PT).toFixed(2))
  },
  '16K': {
    widthPt: Number((PAPER_SIZES_MM['16K'].widthMm * MM_TO_PT).toFixed(2)),
    heightPt: Number((PAPER_SIZES_MM['16K'].heightMm * MM_TO_PT).toFixed(2))
  }
};

export type PdfPageInput =
  | { kind: 'flate'; width: number; height: number; rgbBytes: Uint8Array }
  | {
      kind: 'jpeg';
      width: number;
      height: number;
      jpegBytes: Uint8Array;
    }
  | {
      kind: 'rgba';
      image: RGBAImage;
    };

export interface PdfExportOptions {
  /** Auto-rotate page MediaBox to landscape if image width > height (default true) */
  autoOrientation?: boolean;
  /** Document title metadata */
  title?: string;
  /** Target physical page size preset: A4 (default), B5, or 16K */
  paperSize?: PaperSizePreset;
}

const encoder = new TextEncoder();

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function escapePdfString(s: string): string {
  return s
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/** Convert RGBA buffer to packed RGB24 bytes composited on solid white paper. */
function rgbaToRgbBytes(img: RGBAImage): Uint8Array {
  const count = img.width * img.height;
  const rgb = new Uint8Array(count * 3);
  const src = img.data;
  for (let i = 0, j = 0; i < count * 4; i += 4, j += 3) {
    const a = src[i + 3] / 255;
    rgb[j] = Math.round(src[i] * a + 255 * (1 - a));
    rgb[j + 1] = Math.round(src[i + 1] * a + 255 * (1 - a));
    rgb[j + 2] = Math.round(src[i + 2] * a + 255 * (1 - a));
  }
  return rgb;
}

/** Pack one page at a time, without a second lossy JPEG conversion. */
export function losslessPdfPage(image: RGBAImage): PdfPageInput {
  const rgbBytes = zlibSync(rgbaToRgbBytes(image), { level: 3 });
  return { kind: 'flate', width: image.width, height: image.height, rgbBytes };
}

/**
 * Pure-JS standards-compliant multi-page %PDF-1.4 generator.
 * Embeds high-DPI JPEG (/DCTDecode) or lossless RGB (/DeviceRGB) pages
 * sized cleanly onto exact A4 dimensions (595.28 × 841.89 pt) with zero watermark.
 */
export function buildMultiPagePdf(
  pages: PdfPageInput[],
  options: PdfExportOptions = {}
): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot export PDF with zero pages');
  }

  const autoOrientation = options.autoOrientation ?? true;
  const title = escapePdfString(options.title ?? 'CleanScan Document');
  const paperDim = PAPER_SIZES_PT[options.paperSize ?? 'A4'] ?? PAPER_SIZES_PT.A4;

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0 is the free head entry
  let byteOffset = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteOffset += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteOffset += b.length;
  };

  // Binary PDF 1.4 header with high-byte comment per PDF spec
  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object numbering plan:
  // 1: Catalog
  // 2: Pages
  // 3: Info
  // For each page idx k (0..N-1):
  //   pageObjId    = 4 + k * 3
  //   contentObjId = 5 + k * 3
  //   imageObjId   = 6 + k * 3
  const pageObjIds: number[] = [];
  for (let k = 0; k < pages.length; k++) {
    pageObjIds.push(4 + k * 3);
  }

  // Object 1: Catalog
  offsets.push(byteOffset);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages tree
  offsets.push(byteOffset);
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );

  // Object 3: Info dictionary (clean, zero watermark)
  offsets.push(byteOffset);
  pushStr(
    `3 0 obj\n<< /Title (${title}) /Producer (CleanScan Local Engine) /Creator (CleanScan) >>\nendobj\n`
  );

  // Per-page objects
  for (let k = 0; k < pages.length; k++) {
    const page = pages[k];
    const pageObjId = 4 + k * 3;
    const contentObjId = 5 + k * 3;
    const imageObjId = 6 + k * 3;

    const imgW = page.kind === 'rgba' ? page.image.width : page.width;
    const imgH = page.kind === 'rgba' ? page.image.height : page.height;

    const isLandscape = autoOrientation && imgW > imgH;
    const boxW = isLandscape ? paperDim.heightPt : paperDim.widthPt;
    const boxH = isLandscape ? paperDim.widthPt : paperDim.heightPt;

    // Fit image proportionally inside exact A4 page box, centered
    const scale = Math.min(boxW / imgW, boxH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = (boxW - drawW) * 0.5;
    const drawY = (boxH - drawH) * 0.5;

    // Page dictionary
    offsets.push(byteOffset);
    pushStr(
      `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R ` +
        `/MediaBox [0 0 ${boxW.toFixed(2)} ${boxH.toFixed(2)}] ` +
        `/Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // Content stream drawing the page image
    const contentStream =
      `q\n` +
      `${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n` +
      `/Im0 Do\n` +
      `Q\n`;
    const contentBytes = encoder.encode(contentStream);

    offsets.push(byteOffset);
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`
    );
    pushBytes(contentBytes);
    pushStr('endstream\nendobj\n');

    // Image XObject
    offsets.push(byteOffset);
    if (page.kind === 'jpeg') {
      pushStr(
        `${imageObjId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
          `/Length ${page.jpegBytes.length} >>\nstream\n`
      );
      pushBytes(page.jpegBytes);
      pushStr('\nendstream\nendobj\n');
    } else {
      const rgbBytes = page.kind === 'flate' ? page.rgbBytes : rgbaToRgbBytes(page.image);
      pushStr(
        `${imageObjId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
          (page.kind === 'flate' ? '/Filter /FlateDecode ' : '') +
          `/Length ${rgbBytes.length} >>\nstream\n`
      );
      pushBytes(rgbBytes);
      pushStr('\nendstream\nendobj\n');
    }
  }

  // Cross-reference table
  const xrefStart = byteOffset;
  const totalObjects = offsets.length;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < totalObjects; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }

  // Trailer
  pushStr(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R /Info 3 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF\n`
  );

  return concatBytes(chunks);
}
