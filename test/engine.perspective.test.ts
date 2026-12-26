import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  computeTargetDimensions,
  createSolidImage,
  detectDocumentQuad,
  isIdentityQuad,
  rotateImage90,
  solveHomography,
  solveLinearSystem,
  unwarpPerspective
} from '../src/engine/index.js';
import { QuadPoints } from '../src/engine/types.js';

describe('Perspective Unwarp & 3x3 Homography Engine', () => {
  it('solves linear system accurately via partial-pivoting Gaussian elimination', () => {
    const A = [
      [2, 1, -1],
      [-3, -1, 2],
      [-2, 1, 2]
    ];
    const b = [8, -11, -3];
    const x = solveLinearSystem(A, b);
    expect(x[0]).toBeCloseTo(2, 6);
    expect(x[1]).toBeCloseTo(3, 6);
    expect(x[2]).toBeCloseTo(-1, 6);
  });

  it('solves exact 3x3 homography mapping 4 source corners to target rectangle', () => {
    const src: QuadPoints = [
      { x: 42, y: 18 },
      { x: 478, y: 54 },
      { x: 452, y: 690 },
      { x: 16, y: 644 }
    ];
    const dst: QuadPoints = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 600 },
      { x: 0, y: 600 }
    ];

    const H = solveHomography(src, dst);
    for (let i = 0; i < 4; i++) {
      const mapped = applyHomography(H, src[i]);
      expect(mapped.x).toBeCloseTo(dst[i].x, 5);
      expect(mapped.y).toBeCloseTo(dst[i].y, 5);
    }
  });

  it('throws on degenerate collinear quad points', () => {
    const collinear: QuadPoints = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 }
    ];
    const dst: QuadPoints = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 }
    ];
    expect(() => solveHomography(collinear, dst)).toThrow(/singular/i);
  });

  it('computes accurate A4, Letter, and Auto output dimensions with max cap', () => {
    const quad: QuadPoints = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1200 },
      { x: 0, y: 1200 }
    ];
    const a4p = computeTargetDimensions(quad, 'a4-portrait');
    expect(a4p.height / a4p.width).toBeCloseTo(297 / 210, 2);

    const a4l = computeTargetDimensions(quad, 'a4-landscape');
    expect(a4l.width / a4l.height).toBeCloseTo(297 / 210, 2);

    const letter = computeTargetDimensions(quad, 'letter');
    expect(letter.height / letter.width).toBeCloseTo(11 / 8.5, 2);

    const capped = computeTargetDimensions(quad, 'auto', 600);
    expect(Math.max(capped.width, capped.height)).toBe(600);
  });

  it('recovers crisp unwarped quadrant colors from a skewed source quad', () => {
    // Build a 200x200 image with 4 distinct colored quadrants inside [20..180]
    const img = createSolidImage(200, 200, 30, 30, 30, 255);
    for (let y = 20; y < 180; y++) {
      for (let x = 20; x < 180; x++) {
        const i = (y * 200 + x) * 4;
        const left = x < 100;
        const top = y < 100;
        img.data[i] = top && left ? 220 : !top && left ? 40 : top ? 30 : 240;
        img.data[i + 1] = top && left ? 30 : !top && left ? 210 : top ? 40 : 240;
        img.data[i + 2] = top && left ? 30 : !top && left ? 40 : top ? 220 : 240;
      }
    }

    const quad: QuadPoints = [
      { x: 20, y: 20 },
      { x: 179, y: 20 },
      { x: 179, y: 179 },
      { x: 20, y: 179 }
    ];
    const unwarped = unwarpPerspective(img, quad, 'auto', { width: 100, height: 100 });
    expect(unwarped.width).toBe(100);
    expect(unwarped.height).toBe(100);

    // Top-left quadrant should be red
    const tl = (25 * 100 + 25) * 4;
    expect(unwarped.data[tl]).toBeGreaterThan(200);
    expect(unwarped.data[tl + 1]).toBeLessThan(50);

    // Top-right quadrant should be blue
    const tr = (25 * 100 + 75) * 4;
    expect(unwarped.data[tr + 2]).toBeGreaterThan(200);
    expect(unwarped.data[tr]).toBeLessThan(50);
  });

  it('rotates images cleanly by 90, 180, 270, and 360 degrees', () => {
    const img = createSolidImage(4, 2, 255, 255, 255, 255);
    // Mark top-left pixel red
    img.data[0] = 220;
    img.data[1] = 10;
    img.data[2] = 10;

    const r90 = rotateImage90(img, 1);
    expect(r90.width).toBe(2);
    expect(r90.height).toBe(4);
    // Top-left (0,0) moves to top-right (1,0)
    const idx = (0 * 2 + 1) * 4;
    expect(r90.data[idx]).toBe(220);

    const r360 = rotateImage90(rotateImage90(img, 2), 2);
    expect(r360.width).toBe(4);
    expect(r360.height).toBe(2);
    expect(r360.data[0]).toBe(220);
  });

  it('auto-detects a bright document sheet placed over a darker desk background', () => {
    const img = createSolidImage(240, 320, 35, 34, 32, 255);
    // Bright white document sheet inside x:[30..210], y:[40..280]
    for (let y = 40; y <= 280; y++) {
      for (let x = 30; x <= 210; x++) {
        const i = (y * 240 + x) * 4;
        img.data[i] = 240;
        img.data[i + 1] = 238;
        img.data[i + 2] = 232;
      }
    }
    const quad = detectDocumentQuad(img);
    expect(isIdentityQuad(quad, 240, 320, 5)).toBe(false);
    expect(quad[0].x).toBeGreaterThanOrEqual(20);
    expect(quad[0].x).toBeLessThanOrEqual(42);
    expect(quad[0].y).toBeGreaterThanOrEqual(30);
    expect(quad[0].y).toBeLessThanOrEqual(52);
    expect(quad[2].x).toBeGreaterThanOrEqual(198);
    expect(quad[2].y).toBeGreaterThanOrEqual(268);
  });

  it('returns identity full-frame quad when paper fills the entire viewport', () => {
    const fullWhite = createSolidImage(200, 260, 242, 240, 236, 255);
    const quad = detectDocumentQuad(fullWhite);
    expect(isIdentityQuad(quad, 200, 260)).toBe(true);
  });
});
