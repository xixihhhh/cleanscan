import { describe, expect, it } from 'vitest';
import {
  approximateQuadFromHull,
  computeSobelEdges,
  convexHull,
  createSolidImage,
  detectDocumentQuadAdvanced,
  generateProceduralDemoPure,
  isConvexQuad,
  isIdentityQuad,
  orderQuadCorners,
  polygonArea
} from '../src/engine/index.js';
import { Point2D } from '../src/engine/types.js';

function pointInConvexPoly(x: number, y: number, poly: Point2D[]): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const z = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (Math.abs(z) < 1e-6) continue;
    const s = z > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

describe('Automatic Sobel + Contour Document Quad Detector (src/engine/quad-detect.ts)', () => {
  it('computes strong Sobel edge magnitude along crisp step boundaries', () => {
    const w = 64;
    const h = 64;
    const gray = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        gray[y * w + x] = x >= 32 ? 240 : 30;
      }
    }
    const sobel = computeSobelEdges(gray, w, h);
    expect(sobel.maxMagnitude).toBeGreaterThan(400);
    // Strong vertical edge along x = 31..32, near-zero in flat interior
    expect(sobel.magnitude[32 * w + 32]).toBeGreaterThan(250);
    expect(sobel.magnitude[32 * w + 10]).toBeLessThan(1);
    expect(sobel.magnitude[32 * w + 52]).toBeLessThan(1);
  });

  it('computes convex hull and canonical clockwise [TL, TR, BR, BL] corner ordering', () => {
    const pts: Point2D[] = [
      { x: 180, y: 240 },
      { x: 20, y: 30 },
      { x: 95, y: 120 }, // interior point
      { x: 190, y: 40 },
      { x: 35, y: 230 },
      { x: 110, y: 150 } // interior point
    ];
    const hull = convexHull(pts);
    expect(hull.length).toBe(4);
    const ordered = orderQuadCorners(hull);
    expect(ordered[0]).toEqual({ x: 20, y: 30 });
    expect(ordered[1]).toEqual({ x: 190, y: 40 });
    expect(ordered[2]).toEqual({ x: 180, y: 240 });
    expect(ordered[3]).toEqual({ x: 35, y: 230 });
    expect(isConvexQuad(ordered)).toBe(true);
    expect(polygonArea(ordered)).toBeGreaterThan(25000);
  });

  it('extracts exact 4 corners from a noisy 20-vertex convex hull via max-area inscribed quad', () => {
    const corners: Point2D[] = [
      { x: 40, y: 25 },
      { x: 210, y: 45 },
      { x: 195, y: 260 },
      { x: 25, y: 235 }
    ];
    const dense: Point2D[] = [];
    for (let e = 0; e < 4; e++) {
      const a = corners[e];
      const b = corners[(e + 1) % 4];
      for (let s = 0; s < 5; s++) {
        const t = s / 5;
        dense.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    const hull = convexHull(dense);
    const quad = approximateQuadFromHull(hull);
    expect(quad).not.toBeNull();
    expect(quad![0].x).toBeCloseTo(40, 0);
    expect(quad![0].y).toBeCloseTo(25, 0);
    expect(quad![1].x).toBeCloseTo(210, 0);
    expect(quad![2].x).toBeCloseTo(195, 0);
    expect(quad![3].x).toBeCloseTo(25, 0);
  });

  it('detects a skewed trapezoidal white sheet over a dark desk with high confidence', () => {
    const img = createSolidImage(320, 420, 32, 30, 28, 255);
    const expected: Point2D[] = [
      { x: 54, y: 38 },
      { x: 274, y: 60 },
      { x: 252, y: 378 },
      { x: 34, y: 354 }
    ];

    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        if (pointInConvexPoly(x, y, expected)) {
          const i = (y * img.width + x) * 4;
          img.data[i] = 242;
          img.data[i + 1] = 240;
          img.data[i + 2] = 234;
        }
      }
    }

    const res = detectDocumentQuadAdvanced(img);
    expect(res.method).not.toBe('full-frame');
    expect(res.confidence).toBeGreaterThan(0.6);
    expect(isConvexQuad(res.quad)).toBe(true);
    for (let k = 0; k < 4; k++) {
      expect(Math.abs(res.quad[k].x - expected[k].x)).toBeLessThanOrEqual(12);
      expect(Math.abs(res.quad[k].y - expected[k].y)).toBeLessThanOrEqual(12);
    }
  });

  it('detects white paper on an isoluminant colored desk mat via multi-channel Sobel edges', () => {
    // Warm paper (~200 lum) on a medium-bright cyan/teal desk mat (~195 lum) where pure luminance fails!
    const img = createSolidImage(300, 380, 120, 212, 224, 255);
    const expected: Point2D[] = [
      { x: 45, y: 42 },
      { x: 255, y: 52 },
      { x: 245, y: 338 },
      { x: 38, y: 326 }
    ];

    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        if (pointInConvexPoly(x, y, expected)) {
          const i = (y * img.width + x) * 4;
          img.data[i] = 204;
          img.data[i + 1] = 200;
          img.data[i + 2] = 190;
        }
      }
    }

    const res = detectDocumentQuadAdvanced(img);
    expect(res.method).toBe('sobel-contour');
    expect(res.confidence).toBeGreaterThan(0.55);
    for (let k = 0; k < 4; k++) {
      expect(Math.abs(res.quad[k].x - expected[k].x)).toBeLessThanOrEqual(14);
      expect(Math.abs(res.quad[k].y - expected[k].y)).toBeLessThanOrEqual(14);
    }
  });

  it('detects the skewed paper sheet accurately on the realistic stamped-contract procedural sample', () => {
    const demo = generateProceduralDemoPure('stamped-contract', 600, 848);
    const res = detectDocumentQuadAdvanced(demo.image);
    expect(res.method).not.toBe('full-frame');
    expect(res.confidence).toBeGreaterThan(0.5);
    expect(isIdentityQuad(res.quad, 600, 848, 8)).toBe(false);
    expect(res.areaRatio).toBeGreaterThan(0.55);
    expect(res.areaRatio).toBeLessThan(0.95);
  });

  it('falls back cleanly to full-frame on a uniform paper image with no desk border', () => {
    const blank = createSolidImage(240, 320, 246, 245, 242, 255);
    const res = detectDocumentQuadAdvanced(blank);
    expect(res.method).toBe('full-frame');
    expect(res.confidence).toBe(0);
    expect(isIdentityQuad(res.quad, 240, 320)).toBe(true);
  });
});
