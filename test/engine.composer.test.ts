import { describe, expect, it } from 'vitest';
import {
  PAPER_SIZES_PT,
  buildMultiPagePdf,
  composeA4Worksheets,
  createSolidImage,
  cropImage,
  resizeImage
} from '../src/engine/index.js';

describe('Mistake-Question Cropper & Printable A4 Worksheet Composer', () => {
  it('crops an exact sub-region and safely clamps out-of-bounds coordinates', () => {
    const src = createSolidImage(100, 100, 255, 255, 255, 255);
    // Paint a distinctive 20x20 block at (40, 30)
    for (let y = 30; y < 50; y++) {
      for (let x = 40; x < 60; x++) {
        const i = (y * 100 + x) * 4;
        src.data[i] = 15;
        src.data[i + 1] = 15;
        src.data[i + 2] = 15;
      }
    }

    const cropped = cropImage(src, { x: 40, y: 30, width: 20, height: 20 });
    expect(cropped.width).toBe(20);
    expect(cropped.height).toBe(20);
    expect(cropped.data[0]).toBe(15);

    const clamped = cropImage(src, { x: -10, y: 80, width: 500, height: 500 });
    expect(clamped.width).toBe(100);
    expect(clamped.height).toBe(20);
  });

  it('resizes images cleanly with bilinear interpolation', () => {
    const src = createSolidImage(80, 40, 120, 140, 160, 255);
    const resized = resizeImage(src, 160, 80);
    expect(resized.width).toBe(160);
    expect(resized.height).toBe(80);
    expect(resized.data[0]).toBe(120);
    expect(resized.data[1]).toBe(140);
    expect(resized.data[2]).toBe(160);
  });

  it('produces exact ISO 216 A4 pixel dimensions at 150 DPI and 300 DPI', () => {
    const q1 = { id: 'q1', image: createSolidImage(600, 220, 245, 245, 245, 255) };

    const sheets150 = composeA4Worksheets([q1], { dpi: 150 });
    expect(sheets150.length).toBe(1);
    expect(sheets150[0].image.width).toBe(1240);
    expect(sheets150[0].image.height).toBe(1754);

    const sheets300 = composeA4Worksheets([q1], { dpi: 300 });
    expect(sheets300.length).toBe(1);
    expect(sheets300[0].image.width).toBe(2480);
    expect(sheets300[0].image.height).toBe(3508);
  });

  it('automatically paginates many mistake crops across multiple non-overlapping A4 sheets', () => {
    const problems = Array.from({ length: 7 }, (_, i) => ({
      id: `p-${i + 1}`,
      image: createSolidImage(900, 380, 240, 240, 240, 255)
    }));

    const sheets = composeA4Worksheets(problems, {
      dpi: 150,
      columns: 1,
      answerSpaceMm: 18
    });

    expect(sheets.length).toBeGreaterThanOrEqual(2);
    const placedIds = sheets.flatMap((s) => s.placements.map((p) => p.problemId));
    expect(placedIds).toEqual(problems.map((p) => p.id));

    for (const sheet of sheets) {
      expect(sheet.totalPages).toBe(sheets.length);
      for (let i = 1; i < sheet.placements.length; i++) {
        const prev = sheet.placements[i - 1].rect;
        const curr = sheet.placements[i].rect;
        expect(curr.y).toBeGreaterThan(prev.y + prev.height);
      }
    }
  });

  it('supports compact 2-column A4 worksheet layout', () => {
    const problems = Array.from({ length: 4 }, (_, i) => ({
      id: `col-${i + 1}`,
      image: createSolidImage(480, 260, 238, 238, 238, 255)
    }));

    const sheets = composeA4Worksheets(problems, { dpi: 150, columns: 2 });
    expect(sheets.length).toBe(1);
    const xs = sheets[0].placements.map((p) => p.rect.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(400);
  });

  it('gracefully outputs a blank archival A4 page when given zero crops', () => {
    const sheets = composeA4Worksheets([], { dpi: 150 });
    expect(sheets.length).toBe(1);
    expect(sheets[0].placements.length).toBe(0);
    expect(sheets[0].image.width).toBe(1240);
  });

  it('supports B5 and 16K paper size presets with exact physical dimensions & PDF MediaBoxes', () => {
    const q1 = { id: 'q1', image: createSolidImage(600, 220, 245, 245, 245, 255) };

    const b5 = composeA4Worksheets([q1], { dpi: 150, paperSize: 'B5' });
    expect(b5[0].paperSize).toBe('B5');
    expect(b5[0].image.width).toBe(Math.round((176 * 150) / 25.4)); // 1039
    expect(b5[0].image.height).toBe(Math.round((250 * 150) / 25.4)); // 1476

    const k16 = composeA4Worksheets([q1], { dpi: 150, paperSize: '16K' });
    expect(k16[0].paperSize).toBe('16K');
    expect(k16[0].image.width).toBe(Math.round((185 * 150) / 25.4)); // 1093
    expect(k16[0].image.height).toBe(Math.round((260 * 150) / 25.4)); // 1535

    const b5Pdf = buildMultiPagePdf([{ kind: 'rgba', image: b5[0].image }], {
      paperSize: 'B5',
      title: 'B5 Practice'
    });
    const b5PdfStr = Buffer.from(b5Pdf).toString('latin1');
    expect(b5PdfStr).toContain(
      `/MediaBox [0 0 ${PAPER_SIZES_PT.B5.widthPt.toFixed(2)} ${PAPER_SIZES_PT.B5.heightPt.toFixed(2)}]`
    );

    const k16Pdf = buildMultiPagePdf([{ kind: 'rgba', image: k16[0].image }], {
      paperSize: '16K',
      title: '16K Practice'
    });
    const k16PdfStr = Buffer.from(k16Pdf).toString('latin1');
    expect(k16PdfStr).toContain(
      `/MediaBox [0 0 ${PAPER_SIZES_PT['16K'].widthPt.toFixed(2)} ${PAPER_SIZES_PT['16K'].heightPt.toFixed(2)}]`
    );
  });

  it('renders 0% / 30% / 50% lined vs blank answer workspaces and Exam Header Bar (NAME/DATE/SCORE)', () => {
    const q1 = { id: 'q1', image: createSolidImage(700, 260, 240, 240, 240, 255) };
    const q2 = { id: 'q2', image: createSolidImage(700, 260, 240, 240, 240, 255) };

    const zeroSpace = composeA4Worksheets([q1, q2], {
      dpi: 150,
      answerSpaceRatio: 0,
      showHeaderBar: false
    });
    expect(zeroSpace[0].placements[0].answerRect).toBeUndefined();

    const lined50 = composeA4Worksheets([q1, q2], {
      dpi: 150,
      answerSpaceRatio: 0.5,
      answerSpaceStyle: 'lined',
      showHeaderBar: true
    });
    const p1 = lined50[0].placements[0];
    const p2 = lined50[0].placements[1];
    expect(p1.answerRect).toBeDefined();
    expect(p1.answerRect!.height).toBeGreaterThanOrEqual(Math.round(p1.rect.height * 0.45));
    // Header bar shifts page 1 content cleanly downward vs without header bar
    expect(p1.rect.y).toBeGreaterThan(zeroSpace[0].placements[0].rect.y + 40);
    // Second problem starts cleanly below the answer workspace of problem 1
    expect(p2.rect.y).toBeGreaterThan(p1.answerRect!.y + p1.answerRect!.height);

    // Verify ruled horizontal lines exist inside answerRect for 'lined' style
    const sheet = lined50[0].image;
    const ar = p1.answerRect!;
    let linedGrayPx = 0;
    for (let y = ar.y; y < ar.y + ar.height; y++) {
      const idx = (y * sheet.width + ar.x + Math.floor(ar.width / 2)) * 4;
      if (sheet.data[idx] === 222 && sheet.data[idx + 1] === 219) {
        linedGrayPx++;
      }
    }
    expect(linedGrayPx).toBeGreaterThanOrEqual(2);

    // Verify 'blank' style leaves interior center pure paper white (255,255,255)
    const blank30 = composeA4Worksheets([q1], {
      dpi: 150,
      answerSpaceRatio: 0.3,
      answerSpaceStyle: 'blank',
      showHeaderBar: true
    });
    const bar = blank30[0].placements[0].answerRect!;
    const centerIdx =
      ((bar.y + Math.floor(bar.height / 2)) * blank30[0].image.width +
        bar.x +
        Math.floor(bar.width / 2)) *
      4;
    expect(blank30[0].image.data[centerIdx]).toBe(255);
  });
});
