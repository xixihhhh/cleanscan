import { AspectPreset, Point2D, QuadPoints, RGBAImage } from './types.js';
import { rgbLuminance } from './color.js';

/** 3x3 planar homography matrix in row-major order (9 numbers, h[8] = 1). */
export type HomographyMatrix = [
  number, number, number,
  number, number, number,
  number, number, number
];

/**
 * Solve linear system A * x = b using Gaussian elimination with partial pivoting.
 * Throws if singular.
 */
export function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const absVal = Math.abs(M[row][col]);
      if (absVal > maxAbs) {
        maxAbs = absVal;
        pivotRow = row;
      }
    }

    if (maxAbs < 1e-12) {
      throw new Error('Degenerate quad: homography matrix is singular');
    }

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (Math.abs(factor) < 1e-15) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Compute 3x3 homography H such that H * src[i] ~ dst[i] for i = 0..3.
 */
export function solveHomography(
  src: QuadPoints,
  dst: QuadPoints
): HomographyMatrix {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;

    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);

    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const h = solveLinearSystem(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/** Apply 3x3 homography H to point p. */
export function applyHomography(H: HomographyMatrix, p: Point2D): Point2D {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  const invW = Math.abs(w) < 1e-12 ? 1 : 1 / w;
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) * invW,
    y: (H[3] * p.x + H[4] * p.y + H[5]) * invW
  };
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Compute output rectangular pixel dimensions for a source quad & aspect preset. */
export function computeTargetDimensions(
  quad: QuadPoints,
  aspect: AspectPreset = 'auto',
  maxDimension = 2600
): { width: number; height: number } {
  const topW = dist(quad[0], quad[1]);
  const botW = dist(quad[3], quad[2]);
  const leftH = dist(quad[0], quad[3]);
  const rightH = dist(quad[1], quad[2]);

  let width = Math.max(16, Math.round(Math.max(topW, botW)));
  let height = Math.max(16, Math.round(Math.max(leftH, rightH)));

  if (aspect === 'a4-portrait') {
    height = Math.round(width * (297 / 210));
  } else if (aspect === 'a4-landscape') {
    width = Math.round(height * (297 / 210));
  } else if (aspect === 'letter') {
    height = Math.round(width * (11 / 8.5));
  }

  const maxSide = Math.max(width, height);
  if (maxSide > maxDimension) {
    const scale = maxDimension / maxSide;
    width = Math.max(16, Math.round(width * scale));
    height = Math.max(16, Math.round(height * scale));
  }

  return { width, height };
}

/** Check if quad is essentially full image bounds (no-op fast path). */
export function isIdentityQuad(
  quad: QuadPoints,
  width: number,
  height: number,
  tolerance = 1.5
): boolean {
  const expected: QuadPoints = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: width - 1, y: height - 1 },
    { x: 0, y: height - 1 }
  ];
  for (let i = 0; i < 4; i++) {
    if (dist(quad[i], expected[i]) > tolerance) return false;
  }
  return true;
}

/**
 * Unwarp a 4-corner perspective quad into a straight rectangular RGBA image
 * using exact inverse homography + bilinear interpolation.
 */
export function unwarpPerspective(
  src: RGBAImage,
  quad: QuadPoints,
  aspect: AspectPreset = 'auto',
  overrideSize?: { width: number; height: number }
): RGBAImage {
  const { width: dstW, height: dstH } =
    overrideSize ?? computeTargetDimensions(quad, aspect);

  const dstQuad: QuadPoints = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 }
  ];

  // Solve destination -> source homography directly for crisp backward mapping
  const H = solveHomography(dstQuad, quad);
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const srcData = src.data;
  const srcW = src.width;
  const srcH = src.height;
  const maxX = srcW - 1;
  const maxY = srcH - 1;

  for (let y = 0; y < dstH; y++) {
    const h0y = H[1] * y + H[2];
    const h3y = H[4] * y + H[5];
    const h6y = H[7] * y + H[8];
    const rowOffset = y * dstW * 4;

    for (let x = 0; x < dstW; x++) {
      const w = H[6] * x + h6y;
      const invW = 1 / (Math.abs(w) < 1e-12 ? 1e-12 : w);
      const sx = (H[0] * x + h0y) * invW;
      const sy = (H[3] * x + h3y) * invW;

      const idx = rowOffset + x * 4;

      if (sx < 0 || sx > maxX || sy < 0 || sy > maxY) {
        // Fill outside boundary with clean archival paper white
        out[idx] = 255;
        out[idx + 1] = 255;
        out[idx + 2] = 255;
        out[idx + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      out[idx] =
        srcData[i00] * w00 +
        srcData[i10] * w10 +
        srcData[i01] * w01 +
        srcData[i11] * w11;
      out[idx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      out[idx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      out[idx + 3] = 255;
    }
  }

  return { width: dstW, height: dstH, data: out };
}

/** Rotate an RGBA image in 90-degree increments (clockwise). */
export function rotateImage90(src: RGBAImage, stepsClockwise = 1): RGBAImage {
  const norm = ((stepsClockwise % 4) + 4) % 4;
  if (norm === 0) {
    return {
      width: src.width,
      height: src.height,
      data: new Uint8ClampedArray(src.data)
    };
  }

  const dstW = norm % 2 === 1 ? src.height : src.width;
  const dstH = norm % 2 === 1 ? src.width : src.height;
  const out = new Uint8ClampedArray(dstW * dstH * 4);

  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      let dx: number;
      let dy: number;
      if (norm === 1) {
        dx = src.height - 1 - y;
        dy = x;
      } else if (norm === 2) {
        dx = src.width - 1 - x;
        dy = src.height - 1 - y;
      } else {
        dx = y;
        dy = src.width - 1 - x;
      }
      const si = (y * src.width + x) * 4;
      const di = (dy * dstW + dx) * 4;
      out[di] = src.data[si];
      out[di + 1] = src.data[si + 1];
      out[di + 2] = src.data[si + 2];
      out[di + 3] = src.data[si + 3];
    }
  }

  return { width: dstW, height: dstH, data: out };
}

/**
 * Auto-detect a bright paper sheet quad sitting on a darker desk background.
 * Uses corner-projection extrema on downsampled bright-paper mask; falls back
 * gracefully to clean inset quad if paper fills the entire frame.
 */
export function detectDocumentQuad(src: RGBAImage): QuadPoints {
  const { width, height, data } = src;
  const scale = Math.max(1, Math.floor(Math.max(width, height) / 240));
  const sw = Math.max(16, Math.floor(width / scale));
  const sh = Math.max(16, Math.floor(height / scale));

  // Estimate border darkness vs interior brightness
  let borderSum = 0;
  let borderCount = 0;
  let centerSum = 0;
  let centerCount = 0;

  const lums = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    const sy = Math.min(height - 1, y * scale);
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(width - 1, x * scale);
      const i = (sy * width + sx) * 4;
      const l = rgbLuminance(data[i], data[i + 1], data[i + 2]);
      lums[y * sw + x] = l;
      if (x < 3 || x >= sw - 3 || y < 3 || y >= sh - 3) {
        borderSum += l;
        borderCount++;
      } else if (x > sw * 0.25 && x < sw * 0.75 && y > sh * 0.25 && y < sh * 0.75) {
        centerSum += l;
        centerCount++;
      }
    }
  }

  const borderMean = borderSum / Math.max(1, borderCount);
  const centerMean = centerSum / Math.max(1, centerCount);

  // If image has no visible darker desk surround, return clean full frame
  if (centerMean - borderMean < 22) {
    return [
      { x: 0, y: 0 },
      { x: width - 1, y: 0 },
      { x: width - 1, y: height - 1 },
      { x: 0, y: height - 1 }
    ];
  }

  const threshold = borderMean + (centerMean - borderMean) * 0.42;

  let tlScore = Infinity;
  let trScore = -Infinity;
  let brScore = -Infinity;
  let blScore = Infinity;
  let tl: Point2D = { x: 0, y: 0 };
  let tr: Point2D = { x: width - 1, y: 0 };
  let br: Point2D = { x: width - 1, y: height - 1 };
  let bl: Point2D = { x: 0, y: height - 1 };
  let paperPixels = 0;

  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const idx = y * sw + x;
      if (lums[idx] < threshold) continue;
      // Require 3x3 neighborhood support to reject isolated noise specks
      let brightNeighbors = 0;
      if (lums[idx - 1] >= threshold) brightNeighbors++;
      if (lums[idx + 1] >= threshold) brightNeighbors++;
      if (lums[idx - sw] >= threshold) brightNeighbors++;
      if (lums[idx + sw] >= threshold) brightNeighbors++;
      if (brightNeighbors < 2) continue;

      paperPixels++;
      const sum = x + y;
      const diff = x - y;
      if (sum < tlScore) {
        tlScore = sum;
        tl = { x: Math.round(x * scale), y: Math.round(y * scale) };
      }
      if (diff > trScore) {
        trScore = diff;
        tr = { x: Math.round(x * scale), y: Math.round(y * scale) };
      }
      if (sum > brScore) {
        brScore = sum;
        br = { x: Math.round(x * scale), y: Math.round(y * scale) };
      }
      if (diff < blScore) {
        blScore = diff;
        bl = { x: Math.round(x * scale), y: Math.round(y * scale) };
      }
    }
  }

  if (paperPixels < sw * sh * 0.15) {
    return [
      { x: 0, y: 0 },
      { x: width - 1, y: 0 },
      { x: width - 1, y: height - 1 },
      { x: 0, y: height - 1 }
    ];
  }

  return [tl, tr, br, bl];
}
