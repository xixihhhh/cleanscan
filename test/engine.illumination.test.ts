import { describe, expect, it } from 'vitest';
import {
  createSolidImage,
  measureIlluminationUniformity,
  removeShadowsAndNormalize,
  rgbLuminance
} from '../src/engine/index.js';

describe('Shadow & Uneven Illumination Removal Engine', () => {
  it('removes harsh diagonal phone shadows and improves paper uniformity significantly', () => {
    const w = 320;
    const h = 420;
    const img = createSolidImage(w, h, 242, 238, 228, 255);

    // Apply strong diagonal shadow across right-bottom half
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const diag = x / w + y / h - 0.9;
        const shadow = 1 / (1 + Math.exp(-diag * 16));
        const factor = 1 - 0.48 * shadow;
        img.data[i] = Math.round(img.data[i] * factor);
        img.data[i + 1] = Math.round(img.data[i + 1] * factor);
        img.data[i + 2] = Math.round(img.data[i + 2] * factor);
      }
    }

    const before = measureIlluminationUniformity(img);
    expect(before.uniformityScore).toBeLessThan(0.82);

    const cleaned = removeShadowsAndNormalize(img, {
      strength: 0.95,
      paperWhiten: 0.78
    });
    const after = measureIlluminationUniformity(cleaned);

    expect(after.uniformityScore).toBeGreaterThan(0.95);
    expect(after.uniformityScore - before.uniformityScore).toBeGreaterThan(0.14);
    expect(after.meanPaperBrightness).toBeGreaterThan(242);
  });

  it('neutralizes warm yellow incandescent paper cast to crisp archival white', () => {
    // Heavily yellowed paper (R=240, G=216, B=170)
    const yellowed = createSolidImage(180, 220, 240, 216, 170, 255);
    const cleaned = removeShadowsAndNormalize(yellowed, {
      strength: 1,
      paperWhiten: 0.7
    });

    const center = (110 * 180 + 90) * 4;
    const r = cleaned.data[center];
    const g = cleaned.data[center + 1];
    const b = cleaned.data[center + 2];
    expect(Math.abs(r - b)).toBeLessThan(6);
    expect(r).toBeGreaterThan(248);
    expect(g).toBeGreaterThan(248);
    expect(b).toBeGreaterThan(248);
  });

  it('preserves dark printed black text cleanly inside a shadowed region', () => {
    const w = 240;
    const h = 240;
    const img = createSolidImage(w, h, 130, 128, 125, 255); // heavy shadow paper
    // Draw a crisp printed black bar in center (dark ink inside shadow)
    for (let y = 110; y < 120; y++) {
      for (let x = 60; x < 180; x++) {
        const i = (y * w + x) * 4;
        img.data[i] = 18;
        img.data[i + 1] = 18;
        img.data[i + 2] = 20;
      }
    }

    const cleaned = removeShadowsAndNormalize(img, {
      strength: 0.95,
      paperWhiten: 0.75
    });

    // Paper around text should be bright white
    const bgIdx = (40 * w + 40) * 4;
    expect(
      rgbLuminance(cleaned.data[bgIdx], cleaned.data[bgIdx + 1], cleaned.data[bgIdx + 2])
    ).toBeGreaterThan(245);

    // Printed text bar must stay genuinely dark
    const inkIdx = (115 * w + 120) * 4;
    expect(
      rgbLuminance(cleaned.data[inkIdx], cleaned.data[inkIdx + 1], cleaned.data[inkIdx + 2])
    ).toBeLessThan(55);
  });

  it('keeps saturated crimson seal vivid without tainting paper background estimate', () => {
    const w = 240;
    const h = 240;
    const img = createSolidImage(w, h, 225, 220, 212, 255);
    // Draw a red circular seal ring of radius 34
    const cx = 120;
    const cy = 120;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (Math.abs(d - 34) <= 4) {
          const i = (y * w + x) * 4;
          img.data[i] = 205;
          img.data[i + 1] = 26;
          img.data[i + 2] = 32;
        }
      }
    }

    const cleaned = removeShadowsAndNormalize(img, {
      strength: 0.92,
      paperWhiten: 0.72
    });

    // Ring pixel at (154, 120) must remain vividly red (R >> G, B)
    const sealIdx = (120 * w + 154) * 4;
    expect(cleaned.data[sealIdx]).toBeGreaterThan(195);
    expect(cleaned.data[sealIdx + 1]).toBeLessThan(65);
    expect(cleaned.data[sealIdx + 2]).toBeLessThan(65);
  });

  it('acts as exact identity when strength and paperWhiten are zero', () => {
    const img = createSolidImage(64, 64, 180, 170, 150, 255);
    const out = removeShadowsAndNormalize(img, { strength: 0, paperWhiten: 0 });
    expect(Array.from(out.data.slice(0, 12))).toEqual(Array.from(img.data.slice(0, 12)));
  });

  it('reports near-1.0 uniformity on evenly lit white sheet', () => {
    const clean = createSolidImage(160, 200, 250, 250, 250, 255);
    const m = measureIlluminationUniformity(clean);
    expect(m.uniformityScore).toBeGreaterThan(0.99);
    expect(m.meanPaperBrightness).toBeCloseTo(250, 1);
  });
});
