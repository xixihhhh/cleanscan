import { Point2D, QuadPoints, RGBAImage } from './types.js';
import { rgbLuminance } from './color.js';

export type QuadDetectionMethod =
  | 'sobel-contour'
  | 'luminance-contour'
  | 'full-frame';

export interface QuadDetectOptions {
  /** Max dimension for downsampled CV analysis (default 260px) */
  maxAnalysisSize?: number;
  /** Minimum fraction of image area a valid document quad must occupy (default 0.14) */
  minAreaRatio?: number;
  /** Maximum fraction of image area before treating as full-frame (default 0.96) */
  maxAreaRatio?: number;
}

export interface QuadDetectionResult {
  quad: QuadPoints;
  /** Overall confidence score in [0..1] */
  confidence: number;
  /** Detection pipeline that produced the selected quad */
  method: QuadDetectionMethod;
  /** Fraction of total image area enclosed by the quad */
  areaRatio: number;
  /** Fraction of sampled quad perimeter pixels aligned with strong Sobel edges */
  edgeSupport: number;
}

export interface SobelEdgeMap {
  width: number;
  height: number;
  magnitude: Float32Array;
  gx: Float32Array;
  gy: Float32Array;
  maxMagnitude: number;
}

/** Full-frame identity quad covering the entire image. */
export function fullFrameQuad(width: number, height: number): QuadPoints {
  return [
    { x: 0, y: 0 },
    { x: Math.max(0, width - 1), y: 0 },
    { x: Math.max(0, width - 1), y: Math.max(0, height - 1) },
    { x: 0, y: Math.max(0, height - 1) }
  ];
}

/** 3x3 separable-equivalent Gaussian blur [1 2 1; 2 4 2; 1 2 1] / 16. */
export function gaussianBlur3x3(
  channel: Float32Array,
  width: number,
  height: number
): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y2 = y + 1 < height ? y + 1 : height - 1;
    const r0 = y0 * width;
    const r1 = y * width;
    const r2 = y2 * width;
    for (let x = 0; x < width; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x2 = x + 1 < width ? x + 1 : width - 1;
      out[r1 + x] =
        (channel[r0 + x0] +
          2 * channel[r0 + x] +
          channel[r0 + x2] +
          2 * channel[r1 + x0] +
          4 * channel[r1 + x] +
          2 * channel[r1 + x2] +
          channel[r2 + x0] +
          2 * channel[r2 + x] +
          channel[r2 + x2]) *
        0.0625;
    }
  }
  return out;
}

/** Compute 3x3 Sobel gradients (Gx, Gy) and gradient magnitude on a single channel. */
export function computeSobelEdges(
  gray: Float32Array,
  width: number,
  height: number
): SobelEdgeMap {
  const blurred = gaussianBlur3x3(gray, width, height);
  const gx = new Float32Array(width * height);
  const gy = new Float32Array(width * height);
  const magnitude = new Float32Array(width * height);
  let maxMagnitude = 0;

  for (let y = 1; y < height - 1; y++) {
    const r0 = (y - 1) * width;
    const r1 = y * width;
    const r2 = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const tl = blurred[r0 + x - 1];
      const tc = blurred[r0 + x];
      const tr = blurred[r0 + x + 1];
      const ml = blurred[r1 + x - 1];
      const mr = blurred[r1 + x + 1];
      const bl = blurred[r2 + x - 1];
      const bc = blurred[r2 + x];
      const br = blurred[r2 + x + 1];

      const sx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const sy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(sx, sy);

      const idx = r1 + x;
      gx[idx] = sx;
      gy[idx] = sy;
      magnitude[idx] = mag;
      if (mag > maxMagnitude) maxMagnitude = mag;
    }
  }

  return { width, height, magnitude, gx, gy, maxMagnitude };
}

/** Compute multi-channel Sobel edge map (max over R, G, B, Luminance) to catch isoluminant colored desks. */
function computeMultiChannelSobel(
  src: RGBAImage,
  sw: number,
  sh: number
): { lum: Float32Array; sobel: SobelEdgeMap } {
  const { width, height, data } = src;
  const rCh = new Float32Array(sw * sh);
  const gCh = new Float32Array(sw * sh);
  const bCh = new Float32Array(sw * sh);
  const lum = new Float32Array(sw * sh);

  const scaleX = width / sw;
  const scaleY = height / sh;

  for (let y = 0; y < sh; y++) {
    const sy = Math.min(height - 1, Math.floor((y + 0.5) * scaleY));
    const rowOut = y * sw;
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * scaleX));
      const i = (sy * width + sx) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const idx = rowOut + x;
      rCh[idx] = r;
      gCh[idx] = g;
      bCh[idx] = b;
      lum[idx] = rgbLuminance(r, g, b);
    }
  }

  const sLum = computeSobelEdges(lum, sw, sh);
  const sR = computeSobelEdges(rCh, sw, sh);
  const sG = computeSobelEdges(gCh, sw, sh);
  const sB = computeSobelEdges(bCh, sw, sh);

  const magnitude = new Float32Array(sw * sh);
  const gx = new Float32Array(sw * sh);
  const gy = new Float32Array(sw * sh);
  let maxMagnitude = 0;

  for (let i = 0; i < sw * sh; i++) {
    let bestMag = sLum.magnitude[i];
    let bestGx = sLum.gx[i];
    let bestGy = sLum.gy[i];

    if (sR.magnitude[i] > bestMag) {
      bestMag = sR.magnitude[i];
      bestGx = sR.gx[i];
      bestGy = sR.gy[i];
    }
    if (sG.magnitude[i] > bestMag) {
      bestMag = sG.magnitude[i];
      bestGx = sG.gx[i];
      bestGy = sG.gy[i];
    }
    if (sB.magnitude[i] > bestMag) {
      bestMag = sB.magnitude[i];
      bestGx = sB.gx[i];
      bestGy = sB.gy[i];
    }

    magnitude[i] = bestMag;
    gx[i] = bestGx;
    gy[i] = bestGy;
    if (bestMag > maxMagnitude) maxMagnitude = bestMag;
  }

  return {
    lum,
    sobel: { width: sw, height: sh, magnitude, gx, gy, maxMagnitude }
  };
}

function cross(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain 2D convex hull (counter-clockwise, no duplicate endpoints). */
export function convexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Unsigned area of a simple polygon using the Shoelace formula. */
export function polygonArea(points: Point2D[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

/** Order 4 arbitrary corner points canonically as [TL, TR, BR, BL] (clockwise in screen coordinates). */
export function orderQuadCorners(points: Point2D[]): QuadPoints {
  if (points.length !== 4) {
    throw new Error(`orderQuadCorners requires exactly 4 points, got ${points.length}`);
  }
  // Sort around centroid by screen angle (-PI..PI), then rotate so Top-Left (min x+y) is index 0
  const cx = (points[0].x + points[1].x + points[2].x + points[3].x) * 0.25;
  const cy = (points[0].y + points[1].y + points[2].y + points[3].y) * 0.25;

  // In screen coords (x right, y down), increasing atan2(y-cy, x-cx) goes clockwise
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  // Rotate so the vertex minimizing (x + y) is TL (index 0)
  let tlIdx = 0;
  let bestSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = sorted[i].x + sorted[i].y;
    if (s < bestSum) {
      bestSum = s;
      tlIdx = i;
    }
  }

  return [
    { ...sorted[tlIdx] },
    { ...sorted[(tlIdx + 1) % 4] },
    { ...sorted[(tlIdx + 2) % 4] },
    { ...sorted[(tlIdx + 3) % 4] }
  ];
}

/** Verify a quadrilateral is strictly convex and non-self-intersecting. */
export function isConvexQuad(quad: QuadPoints): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const z = cross(a, b, c);
    if (Math.abs(z) < 1e-4) return false;
    const s = z > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function triangleArea2(a: Point2D, b: Point2D, c: Point2D): number {
  return Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
}

/**
 * Exact O(k^2) maximum-area inscribed convex quadrilateral on a convex hull.
 * Recovers exact 4 corners of any tilted or perspective-foreshortened document contour.
 */
export function approximateQuadFromHull(hull: Point2D[]): QuadPoints | null {
  const k = hull.length;
  if (k < 4) return null;
  if (k === 4) return orderQuadCorners(hull);

  let bestArea2 = -1;
  let best: [Point2D, Point2D, Point2D, Point2D] | null = null;

  for (let a = 0; a < k; a++) {
    let b = (a + 1) % k;
    let d = (a + 3) % k;
    for (let c = a + 2; c < a + k - 1; c++) {
      const ci = c % k;
      // Advance b within (a..c) to maximize area(a, b, c)
      while ((b + 1) % k !== ci) {
        const nextB = (b + 1) % k;
        if (triangleArea2(hull[a], hull[nextB], hull[ci]) >= triangleArea2(hull[a], hull[b], hull[ci])) {
          b = nextB;
        } else {
          break;
        }
      }
      // Ensure d is strictly after ci in cyclic order
      if (d === ci) d = (ci + 1) % k;
      while ((d + 1) % k !== a) {
        const nextD = (d + 1) % k;
        if (triangleArea2(hull[ci], hull[nextD], hull[a]) >= triangleArea2(hull[ci], hull[d], hull[a])) {
          d = nextD;
        } else {
          break;
        }
      }

      const area2 =
        triangleArea2(hull[a], hull[b], hull[ci]) +
        triangleArea2(hull[ci], hull[d], hull[a]);
      if (area2 > bestArea2) {
        bestArea2 = area2;
        best = [hull[a], hull[b], hull[ci], hull[d]];
      }
    }
  }

  return best ? orderQuadCorners(best) : null;
}

/** Measure how strongly a candidate quad's 4 edges sit on high Sobel gradient ridges. */
function measureQuadEdgeSupport(
  quad: QuadPoints,
  sobel: SobelEdgeMap,
  edgeThreshold: number
): number {
  const { width, height, magnitude, gx, gy } = sobel;
  let totalSamples = 0;
  let supportedSamples = 0;

  for (let e = 0; e < 4; e++) {
    const p0 = quad[e];
    const p1 = quad[(e + 1) % 4];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) return 0;

    // Unit edge normal
    const nx = -dy / len;
    const ny = dx / len;
    const steps = Math.max(12, Math.min(48, Math.round(len * 0.5)));

    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = p0.x + dx * t;
      const py = p0.y + dy * t;
      totalSamples++;

      // Search a small +-2px perpendicular band for matching Sobel ridge
      let bestSupport = 0;
      for (let off = -2; off <= 2; off++) {
        const sx = Math.round(px + nx * off);
        const sy = Math.round(py + ny * off);
        if (sx < 1 || sx >= width - 1 || sy < 1 || sy >= height - 1) continue;
        const idx = sy * width + sx;
        const mag = magnitude[idx];
        if (mag >= edgeThreshold) {
          // Check gradient direction alignment with edge normal
          const align = Math.abs((gx[idx] * nx + gy[idx] * ny) / (mag + 1e-6));
          if (align >= 0.45) {
            bestSupport = Math.max(bestSupport, align);
          }
        }
      }
      if (bestSupport > 0) supportedSamples += bestSupport;
    }
  }

  return totalSamples > 0 ? Math.min(1, supportedSamples / totalSamples) : 0;
}

/** Compute percentile value of non-zero entries in a Float32Array. */
function computeEdgeThreshold(magnitude: Float32Array, width: number, height: number): number {
  const hist = new Uint32Array(256);
  let total = 0;
  let maxVal = 0;
  for (let y = 2; y < height - 2; y++) {
    const row = y * width;
    for (let x = 2; x < width - 2; x++) {
      const v = magnitude[row + x];
      if (v > maxVal) maxVal = v;
    }
  }
  if (maxVal < 16) return 999;

  const inv = 255 / maxVal;
  for (let y = 2; y < height - 2; y++) {
    const row = y * width;
    for (let x = 2; x < width - 2; x++) {
      const bin = Math.min(255, Math.floor(magnitude[row + x] * inv));
      hist[bin]++;
      total++;
    }
  }

  // Pick 90th percentile gradient magnitude, floored at 36 to ignore soft shadow drift
  const target = Math.floor(total * 0.9);
  let acc = 0;
  let pBin = 200;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= target) {
      pBin = b;
      break;
    }
  }
  return Math.max(36, (pBin / 255) * maxVal * 0.72);
}

/** Extract best quad candidate from Sobel gradient connected components. */
function detectQuadFromSobelComponents(
  sobel: SobelEdgeMap,
  edgeThreshold: number,
  minAreaRatio: number,
  maxAreaRatio: number
): { quad: QuadPoints; areaRatio: number; edgeSupport: number } | null {
  const { width, height, magnitude } = sobel;
  const totalArea = width * height;

  // Build binary edge map (excluding 1px frame border)
  const edges = new Uint8Array(width * height);
  for (let y = 2; y < height - 2; y++) {
    const row = y * width;
    for (let x = 2; x < width - 2; x++) {
      if (magnitude[row + x] >= edgeThreshold) {
        edges[row + x] = 1;
      }
    }
  }

  // Dilate 1px (8-neighbor) to bridge small corner gaps along document borders
  const bridged = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      if (!edges[row + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const nr = (y + dy) * width;
        for (let dx = -1; dx <= 1; dx++) {
          bridged[nr + x + dx] = 1;
        }
      }
    }
  }

  // Connected components BFS on bridged edges; evaluate largest outer components
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let bestCandidate: { quad: QuadPoints; areaRatio: number; edgeSupport: number; score: number } | null = null;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const start = y * width + x;
      if (!bridged[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      const pts: Point2D[] = [];
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur / width) | 0;

        if (edges[cur]) {
          pts.push({ x: cx, y: cy });
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
        }

        if (cx > 1 && bridged[cur - 1] && !visited[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx + 1 < width - 1 && bridged[cur + 1] && !visited[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 1 && bridged[cur - width] && !visited[cur - width]) {
          visited[cur - width] = 1;
          queue[tail++] = cur - width;
        }
        if (cy + 1 < height - 1 && bridged[cur + width] && !visited[cur + width]) {
          visited[cur + width] = 1;
          queue[tail++] = cur + width;
        }
      }

      const bboxArea = (maxX - minX) * (maxY - minY);
      if (pts.length < 40 || bboxArea < totalArea * minAreaRatio) continue;

      const hull = convexHull(pts);
      const quad = approximateQuadFromHull(hull);
      if (!quad || !isConvexQuad(quad)) continue;

      const area = polygonArea(quad);
      const areaRatio = area / totalArea;
      if (areaRatio < minAreaRatio || areaRatio > maxAreaRatio) continue;

      // Reject quads hugging all 4 image margins (no desk visible)
      const touchesAllBorders =
        quad[0].x <= 3 &&
        quad[0].y <= 3 &&
        quad[2].x >= width - 4 &&
        quad[2].y >= height - 4;
      if (touchesAllBorders) continue;

      const edgeSupport = measureQuadEdgeSupport(quad, sobel, edgeThreshold * 0.8);
      if (edgeSupport < 0.35) continue;

      const score = edgeSupport * 0.72 + Math.min(1, areaRatio / 0.75) * 0.28;
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { quad, areaRatio, edgeSupport, score };
      }
    }
  }

  return bestCandidate
    ? {
        quad: bestCandidate.quad,
        areaRatio: bestCandidate.areaRatio,
        edgeSupport: bestCandidate.edgeSupport
      }
    : null;
}

/** Extract best quad candidate from bright-paper vs darker-desk connected component contour. */
function detectQuadFromLuminanceContour(
  lum: Float32Array,
  sobel: SobelEdgeMap,
  edgeThreshold: number,
  minAreaRatio: number,
  maxAreaRatio: number
): { quad: QuadPoints; areaRatio: number; edgeSupport: number } | null {
  const { width, height } = sobel;
  const totalArea = width * height;

  let borderSum = 0;
  let borderCount = 0;
  let centerSum = 0;
  let centerCount = 0;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const l = lum[row + x];
      if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) {
        borderSum += l;
        borderCount++;
      } else if (x > width * 0.25 && x < width * 0.75 && y > height * 0.25 && y < height * 0.75) {
        centerSum += l;
        centerCount++;
      }
    }
  }

  const borderMean = borderSum / Math.max(1, borderCount);
  const centerMean = centerSum / Math.max(1, centerCount);
  if (centerMean - borderMean < 18) return null;

  const threshold = borderMean + (centerMean - borderMean) * 0.42;
  const mask = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      if (lum[idx] < threshold) continue;
      let n = 0;
      if (lum[idx - 1] >= threshold) n++;
      if (lum[idx + 1] >= threshold) n++;
      if (lum[idx - width] >= threshold) n++;
      if (lum[idx + width] >= threshold) n++;
      if (n >= 2) mask[idx] = 1;
    }
  }

  // Find largest bright-paper connected component and collect its boundary pixels
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let largestBoundary: Point2D[] = [];
  let largestCount = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const start = y * width + x;
      if (!mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      const boundary: Point2D[] = [];

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur / width) | 0;

        const isBoundary =
          cx <= 1 ||
          cx >= width - 2 ||
          cy <= 1 ||
          cy >= height - 2 ||
          !mask[cur - 1] ||
          !mask[cur + 1] ||
          !mask[cur - width] ||
          !mask[cur + width];
        if (isBoundary) boundary.push({ x: cx, y: cy });

        if (cx > 1 && mask[cur - 1] && !visited[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx + 1 < width - 1 && mask[cur + 1] && !visited[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 1 && mask[cur - width] && !visited[cur - width]) {
          visited[cur - width] = 1;
          queue[tail++] = cur - width;
        }
        if (cy + 1 < height - 1 && mask[cur + width] && !visited[cur + width]) {
          visited[cur + width] = 1;
          queue[tail++] = cur + width;
        }
      }

      if (tail > largestCount) {
        largestCount = tail;
        largestBoundary = boundary;
      }
    }
  }

  if (largestCount < totalArea * minAreaRatio || largestBoundary.length < 16) {
    return null;
  }

  const hull = convexHull(largestBoundary);
  const quad = approximateQuadFromHull(hull);
  if (!quad || !isConvexQuad(quad)) return null;

  const areaRatio = polygonArea(quad) / totalArea;
  if (areaRatio < minAreaRatio || areaRatio > maxAreaRatio) return null;

  const edgeSupport = measureQuadEdgeSupport(quad, sobel, Math.min(edgeThreshold * 0.7, 32));
  return { quad, areaRatio, edgeSupport };
}

/** Map a downsampled quad back to full-resolution pixel coordinates cleanly. */
function scaleQuadToSource(
  quad: QuadPoints,
  sw: number,
  sh: number,
  width: number,
  height: number
): QuadPoints {
  const sx = (width - 1) / Math.max(1, sw - 1);
  const sy = (height - 1) / Math.max(1, sh - 1);
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
  return [
    { x: clamp(quad[0].x * sx, width - 1), y: clamp(quad[0].y * sy, height - 1) },
    { x: clamp(quad[1].x * sx, width - 1), y: clamp(quad[1].y * sy, height - 1) },
    { x: clamp(quad[2].x * sx, width - 1), y: clamp(quad[2].y * sy, height - 1) },
    { x: clamp(quad[3].x * sx, width - 1), y: clamp(quad[3].y * sy, height - 1) }
  ];
}

/**
 * Automatic Document Quad Edge Detector (Sobel + Convex Hull Contour Finder).
 *
 * Combines multi-channel 3x3 Sobel gradient edge contour analysis with bright-paper
 * boundary hull extraction and exact O(k^2) max-area inscribed quadrilateral fitting.
 * Detects skewed or trapezoidal paper sheets on dark, wooden, or isoluminant colored desks,
 * falling back cleanly to full-frame when paper fills the viewport.
 */
export function detectDocumentQuadAdvanced(
  src: RGBAImage,
  options: QuadDetectOptions = {}
): QuadDetectionResult {
  const { width, height } = src;
  const maxSize = options.maxAnalysisSize ?? 260;
  const minAreaRatio = options.minAreaRatio ?? 0.14;
  const maxAreaRatio = options.maxAreaRatio ?? 0.96;

  if (width < 24 || height < 24) {
    return {
      quad: fullFrameQuad(width, height),
      confidence: 0,
      method: 'full-frame',
      areaRatio: 1,
      edgeSupport: 0
    };
  }

  const longest = Math.max(width, height);
  const scale = longest > maxSize ? longest / maxSize : 1;
  const sw = Math.max(24, Math.round(width / scale));
  const sh = Math.max(24, Math.round(height / scale));

  const { lum, sobel } = computeMultiChannelSobel(src, sw, sh);
  const edgeThreshold = computeEdgeThreshold(sobel.magnitude, sw, sh);

  const sobelCand =
    edgeThreshold < 900
      ? detectQuadFromSobelComponents(sobel, edgeThreshold, minAreaRatio, maxAreaRatio)
      : null;

  const lumCand = detectQuadFromLuminanceContour(
    lum,
    sobel,
    edgeThreshold,
    minAreaRatio,
    maxAreaRatio
  );

  // Pick highest-confidence valid quadrilateral
  let chosen: {
    quad: QuadPoints;
    areaRatio: number;
    edgeSupport: number;
    confidence: number;
    method: QuadDetectionMethod;
  } | null = null;

  if (sobelCand) {
    const conf = Math.min(
      0.99,
      sobelCand.edgeSupport * 0.78 + Math.min(1, sobelCand.areaRatio / 0.65) * 0.22
    );
    chosen = {
      ...sobelCand,
      confidence: conf,
      method: 'sobel-contour'
    };
  }

  if (lumCand) {
    const conf = Math.min(
      0.98,
      Math.max(0.45, lumCand.edgeSupport * 0.72 + Math.min(1, lumCand.areaRatio / 0.65) * 0.28)
    );
    if (!chosen || conf > chosen.confidence + 0.06) {
      chosen = {
        ...lumCand,
        confidence: conf,
        method: 'luminance-contour'
      };
    }
  }

  if (!chosen || chosen.confidence < 0.34) {
    return {
      quad: fullFrameQuad(width, height),
      confidence: 0,
      method: 'full-frame',
      areaRatio: 1,
      edgeSupport: 0
    };
  }

  return {
    quad: scaleQuadToSource(chosen.quad, sw, sh, width, height),
    confidence: Number(chosen.confidence.toFixed(3)),
    method: chosen.method,
    areaRatio: Number(chosen.areaRatio.toFixed(3)),
    edgeSupport: Number(chosen.edgeSupport.toFixed(3))
  };
}
