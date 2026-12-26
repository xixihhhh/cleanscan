import { describe, expect, it } from 'vitest';
import {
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
});
