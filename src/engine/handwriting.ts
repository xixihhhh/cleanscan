import {
  BrushStroke,
  RGBAImage,
  SealRegion,
  clamp01,
  clampByte
} from './types.js';
import {
  blueInkWeight,
  isRedSealCandidate,
  redInkWeight,
  rgbChroma,
  rgbLuminance
} from './color.js';

export interface HandwritingEraseOptions {
  eraseBlue: boolean;
  blueSensitivity: number;
  eraseRed: boolean;
  redSensitivity: number;
  protectRedSeal: boolean;
  sealBoost: number;
  erasePencil: boolean;
  pencilCutoff: number;
  inkThreshold: number;
  crispness: number;
  monochrome: boolean;
  brushStrokes?: BrushStroke[];
}

export interface HandwritingEraseResult {
  image: RGBAImage;
  erasedBluePixels: number;
  erasedRedPixels: number;
  erasedPencilPixels: number;
  protectedSealPixels: number;
  sealRegions: SealRegion[];
}

/**
 * Automatically detect red official seals (circular/oval vermilion stamps)
 * vs thin red handwritten grading marks (checkmarks, scores, underlines).
 *
 * Uses downsampled morphological closing + connected component analysis +
 * 4-quadrant circular balance + outer-ring density scoring.
 */
export function detectRedOfficialSeals(
  img: RGBAImage
): { mask: Uint8Array; regions: SealRegion[] } {
  const { width, height, data } = img;
  const mask = new Uint8Array(width * height);

  // Downsample into grid cells (~4px) to connect seal ring, star, and curved characters
  const cell = Math.max(2, Math.min(6, Math.round(Math.min(width, height) / 220)));
  const gw = Math.ceil(width / cell);
  const gh = Math.ceil(height / cell);
  const grid = new Uint8Array(gw * gh);
  const cellCounts = new Uint16Array(gw * gh);

  for (let y = 0; y < height; y++) {
    const gy = (y / cell) | 0;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      if (isRedSealCandidate(data[i], data[i + 1], data[i + 2])) {
        const gi = gy * gw + ((x / cell) | 0);
        grid[gi] = 1;
        cellCounts[gi]++;
      }
    }
  }

  // Dilate grid by 2 cells so ring + inner star + circular characters fuse into one stamp component
  const dilated = new Uint8Array(gw * gh);
  const bridge = 2;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      if (!grid[gy * gw + gx]) continue;
      const y0 = Math.max(0, gy - bridge);
      const y1 = Math.min(gh - 1, gy + bridge);
      const x0 = Math.max(0, gx - bridge);
      const x1 = Math.min(gw - 1, gx + bridge);
      for (let ny = y0; ny <= y1; ny++) {
        const nrow = ny * gw;
        for (let nx = x0; nx <= x1; nx++) {
          dilated[nrow + nx] = 1;
        }
      }
    }
  }

  // Connected components via BFS on dilated grid
  const visited = new Uint8Array(gw * gh);
  const queue = new Int32Array(gw * gh);
  const regions: SealRegion[] = [];
  const minSpanPx = Math.max(36, Math.round(Math.min(width, height) * 0.055));

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (!dilated[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minGx = gx;
      let maxGx = gx;
      let minGy = gy;
      let maxGy = gy;
      const redCells: number[] = [];
      let totalRedPixels = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % gw;
        const cy = (cur / gw) | 0;

        if (grid[cur]) {
          redCells.push(cur);
          totalRedPixels += cellCounts[cur];
          if (cx < minGx) minGx = cx;
          if (cx > maxGx) maxGx = cx;
          if (cy < minGy) minGy = cy;
          if (cy > maxGy) maxGy = cy;
        }

        // 4-neighbor flood fill
        if (cx > 0 && dilated[cur - 1] && !visited[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx + 1 < gw && dilated[cur + 1] && !visited[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 0 && dilated[cur - gw] && !visited[cur - gw]) {
          visited[cur - gw] = 1;
          queue[tail++] = cur - gw;
        }
        if (cy + 1 < gh && dilated[cur + gw] && !visited[cur + gw]) {
          visited[cur + gw] = 1;
          queue[tail++] = cur + gw;
        }
      }

      if (redCells.length < 12) continue;

      const pxX = minGx * cell;
      const pxY = minGy * cell;
      const pxW = Math.min(width - pxX, (maxGx - minGx + 1) * cell);
      const pxH = Math.min(height - pxY, (maxGy - minGy + 1) * cell);

      // Official seals are compact (circular or oval), never tiny ticks or long thin underlines
      if (pxW < minSpanPx || pxH < minSpanPx) continue;
      if (pxW > width * 0.55 || pxH > height * 0.55) continue;

      const aspect = Math.min(pxW, pxH) / Math.max(pxW, pxH);
      if (aspect < 0.52) continue;

      const bboxArea = pxW * pxH;
      const fillRatio = totalRedPixels / Math.max(1, bboxArea);
      if (fillRatio < 0.08 || totalRedPixels < 220) continue;

      // 4-quadrant balance & outer elliptical ring test
      const midX = (minGx + maxGx) * 0.5;
      const midY = (minGy + maxGy) * 0.5;
      const halfW = Math.max(1, (maxGx - minGx) * 0.5);
      const halfH = Math.max(1, (maxGy - minGy) * 0.5);
      const quads = [0, 0, 0, 0];
      let ringCells = 0;
      const angleBins = new Uint8Array(12); // 12 angular sectors of 30 degrees

      for (const cIdx of redCells) {
        const cx = cIdx % gw;
        const cy = (cIdx / gw) | 0;
        const q = (cy >= midY ? 2 : 0) + (cx >= midX ? 1 : 0);
        quads[q] += cellCounts[cIdx];

        const nx = (cx - midX) / halfW;
        const ny = (cy - midY) / halfH;
        const rNorm = Math.hypot(nx, ny);
        if (rNorm >= 0.62 && rNorm <= 1.18) {
          ringCells++;
          const ang = Math.atan2(ny, nx); // -PI..PI
          const bin = Math.min(11, Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 12));
          angleBins[bin] = 1;
        }
      }

      const maxQ = Math.max(...quads);
      const minQ = Math.min(...quads);
      const quadrantBalance = maxQ > 0 ? minQ / maxQ : 0;
      let coveredSectors = 0;
      for (let b = 0; b < 12; b++) coveredSectors += angleBins[b];
      const ringScore = coveredSectors / 12;

      // Official round/oval seal: strong 4-quadrant symmetry AND closed perimeter ring (>=9 of 12 sectors).
      // This reliably rejects symmetric teacher "X" marks (which only cover ~4-5 corner sectors).
      const isSeal =
        quadrantBalance >= 0.24 &&
        ringScore >= 0.72 &&
        ringCells / Math.max(1, redCells.length) >= 0.22;

      if (!isSeal) continue;

      regions.push({
        x: pxX,
        y: pxY,
        width: pxW,
        height: pxH,
        pixelCount: totalRedPixels,
        quadrantBalance,
        ringScore
      });

      // Mark elliptical seal area (with small 6px margin) in full-resolution protection mask
      const cxPx = pxX + pxW * 0.5;
      const cyPx = pxY + pxH * 0.5;
      const rxPx = pxW * 0.54 + 6;
      const ryPx = pxH * 0.54 + 6;
      const xStart = Math.max(0, Math.floor(cxPx - rxPx));
      const xEnd = Math.min(width - 1, Math.ceil(cxPx + rxPx));
      const yStart = Math.max(0, Math.floor(cyPx - ryPx));
      const yEnd = Math.min(height - 1, Math.ceil(cyPx + ryPx));

      for (let y = yStart; y <= yEnd; y++) {
        const dy = (y - cyPx) / ryPx;
        const dy2 = dy * dy;
        const row = y * width;
        for (let x = xStart; x <= xEnd; x++) {
          const dx = (x - cxPx) / rxPx;
          if (dx * dx + dy2 <= 1.0) {
            mask[row + x] = 1;
          }
        }
      }
    }
  }

  return { mask, regions };
}

/**
 * Rasterize manual user brush strokes into 3 binary pixel masks:
 * sealKeepMask, manualEraseMask, manualRestoreMask.
 */
function rasterizeBrushMasks(
  width: number,
  height: number,
  strokes?: BrushStroke[]
): {
  sealKeep: Uint8Array | null;
  manualErase: Uint8Array | null;
  manualRestore: Uint8Array | null;
} {
  if (!strokes || strokes.length === 0) {
    return { sealKeep: null, manualErase: null, manualRestore: null };
  }

  let sealKeep: Uint8Array | null = null;
  let manualErase: Uint8Array | null = null;
  let manualRestore: Uint8Array | null = null;

  const paintCircle = (target: Uint8Array, cx: number, cy: number, r: number) => {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(height - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;
      const row = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dy2 <= r2) {
          target[row + x] = 1;
        }
      }
    }
  };

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    let target: Uint8Array;
    if (stroke.mode === 'seal-keep') {
      sealKeep ??= new Uint8Array(width * height);
      target = sealKeep;
    } else if (stroke.mode === 'erase') {
      manualErase ??= new Uint8Array(width * height);
      target = manualErase;
    } else {
      manualRestore ??= new Uint8Array(width * height);
      target = manualRestore;
    }

    const rPx = Math.max(3, stroke.radius * width);
    const stepPx = Math.max(1, rPx * 0.45);

    for (let i = 0; i < stroke.points.length; i++) {
      const p1 = stroke.points[i];
      const x1 = p1.x * width;
      const y1 = p1.y * height;
      paintCircle(target, x1, y1, rPx);

      if (i > 0) {
        const p0 = stroke.points[i - 1];
        const x0 = p0.x * width;
        const y0 = p0.y * height;
        const d = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.ceil(d / stepPx);
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          paintCircle(target, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rPx);
        }
      }
    }
  }

  return { sealKeep, manualErase, manualRestore };
}

/**
 * Build a 2px dilated mask around core dark printed black text so that
 * anti-aliased edges of black typography are never eroded by pencil erasure.
 */
function buildBlackPrintHaloMask(
  img: RGBAImage,
  inkThreshold: number
): Uint8Array {
  const { width, height, data } = img;
  const core = new Uint8Array(width * height);
  const coreLumLimit = Math.max(40, inkThreshold * 0.78);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = (row + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const chroma = rgbChroma(r, g, b);
      const lum = rgbLuminance(r, g, b);
      if (chroma <= 28 && lum <= coreLumLimit) {
        core[row + x] = 1;
      }
    }
  }

  // Dilate 2px horizontally & vertically
  const tmp = new Uint8Array(width * height);
  const halo = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (
        core[row + x] ||
        (x > 0 && core[row + x - 1]) ||
        (x > 1 && core[row + x - 2]) ||
        (x + 1 < width && core[row + x + 1]) ||
        (x + 2 < width && core[row + x + 2])
      ) {
        tmp[row + x] = 1;
      }
    }
  }

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (
        tmp[row + x] ||
        (y > 0 && tmp[row - width + x]) ||
        (y > 1 && tmp[row - 2 * width + x]) ||
        (y + 1 < height && tmp[row + width + x]) ||
        (y + 2 < height && tmp[row + 2 * width + x])
      ) {
        halo[row + x] = 1;
      }
    }
  }

  return halo;
}

/**
 * Color-space handwriting eraser with black printed text preservation,
 * automatic Red Official Seal Protection, and manual brush mask support.
 */
export function eraseHandwriting(
  normalized: RGBAImage,
  originalRef: RGBAImage,
  options: HandwritingEraseOptions
): HandwritingEraseResult {
  const { width, height, data } = normalized;
  const out = new Uint8ClampedArray(width * height * 4);

  const sealDetection = options.protectRedSeal
    ? detectRedOfficialSeals(normalized)
    : { mask: new Uint8Array(width * height), regions: [] as SealRegion[] };

  const brushes = rasterizeBrushMasks(width, height, options.brushStrokes);
  const printHalo = options.erasePencil
    ? buildBlackPrintHaloMask(normalized, options.inkThreshold)
    : null;

  let erasedBluePixels = 0;
  let erasedRedPixels = 0;
  let erasedPencilPixels = 0;
  let protectedSealPixels = 0;

  const crisp = clamp01(options.crispness);
  const sealBoost = clamp01(options.sealBoost);
  const inkThr = Math.max(60, Math.min(210, options.inkThreshold));
  const pencilCut = Math.max(95, Math.min(238, options.pencilCutoff));

  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Manual restore brush wins: restore clean normalized/original pixels untouched
    if (brushes.manualRestore && brushes.manualRestore[p]) {
      out[i] = originalRef.data[i];
      out[i + 1] = originalRef.data[i + 1];
      out[i + 2] = originalRef.data[i + 2];
      out[i + 3] = 255;
      continue;
    }

    // Manual erase brush: instant pure archival paper white
    if (brushes.manualErase && brushes.manualErase[p]) {
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = 255;
      continue;
    }

    const lum = rgbLuminance(r, g, b);
    const chroma = rgbChroma(r, g, b);
    const isCoreBlackPrint = chroma <= 26 && lum <= inkThr * 0.76;

    const autoSealMask = sealDetection.mask[p] === 1;
    const manualProtectMask = brushes.sealKeep !== null && brushes.sealKeep[p] === 1;
    const inSealMask = autoSealMask || manualProtectMask;

    let eraseAlpha = 0;
    let isProtectedSealPixel = false;
    let isManuallyProtectedInk = false;

    // 1. Check Red Official Seal & Manual Protect Seal/Text Brush BEFORE ink erasure
    const redW = redInkWeight(r, g, b, options.redSensitivity);
    if (inSealMask && redW > 0.14) {
      isProtectedSealPixel = true;
      protectedSealPixels++;
      // Subtle archival vermilion enhancement for crisp stamped seal
      if (sealBoost > 0.01) {
        r = clampByte(r + (225 - r) * sealBoost * 0.35);
        g = clampByte(g * (1 - sealBoost * 0.28));
        b = clampByte(b * (1 - sealBoost * 0.28));
      }
    } else if (manualProtectMask) {
      // Protect Seal/Text brush locks non-red signatures, diagrams, and faded print from erasure
      isManuallyProtectedInk = true;
    }

    // 2. Blue pen erasure
    if (!isProtectedSealPixel && !isManuallyProtectedInk && !isCoreBlackPrint && options.eraseBlue) {
      const bw = blueInkWeight(r, g, b, options.blueSensitivity);
      if (bw > 0.08) {
        eraseAlpha = Math.max(eraseAlpha, bw);
        if (bw > 0.25) erasedBluePixels++;
      }
    }

    // 3. Red pen / teacher grading erasure (skipping protected official seals & manual protect!)
    if (!isProtectedSealPixel && !isManuallyProtectedInk && !isCoreBlackPrint && options.eraseRed) {
      if (redW > 0.08) {
        eraseAlpha = Math.max(eraseAlpha, redW);
        if (redW > 0.25) erasedRedPixels++;
      }
    }

    // 4. Pencil / light-stroke gray handwriting erasure (outside core printed text halo & manual protect)
    if (
      !isProtectedSealPixel &&
      !isManuallyProtectedInk &&
      options.erasePencil &&
      printHalo !== null &&
      printHalo[p] === 0 &&
      chroma <= 24 &&
      lum > inkThr * 0.72 &&
      lum < 248
    ) {
      // Smooth ramp starting above inkThr * 0.85 up to pencilCutoff
      if (lum >= pencilCut - 26) {
        const w = clamp01((lum - (pencilCut - 38)) / 36);
        if (w > eraseAlpha) {
          eraseAlpha = w;
          if (w > 0.35 && lum < 236) erasedPencilPixels++;
        }
      }
    }

    // Apply smooth erasure to crisp archival white
    if (eraseAlpha > 0) {
      const strong = eraseAlpha > 0.42 ? 1 : eraseAlpha / 0.42;
      r = r + (255 - r) * strong;
      g = g + (255 - g) * strong;
      b = b + (255 - b) * strong;
    }

    // Optional archival monochrome output (still preserves protected crimson seals!)
    if (options.monochrome && !isProtectedSealPixel) {
      const gray = rgbLuminance(r, g, b);
      r = gray;
      g = gray;
      b = gray;
    }

    // Print crispness enhancement on surviving printed text & paper background
    if (!isProtectedSealPixel && crisp > 0.01) {
      const curLum = rgbLuminance(r, g, b);
      if (curLum > 228) {
        // Push subtle residual paper dust cleanly to 255
        const t = clamp01(((curLum - 228) / 27) * (0.6 + 0.4 * crisp));
        r += (255 - r) * t;
        g += (255 - g) * t;
        b += (255 - b) * t;
      } else if (curLum < inkThr && rgbChroma(r, g, b) < 30) {
        // Deepen black printed ink cleanly for 300DPI readability
        const darken = 1 - crisp * 0.45 * (1 - curLum / inkThr);
        r *= darken;
        g *= darken;
        b *= darken;
      }
    }

    out[i] = clampByte(r);
    out[i + 1] = clampByte(g);
    out[i + 2] = clampByte(b);
    out[i + 3] = 255;
  }

  return {
    image: { width, height, data: out },
    erasedBluePixels,
    erasedRedPixels,
    erasedPencilPixels,
    protectedSealPixels,
    sealRegions: sealDetection.regions
  };
}
