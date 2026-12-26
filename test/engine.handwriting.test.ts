import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCAN_OPTIONS,
  createSolidImage,
  detectRedOfficialSeals,
  eraseHandwriting,
  rgbLuminance
} from '../src/engine/index.js';

function paintRect(
  img: ReturnType<typeof createSolidImage>,
  x0: number,
  y0: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number
) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const i = (y * img.width + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
}

function paintRedCircularSeal(
  img: ReturnType<typeof createSolidImage>,
  cx: number,
  cy: number,
  radius: number
) {
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const isRing = Math.abs(d - radius) <= 4.5 || Math.abs(d - radius * 0.82) <= 1.6;
      const isCenterStar = d <= radius * 0.25;
      if (isRing || isCenterStar) {
        const i = (y * img.width + x) * 4;
        img.data[i] = 212;
        img.data[i + 1] = 26;
        img.data[i + 2] = 32;
      }
    }
  }
}

describe('Color-Space Handwriting Eraser & Red Official Seal Protection', () => {
  it('erases blue ballpoint strokes completely while preserving dark printed black text', () => {
    const img = createSolidImage(260, 260, 252, 252, 252, 255);
    // Printed black text block
    paintRect(img, 30, 40, 120, 12, 24, 24, 28);
    // Blue pen handwriting stroke block
    paintRect(img, 30, 110, 140, 10, 26, 74, 206);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseBlue: true,
      eraseRed: false,
      erasePencil: false,
      protectRedSeal: false
    });

    expect(res.erasedBluePixels).toBeGreaterThan(1000);

    // Blue region must now be clean paper white
    const blueSample = (115 * 260 + 80) * 4;
    expect(res.image.data[blueSample]).toBeGreaterThan(245);
    expect(res.image.data[blueSample + 1]).toBeGreaterThan(245);
    expect(res.image.data[blueSample + 2]).toBeGreaterThan(245);

    // Black printed region must stay dark crisp ink
    const blackSample = (45 * 260 + 80) * 4;
    expect(
      rgbLuminance(
        res.image.data[blackSample],
        res.image.data[blackSample + 1],
        res.image.data[blackSample + 2]
      )
    ).toBeLessThan(40);
  });

  it('erases red teacher checkmarks when eraseRed is enabled', () => {
    const img = createSolidImage(260, 260, 252, 252, 252, 255);
    // Thin diagonal red checkmark (not circular)
    for (let t = 0; t < 50; t++) {
      paintRect(img, 80 + t, 140 - t, 4, 4, 218, 36, 44);
    }

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseRed: true,
      protectRedSeal: true
    });

    expect(res.sealRegions.length).toBe(0);
    expect(res.erasedRedPixels).toBeGreaterThan(150);

    const chk = (115 * 260 + 106) * 4;
    expect(res.image.data[chk]).toBeGreaterThan(245);
    expect(res.image.data[chk + 1]).toBeGreaterThan(245);
    expect(res.image.data[chk + 2]).toBeGreaterThan(245);
  });

  it('protects crimson circular official seal while erasing separate red pen marks on the same page', () => {
    const img = createSolidImage(420, 420, 252, 252, 252, 255);
    // Circular official seal in lower-right
    paintRedCircularSeal(img, 300, 300, 56);
    // Thin red teacher slash/mark in top-left (non-circular)
    for (let t = 0; t < 48; t++) {
      paintRect(img, 40 + t, 80 - Math.round(t * 0.6), 4, 4, 215, 34, 42);
    }

    const detected = detectRedOfficialSeals(img);
    expect(detected.regions.length).toBe(1);
    expect(detected.regions[0].quadrantBalance).toBeGreaterThan(0.5);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseRed: true,
      protectRedSeal: true,
      sealBoost: 0.4
    });

    expect(res.sealRegions.length).toBe(1);
    expect(res.protectedSealPixels).toBeGreaterThan(1500);
    expect(res.erasedRedPixels).toBeGreaterThan(100);

    // Official seal outer ring pixel at (356, 300) remains vivid crimson
    const sealPx = (300 * 420 + 356) * 4;
    expect(res.image.data[sealPx]).toBeGreaterThan(190);
    expect(res.image.data[sealPx + 1]).toBeLessThan(65);
    expect(res.image.data[sealPx + 2]).toBeLessThan(65);

    // Thin top-left red pen slash is cleanly erased to white
    const penPx = (68 * 420 + 62) * 4;
    expect(res.image.data[penPx]).toBeGreaterThan(245);
    expect(res.image.data[penPx + 1]).toBeGreaterThan(245);
    expect(res.image.data[penPx + 2]).toBeGreaterThan(245);
  });

  it('erases even a circular red seal when protectRedSeal is explicitly disabled', () => {
    const img = createSolidImage(360, 360, 252, 252, 252, 255);
    paintRedCircularSeal(img, 180, 180, 50);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseRed: true,
      protectRedSeal: false
    });

    expect(res.protectedSealPixels).toBe(0);
    const sealPx = (180 * 360 + 230) * 4;
    expect(res.image.data[sealPx]).toBeGreaterThan(245);
    expect(res.image.data[sealPx + 1]).toBeGreaterThan(245);
  });

  it('erases light graphite pencil handwriting while preserving dark printed text', () => {
    const img = createSolidImage(260, 260, 252, 252, 252, 255);
    // Dark printed text line
    paintRect(img, 30, 50, 140, 10, 22, 22, 24);
    // Light graphite pencil stroke (gray ~175) far from black print
    paintRect(img, 30, 160, 140, 8, 174, 174, 176);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      erasePencil: true,
      pencilCutoff: 165,
      inkThreshold: 140,
      protectRedSeal: false
    });

    expect(res.erasedPencilPixels).toBeGreaterThan(600);

    const pencilPx = (164 * 260 + 90) * 4;
    expect(res.image.data[pencilPx]).toBeGreaterThan(245);

    const printPx = (55 * 260 + 90) * 4;
    expect(res.image.data[printPx]).toBeLessThan(35);
  });

  it('honors manual seal-keep brush strokes over arbitrary red marks', () => {
    const img = createSolidImage(200, 200, 252, 252, 252, 255);
    // Small red square stamp (too small/non-circular for auto-seal)
    paintRect(img, 85, 85, 24, 24, 210, 28, 32);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseRed: true,
      protectRedSeal: true,
      brushStrokes: [
        {
          id: 'manual-1',
          mode: 'seal-keep',
          radius: 0.12,
          points: [{ x: 0.48, y: 0.48 }]
        }
      ]
    });

    const stampPx = (95 * 200 + 95) * 4;
    expect(res.image.data[stampPx]).toBeGreaterThan(190);
    expect(res.image.data[stampPx + 1]).toBeLessThan(65);
  });

  it('honors manual erase and restore brush strokes deterministically', () => {
    const img = createSolidImage(200, 200, 252, 252, 252, 255);
    // Black mark at left (will be manually erased)
    paintRect(img, 30, 90, 30, 20, 20, 20, 20);
    // Blue mark at right (will be manually restored despite eraseBlue=true)
    paintRect(img, 140, 90, 30, 20, 25, 70, 210);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseBlue: true,
      brushStrokes: [
        { id: 'e1', mode: 'erase', radius: 0.12, points: [{ x: 0.22, y: 0.5 }] },
        { id: 'r1', mode: 'restore', radius: 0.12, points: [{ x: 0.78, y: 0.5 }] }
      ]
    });

    // Left black mark erased to pure white
    const leftPx = (100 * 200 + 45) * 4;
    expect(res.image.data[leftPx]).toBe(255);
    expect(res.image.data[leftPx + 1]).toBe(255);

    // Right blue mark restored intact
    const rightPx = (100 * 200 + 155) * 4;
    expect(res.image.data[rightPx + 2]).toBe(210);
    expect(res.image.data[rightPx]).toBe(25);
  });

  it('converts non-seal regions to monochrome while preserving protected crimson seal in B&W mode', () => {
    const img = createSolidImage(360, 360, 252, 252, 252, 255);
    paintRedCircularSeal(img, 180, 180, 52);
    // Green accent box outside seal (should become grayscale)
    paintRect(img, 30, 30, 40, 20, 40, 175, 55);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseRed: true,
      protectRedSeal: true,
      monochrome: true
    });

    // Green box converted to neutral gray (R == G == B)
    const gIdx = (40 * 360 + 50) * 4;
    expect(Math.abs(res.image.data[gIdx] - res.image.data[gIdx + 1])).toBeLessThanOrEqual(2);
    expect(Math.abs(res.image.data[gIdx + 1] - res.image.data[gIdx + 2])).toBeLessThanOrEqual(2);

    // Official seal stays vibrant crimson!
    const sIdx = (180 * 360 + 232) * 4;
    expect(res.image.data[sIdx] - res.image.data[sIdx + 1]).toBeGreaterThan(120);
  });

  it('protects non-red signatures and light text under the manual Protect Seal/Text brush', () => {
    const img = createSolidImage(200, 200, 252, 252, 252, 255);
    // Blue signature on left (protected by brush) and blue scratch on right (erased)
    paintRect(img, 30, 90, 30, 16, 26, 74, 210);
    paintRect(img, 140, 90, 30, 16, 26, 74, 210);

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseBlue: true,
      brushStrokes: [
        { id: 'prot-1', mode: 'seal-keep', radius: 0.14, points: [{ x: 0.22, y: 0.49 }] }
      ]
    });

    // Left blue signature protected cleanly
    const leftPx = (98 * 200 + 45) * 4;
    expect(res.image.data[leftPx + 2]).toBeGreaterThan(180);
    expect(res.image.data[leftPx]).toBeLessThan(60);

    // Right unprotected blue stroke erased to archival white
    const rightPx = (98 * 200 + 155) * 4;
    expect(res.image.data[rightPx]).toBeGreaterThan(245);
    expect(res.image.data[rightPx + 1]).toBeGreaterThan(245);
    expect(res.image.data[rightPx + 2]).toBeGreaterThan(245);
  });

  it('rejects symmetric red teacher X cross-out marks from official seal protection', () => {
    const img = createSolidImage(320, 320, 252, 252, 252, 255);
    // Draw a bold symmetric 64x64 red teacher "X"
    for (let t = 0; t < 64; t++) {
      paintRect(img, 120 + t, 120 + t, 5, 5, 215, 32, 38);
      paintRect(img, 184 - t, 120 + t, 5, 5, 215, 32, 38);
    }

    const res = eraseHandwriting(img, img, {
      ...DEFAULT_SCAN_OPTIONS,
      eraseRed: true,
      protectRedSeal: true
    });

    expect(res.sealRegions.length).toBe(0);
    expect(res.protectedSealPixels).toBe(0);
    expect(res.erasedRedPixels).toBeGreaterThan(400);
  });
});
