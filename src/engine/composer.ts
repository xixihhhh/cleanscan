import { RGBAImage, Rect, createSolidImage } from './types.js';

export type PaperSizePreset = 'A4' | 'B5' | '16K';
export type AnswerSpaceRatio = 0 | 0.3 | 0.5;
export type AnswerSpaceStyle = 'ruled' | 'dot-grid' | 'blank' | 'lined';

export interface PaperDimensionsMm {
  widthMm: number;
  heightMm: number;
  label: string;
}

/** Standard printable sheet dimensions (mm): ISO A4, ISO B5, and Chinese 16K exam sheet. */
export const PAPER_SIZES_MM: Record<PaperSizePreset, PaperDimensionsMm> = {
  A4: { widthMm: 210, heightMm: 297, label: 'A4 (210×297mm)' },
  B5: { widthMm: 176, heightMm: 250, label: 'B5 (176×250mm)' },
  '16K': { widthMm: 185, heightMm: 260, label: '16K (185×260mm)' }
};

export interface CroppedProblem {
  id: string;
  image: RGBAImage;
  label?: string;
}

export interface ComposeA4Options {
  /** Target DPI: 150 for fast preview or 300 for crisp print */
  dpi?: 150 | 300;
  /** Printable paper size preset: A4 (210×297mm), B5 (176×250mm), or 16K (185×260mm) */
  paperSize?: PaperSizePreset;
  /** Number of columns: 1 (full-width stacked) or 2 (compact two-column) */
  columns?: 1 | 2;
  /** Printable margin in mm (default 14mm for A4, 12mm for B5/16K) */
  marginMm?: number;
  /** Vertical gap below each problem in mm when answerSpaceRatio is omitted (default 16mm) */
  answerSpaceMm?: number;
  /** Optional proportional blank/lined workspace below each question: 0 (0%), 0.3 (30%), or 0.5 (50%) */
  answerSpaceRatio?: AnswerSpaceRatio;
  /** 'lined' retains the legacy 7.5 mm ruling. */
  answerSpaceStyle?: AnswerSpaceStyle;
  /** Physical pitch, between 2 and 12 mm. Defaults to 5 mm for dots and 8 mm for rules. */
  answerSpacingMm?: number;
  /** Render printable Exam Sheet Header Bar (NAME / DATE / SCORE fields) on page 1 */
  showHeaderBar?: boolean;
  /** Show subtle archival numbered badge (01, 02, ...) */
  showNumbers?: boolean;
  /** Optional ASCII header title rendered in crisp bitmap glyphs */
  headerTitle?: string;
}

export interface ComposedSheet {
  pageNumber: number;
  totalPages: number;
  paperSize: PaperSizePreset;
  image: RGBAImage;
  placements: Array<{
    problemId: string;
    index: number;
    rect: Rect;
    answerRect?: Rect;
  }>;
}

/** Extract a rectangular region from an RGBAImage with bounds clamping. */
export function cropImage(src: RGBAImage, rect: Rect): RGBAImage {
  const x0 = Math.max(0, Math.min(src.width - 1, Math.round(rect.x)));
  const y0 = Math.max(0, Math.min(src.height - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(src.width - x0, Math.round(rect.width)));
  const h = Math.max(1, Math.min(src.height - y0, Math.round(rect.height)));

  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcStart = ((y0 + y) * src.width + x0) * 4;
    const dstStart = y * w * 4;
    out.set(src.data.subarray(srcStart, srcStart + w * 4), dstStart);
  }
  return { width: w, height: h, data: out };
}

/** Bilinear resize an RGBAImage cleanly. */
export function resizeImage(
  src: RGBAImage,
  dstW: number,
  dstH: number
): RGBAImage {
  const w = Math.max(1, Math.round(dstW));
  const h = Math.max(1, Math.round(dstH));
  const out = new Uint8ClampedArray(w * h * 4);
  const scaleX = src.width / w;
  const scaleY = src.height / h;
  const maxX = src.width - 1;
  const maxY = src.height - 1;

  for (let y = 0; y < h; y++) {
    const sy = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(maxY, Math.floor(sy)));
    const y1 = Math.min(maxY, y0 + 1);
    const fy = Math.max(0, Math.min(1, sy - y0));

    for (let x = 0; x < w; x++) {
      const sx = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(maxX, Math.floor(sx)));
      const x1 = Math.min(maxX, x0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * src.width + x0) * 4;
      const i10 = (y0 * src.width + x1) * 4;
      const i01 = (y1 * src.width + x0) * 4;
      const i11 = (y1 * src.width + x1) * 4;
      const di = (y * w + x) * 4;

      out[di] =
        src.data[i00] * w00 +
        src.data[i10] * w10 +
        src.data[i01] * w01 +
        src.data[i11] * w11;
      out[di + 1] =
        src.data[i00 + 1] * w00 +
        src.data[i10 + 1] * w10 +
        src.data[i01 + 1] * w01 +
        src.data[i11 + 1] * w11;
      out[di + 2] =
        src.data[i00 + 2] * w00 +
        src.data[i10 + 2] * w10 +
        src.data[i01 + 2] * w01 +
        src.data[i11 + 2] * w11;
      out[di + 3] = 255;
    }
  }

  return { width: w, height: h, data: out };
}

/** Minimal crisp 5×7 pixel font for pure-TS badge & header rendering (works identically in Node & Browser). */
const FONT_5X7: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

export function drawBitmapText(
  dst: RGBAImage,
  text: string,
  x: number,
  y: number,
  scale: number,
  r: number,
  g: number,
  b: number
): void {
  const upper = text.toUpperCase();
  let cursorX = Math.round(x);
  const startY = Math.round(y);

  for (let ci = 0; ci < upper.length; ci++) {
    const glyph = FONT_5X7[upper[ci]] ?? FONT_5X7[' '];
    for (let gy = 0; gy < 7; gy++) {
      const rowStr = glyph[gy];
      for (let gx = 0; gx < 5; gx++) {
        if (rowStr[gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          const py = startY + gy * scale + sy;
          if (py < 0 || py >= dst.height) continue;
          for (let sx = 0; sx < scale; sx++) {
            const px = cursorX + gx * scale + sx;
            if (px < 0 || px >= dst.width) continue;
            const idx = (py * dst.width + px) * 4;
            dst.data[idx] = r;
            dst.data[idx + 1] = g;
            dst.data[idx + 2] = b;
            dst.data[idx + 3] = 255;
          }
        }
      }
    }
    cursorX += 6 * scale;
  }
}

function drawFilledRect(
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

function blitImage(
  dst: RGBAImage,
  src: RGBAImage,
  dx: number,
  dy: number
): void {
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
 * Automatically compose cropped mistake-problem blocks onto printable
 * A4 / B5 / 16K pages (150DPI or 300DPI) with clean margins, archival header,
 * optional Exam Sheet Header Bar (Name / Date / Score), crisp numbering, and
 * configurable blank or lined answer workspace (0% / 30% / 50%) below each problem.
 */
export function composeA4Worksheets(
  problems: CroppedProblem[],
  options: ComposeA4Options = {}
): ComposedSheet[] {
  const dpi = options.dpi ?? 150;
  const paperSize: PaperSizePreset = options.paperSize ?? 'A4';
  const paperDim = PAPER_SIZES_MM[paperSize] ?? PAPER_SIZES_MM.A4;
  const columns = options.columns ?? 1;
  const marginMm = options.marginMm ?? (paperSize === 'A4' ? 14 : 12);
  const answerSpaceMm = options.answerSpaceMm ?? 16;
  const answerSpaceRatio = options.answerSpaceRatio;
  const answerSpaceStyle: AnswerSpaceStyle = options.answerSpaceStyle ?? 'ruled';
  const spacing = options.answerSpacingMm ?? (answerSpaceStyle === 'dot-grid' ? 5 : answerSpaceStyle === 'lined' ? 7.5 : 8);
  if (!Number.isFinite(spacing) || spacing < 2 || spacing > 12) {
    throw new RangeError('Answer spacing must be between 2 and 12 mm.');
  }
  const showHeaderBar = options.showHeaderBar ?? false;
  const showNumbers = options.showNumbers ?? true;
  const headerTitle = options.headerTitle ?? 'CLEANSCAN WORKSHEET';

  // Exact physical dimensions in pixels for A4 / B5 / 16K
  const pxPerMm = dpi / 25.4;
  const pageW = Math.round(paperDim.widthMm * pxPerMm);
  const pageH = Math.round(paperDim.heightMm * pxPerMm);
  const margin = Math.round(marginMm * pxPerMm);
  const headerH = Math.round(13 * pxPerMm);
  const headerBarH = showHeaderBar ? Math.round(12 * pxPerMm) : 0;
  const footerH = Math.round(8 * pxPerMm);
  const gutter = Math.round(7 * pxPerMm);
  const defaultAnswerGap = Math.round(answerSpaceMm * pxPerMm);
  const minInterItemGap = Math.round(5 * pxPerMm);
  const fontScale = dpi === 300 ? 4 : 2;
  const badgeH = Math.round(6 * pxPerMm);
  const badgeGap = Math.round(2.5 * pxPerMm);

  const usableW = pageW - margin * 2;
  const colW =
    columns === 2 ? Math.floor((usableW - gutter) / 2) : usableW;
  const firstPageTopY = margin + headerH + headerBarH;
  const otherPageTopY = margin + headerH;
  const bottomY = pageH - margin - footerH;

  interface PlannedItem {
    problem: CroppedProblem;
    index: number;
    resized: RGBAImage;
    x: number;
    y: number;
    totalH: number;
    answerBoxH: number;
  }

  const pagesPlan: PlannedItem[][] = [];
  let currentItems: PlannedItem[] = [];
  const colY = new Array<number>(columns).fill(firstPageTopY);

  const getCurrentTopY = () => (pagesPlan.length === 0 ? firstPageTopY : otherPageTopY);

  const startNewPage = () => {
    if (currentItems.length > 0) {
      pagesPlan.push(currentItems);
    }
    currentItems = [];
    for (let c = 0; c < columns; c++) colY[c] = otherPageTopY;
  };

  for (let i = 0; i < problems.length; i++) {
    const prob = problems[i];
    const scaleToFitW = colW / Math.max(1, prob.image.width);
    // Avoid upscaling tiny crops excessively (> 1.6x) while still scaling wide crops down cleanly
    const maxScale = dpi === 300 ? 2.2 : 1.35;
    const scale = Math.min(scaleToFitW, maxScale);
    let targetW = Math.max(16, Math.round(prob.image.width * scale));
    let targetH = Math.max(16, Math.round(prob.image.height * scale));

    // Compute answer workspace height below this problem
    let answerBoxH = 0;
    let trailingGap = defaultAnswerGap;
    if (answerSpaceRatio === undefined && options.answerSpaceStyle && answerSpaceMm > 0) {
      answerBoxH = defaultAnswerGap;
      trailingGap = minInterItemGap;
    } else if (answerSpaceRatio !== undefined) {
      if (answerSpaceRatio > 0) {
        const minBoxMm = answerSpaceRatio >= 0.5 ? 24 : 16;
        answerBoxH = Math.max(
          Math.round(targetH * answerSpaceRatio),
          Math.round(minBoxMm * pxPerMm)
        );
        trailingGap = Math.round(6 * pxPerMm);
      } else {
        answerBoxH = 0;
        trailingGap = minInterItemGap;
      }
    }

    const availH = bottomY - getCurrentTopY() - (showNumbers ? badgeH + badgeGap : 0);
    if (targetH + answerBoxH > availH) {
      const ratioReserve =
        answerSpaceRatio !== undefined && answerSpaceRatio > 0
          ? 1 + answerSpaceRatio
          : 1;
      const maxImgH = Math.max(24, Math.floor((availH - (answerSpaceRatio === undefined ? answerBoxH : 0)) / ratioReserve));
      if (targetH > maxImgH) {
        const hScale = maxImgH / targetH;
        targetW = Math.max(16, Math.round(targetW * hScale));
        targetH = Math.max(16, Math.round(targetH * hScale));
      }
      if (answerSpaceRatio !== undefined && answerSpaceRatio > 0) {
        answerBoxH = Math.max(0, Math.min(answerBoxH, availH - targetH));
      }
    }

    const blockHeight = (showNumbers ? badgeH + badgeGap : 0) + targetH + answerBoxH;

    // Pick shortest column that fits; otherwise start a fresh sheet
    let chosenCol = 0;
    for (let c = 1; c < columns; c++) {
      if (colY[c] < colY[chosenCol]) chosenCol = c;
    }

    if (colY[chosenCol] + blockHeight > bottomY && currentItems.length > 0) {
      startNewPage();
      chosenCol = 0;
    }

    const x = margin + chosenCol * (colW + gutter);
    const y = colY[chosenCol];
    const resized =
      targetW === prob.image.width && targetH === prob.image.height
        ? prob.image
        : resizeImage(prob.image, targetW, targetH);

    currentItems.push({
      problem: prob,
      index: i + 1,
      resized,
      x,
      y,
      totalH: blockHeight,
      answerBoxH
    });

    colY[chosenCol] = y + blockHeight + trailingGap;
  }

  if (currentItems.length > 0 || pagesPlan.length === 0) {
    pagesPlan.push(currentItems);
  }

  const totalPages = pagesPlan.length;

  return pagesPlan.map((items, pageIdx) => {
    const sheet = createSolidImage(pageW, pageH, 255, 255, 255, 255);
    const ruleThickness = dpi === 300 ? 2 : 1;

    // Swiss archival header bar
    drawBitmapText(
      sheet,
      headerTitle.replace(/[^\x20-\x7E]/g, '').trim() || 'CLEANSCAN WORKSHEET',
      margin,
      margin + Math.round(2 * pxPerMm),
      fontScale,
      12,
      12,
      14
    );

    const pageTag = `${paperSize}  PAGE ${pageIdx + 1} / ${totalPages}`;
    const tagW = pageTag.length * 6 * fontScale;
    drawBitmapText(
      sheet,
      pageTag,
      pageW - margin - tagW,
      margin + Math.round(2 * pxPerMm),
      fontScale,
      120,
      118,
      112
    );

    // Architectural 1px header hairline
    drawFilledRect(
      sheet,
      margin,
      margin + headerH - Math.round(3 * pxPerMm),
      usableW,
      ruleThickness,
      220,
      217,
      210
    );

    // Optional Exam Sheet Header Bar (NAME / DATE / SCORE fields) on Page 1
    if (showHeaderBar && pageIdx === 0) {
      const barY = margin + headerH - Math.round(1.5 * pxPerMm);
      const barInnerH = Math.round(9.5 * pxPerMm);
      const barScale = Math.max(1, dpi === 300 ? 3 : 2);
      // Warm archival tint strip
      drawFilledRect(sheet, margin, barY, usableW, barInnerH, 247, 246, 242);
      // Top & bottom subtle borders
      drawFilledRect(sheet, margin, barY, usableW, ruleThickness, 214, 210, 200);
      drawFilledRect(
        sheet,
        margin,
        barY + barInnerH - ruleThickness,
        usableW,
        ruleThickness,
        214,
        210,
        200
      );

      const textY = barY + Math.round((barInnerH - 7 * barScale) / 2);
      const lineY = textY + 7 * barScale + Math.round(0.6 * pxPerMm);
      const padX = Math.round(3 * pxPerMm);
      const colSpan = Math.floor((usableW - padX * 2) / 3);

      const fields = [
        { label: 'NAME:', suffix: '' },
        { label: 'DATE:', suffix: '' },
        { label: 'SCORE:', suffix: '/ 100' }
      ];

      fields.forEach((f, idx) => {
        const fx = margin + padX + idx * colSpan;
        drawBitmapText(sheet, f.label, fx, textY, barScale, 42, 41, 38);
        const labelW = f.label.length * 6 * barScale + Math.round(1.8 * pxPerMm);
        const suffixW = f.suffix
          ? f.suffix.length * 6 * barScale + Math.round(2 * pxPerMm)
          : 0;
        const fieldRight = fx + colSpan - Math.round(4 * pxPerMm);
        const lineW = Math.max(Math.round(12 * pxPerMm), fieldRight - (fx + labelW) - suffixW);
        drawFilledRect(sheet, fx + labelW, lineY, lineW, ruleThickness, 148, 144, 136);
        if (f.suffix) {
          drawBitmapText(
            sheet,
            f.suffix,
            fx + labelW + lineW + Math.round(1.5 * pxPerMm),
            textY,
            barScale,
            115,
            112,
            106
          );
        }
      });
    }

    const placements: ComposedSheet['placements'] = [];

    for (const item of items) {
      let contentY = item.y;

      if (showNumbers) {
        const numStr = String(item.index).padStart(2, '0');
        const badgeW = Math.round(12 * pxPerMm);
        // Archival pitch-black number chip
        drawFilledRect(sheet, item.x, item.y, badgeW, badgeH, 12, 12, 14);
        drawBitmapText(
          sheet,
          numStr,
          item.x + Math.round((badgeW - 12 * fontScale) / 2),
          item.y + Math.round((badgeH - 7 * fontScale) / 2),
          fontScale,
          255,
          255,
          255
        );

        // Thin horizontal divider beside badge
        drawFilledRect(
          sheet,
          item.x + badgeW + Math.round(3 * pxPerMm),
          item.y + Math.round(badgeH / 2),
          Math.max(10, colW - badgeW - Math.round(3 * pxPerMm)),
          ruleThickness,
          230,
          227,
          220
        );

        contentY = item.y + badgeH + badgeGap;
      }

      blitImage(sheet, item.resized, item.x, contentY);

      let answerRect: Rect | undefined;
      if (item.answerBoxH > 0) {
        const ansTop = contentY + item.resized.height + Math.round(2 * pxPerMm);
        const ansH = Math.max(8, item.answerBoxH - Math.round(2 * pxPerMm));
        answerRect = {
          x: item.x,
          y: ansTop,
          width: colW,
          height: ansH
        };

        if (answerSpaceStyle !== 'blank') {
          const step = spacing * pxPerMm;
          const dots = answerSpaceStyle === 'dot-grid';
          const size = dots ? ruleThickness * 2 : ruleThickness;
          const ink: [number, number, number] = answerSpaceStyle === 'lined' ? [222, 219, 212] : [214, 211, 205];
          // Calculate each coordinate from the physical origin, avoiding cumulative rounding drift.
          for (let row = 0; ; row++) {
            const y = ansTop + Math.round((row + 0.5) * step);
            if (y + size > ansTop + ansH) break;
            if (dots) {
              for (let col = 0; ; col++) {
                const x = item.x + Math.round((col + 0.5) * step);
                if (x + size > item.x + colW) break;
                drawFilledRect(sheet, x, y, size, size, ...ink);
              }
            } else {
              drawFilledRect(sheet, item.x, y, colW, size, ...ink);
            }
          }
        } else {
          // Blank workspace: subtle archival corner ticks framing the scratchpad cleanly
          const tick = Math.round(3 * pxPerMm);
          // Bottom-left & bottom-right corner marks
          const bY = ansTop + ansH - ruleThickness;
          drawFilledRect(sheet, item.x, bY, tick, ruleThickness, 210, 206, 198);
          drawFilledRect(sheet, item.x, bY - tick, ruleThickness, tick, 210, 206, 198);
          drawFilledRect(sheet, item.x + colW - tick, bY, tick, ruleThickness, 210, 206, 198);
          drawFilledRect(
            sheet,
            item.x + colW - ruleThickness,
            bY - tick,
            ruleThickness,
            tick,
            210,
            206,
            198
          );
        }
      }

      placements.push({
        problemId: item.problem.id,
        index: item.index,
        rect: {
          x: item.x,
          y: contentY,
          width: item.resized.width,
          height: item.resized.height
        },
        ...(answerRect ? { answerRect } : {})
      });
    }

    // Subtle archival footer hairline
    drawFilledRect(
      sheet,
      margin,
      pageH - margin - footerH + Math.round(2 * pxPerMm),
      usableW,
      ruleThickness,
      232,
      230,
      224
    );

    return {
      pageNumber: pageIdx + 1,
      totalPages,
      paperSize,
      image: sheet,
      placements
    };
  });
}
