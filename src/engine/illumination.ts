import { RGBAImage, clamp01, clampByte } from './types.js';
import { paperWhiteness, rgbLuminance } from './color.js';

export interface IlluminationOptions {
  /** Blend strength [0..1], default 0.92 */
  strength: number;
  /** Paper white-point stretch [0..1], default 0.72 */
  paperWhiten: number;
  /** Downsample stride for background estimation (auto-selected if omitted) */
  scale?: number;
}

export interface IlluminationMetrics {
  meanPaperBrightness: number;
  uniformityScore: number; // 1 - (stdDev / mean), closer to 1.0 is more uniform
}

/**
 * Measure paper illumination uniformity across a grid of local bright 90th-percentile tiles.
 * Ignoring dark ink strokes gives an accurate read of shadows and lighting gradients.
 */
export function measureIlluminationUniformity(img: RGBAImage): IlluminationMetrics {
  const { width, height, data } = img;
  const cols = 6;
  const rows = 8;
  const tileW = Math.max(1, Math.floor(width / cols));
  const tileH = Math.max(1, Math.floor(height / rows));
  const tilePaperBrights: number[] = [];

  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const samples: number[] = [];
      const x0 = tx * tileW;
      const y0 = ty * tileH;
      const x1 = Math.min(width, x0 + tileW);
      const y1 = Math.min(height, y0 + tileH);
      const stepX = Math.max(1, Math.floor((x1 - x0) / 12));
      const stepY = Math.max(1, Math.floor((y1 - y0) / 12));

      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          const i = (y * width + x) * 4;
          samples.push(rgbLuminance(data[i], data[i + 1], data[i + 2]));
        }
      }

      if (samples.length === 0) continue;
      samples.sort((a, b) => a - b);
      // 85th percentile approximates local paper brightness (ignoring ink)
      const p85 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.85))];
      tilePaperBrights.push(p85);
    }
  }

  if (tilePaperBrights.length === 0) {
    return { meanPaperBrightness: 255, uniformityScore: 1 };
  }

  const mean =
    tilePaperBrights.reduce((acc, v) => acc + v, 0) / tilePaperBrights.length;
  let variance = 0;
  for (const v of tilePaperBrights) {
    const d = v - mean;
    variance += d * d;
  }
  const std = Math.sqrt(variance / tilePaperBrights.length);
  const uniformityScore = clamp01(1 - std / Math.max(1, mean));
  return {
    meanPaperBrightness: mean,
    uniformityScore
  };
}

/**
 * Separable 1D box blur on a Float32Array (in-place via scratch buffer).
 */
function separableBoxBlur(
  src: Float32Array,
  w: number,
  h: number,
  radius: number
): Float32Array {
  if (radius <= 0) return new Float32Array(src);
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const windowSize = radius * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      const cx = dx < 0 ? 0 : dx >= w ? w - 1 : dx;
      sum += src[row + cx];
    }
    tmp[row] = sum / windowSize;
    for (let x = 1; x < w; x++) {
      const addX = Math.min(w - 1, x + radius);
      const subX = Math.max(0, x - radius - 1);
      sum += src[row + addX] - src[row + subX];
      tmp[row + x] = sum / windowSize;
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const cy = dy < 0 ? 0 : dy >= h ? h - 1 : dy;
      sum += tmp[cy * w + x];
    }
    dst[x] = sum / windowSize;
    for (let y = 1; y < h; y++) {
      const addY = Math.min(h - 1, y + radius);
      const subY = Math.max(0, y - radius - 1);
      sum += tmp[addY * w + x] - tmp[subY * w + x];
      dst[y * w + x] = sum / windowSize;
    }
  }

  return dst;
}

/**
 * Multi-scale separable morphological background illumination estimator.
 * Picks pixels with highest paper whiteness (bright & low-chroma) so that
 * black text, blue handwriting, AND saturated red official seals never taint
 * the estimated paper lighting field.
 */
function estimateBackgroundField(
  img: RGBAImage,
  scale: number
): { sw: number; sh: number; bgR: Float32Array; bgG: Float32Array; bgB: Float32Array } {
  const { width, height, data } = img;
  const sw = Math.max(8, Math.ceil(width / scale));
  const sh = Math.max(8, Math.ceil(height / scale));

  // Step 1: Downsample by picking the whitest (most paper-like) pixel in each scale×scale cell
  const cellR = new Float32Array(sw * sh);
  const cellG = new Float32Array(sw * sh);
  const cellB = new Float32Array(sw * sh);
  const cellScore = new Float32Array(sw * sh);

  for (let sy = 0; sy < sh; sy++) {
    const y0 = sy * scale;
    const y1 = Math.min(height, y0 + scale);
    for (let sx = 0; sx < sw; sx++) {
      const x0 = sx * scale;
      const x1 = Math.min(width, x0 + scale);
      let bestScore = -1e9;
      let br = 255;
      let bg = 255;
      let bb = 255;

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const sc = paperWhiteness(r, g, b);
          if (sc > bestScore) {
            bestScore = sc;
            br = r;
            bg = g;
            bb = b;
          }
        }
      }

      const ci = sy * sw + sx;
      cellR[ci] = br;
      cellG[ci] = bg;
      cellB[ci] = bb;
      cellScore[ci] = bestScore;
    }
  }

  // Step 2: Separable morphological dilation maximizing paperWhiteness across text/seals
  const dilateRadius = Math.max(3, Math.min(18, Math.round(Math.min(sw, sh) * 0.045)));
  const hR = new Float32Array(sw * sh);
  const hG = new Float32Array(sw * sh);
  const hB = new Float32Array(sw * sh);
  const hScore = new Float32Array(sw * sh);

  // Horizontal max-whiteness pass
  for (let y = 0; y < sh; y++) {
    const row = y * sw;
    for (let x = 0; x < sw; x++) {
      const xMin = Math.max(0, x - dilateRadius);
      const xMax = Math.min(sw - 1, x + dilateRadius);
      let best = -1e9;
      let bestIdx = row + x;
      for (let kx = xMin; kx <= xMax; kx++) {
        const s = cellScore[row + kx];
        if (s > best) {
          best = s;
          bestIdx = row + kx;
        }
      }
      const di = row + x;
      hR[di] = cellR[bestIdx];
      hG[di] = cellG[bestIdx];
      hB[di] = cellB[bestIdx];
      hScore[di] = best;
    }
  }

  // Vertical max-whiteness pass
  let bgR: Float32Array = new Float32Array(sw * sh);
  let bgG: Float32Array = new Float32Array(sw * sh);
  let bgB: Float32Array = new Float32Array(sw * sh);

  for (let y = 0; y < sh; y++) {
    const yMin = Math.max(0, y - dilateRadius);
    const yMax = Math.min(sh - 1, y + dilateRadius);
    for (let x = 0; x < sw; x++) {
      let best = -1e9;
      let bestIdx = y * sw + x;
      for (let ky = yMin; ky <= yMax; ky++) {
        const idx = ky * sw + x;
        const s = hScore[idx];
        if (s > best) {
          best = s;
          bestIdx = idx;
        }
      }
      const di = y * sw + x;
      bgR[di] = hR[bestIdx];
      bgG[di] = hG[bestIdx];
      bgB[di] = hB[bestIdx];
    }
  }

  // Step 3: Two-pass separable box blur for smooth, halo-free illumination surface
  const blurRadius = Math.max(2, Math.round(dilateRadius * 0.7));
  bgR = separableBoxBlur(separableBoxBlur(bgR, sw, sh, blurRadius), sw, sh, blurRadius);
  bgG = separableBoxBlur(separableBoxBlur(bgG, sw, sh, blurRadius), sw, sh, blurRadius);
  bgB = separableBoxBlur(separableBoxBlur(bgB, sw, sh, blurRadius), sw, sh, blurRadius);

  return { sw, sh, bgR, bgG, bgB };
}

/**
 * Remove phone shadows, desk lamp gradients, and yellow paper cast via
 * division normalization `out = clamp(255 * src / localPaperBg)` plus
 * adaptive white-point paper whitening.
 */
export function removeShadowsAndNormalize(
  src: RGBAImage,
  options: IlluminationOptions
): RGBAImage {
  const strength = clamp01(options.strength);
  const paperWhiten = clamp01(options.paperWhiten);

  if (strength <= 0.001 && paperWhiten <= 0.001) {
    return {
      width: src.width,
      height: src.height,
      data: new Uint8ClampedArray(src.data)
    };
  }

  const { width, height, data } = src;
  const autoScale = Math.max(2, Math.min(8, Math.round(Math.max(width, height) / 260)));
  const scale = options.scale ?? autoScale;

  const { sw, sh, bgR, bgG, bgB } = estimateBackgroundField(src, scale);
  const out = new Uint8ClampedArray(width * height * 4);

  // White point compression maps near-white paper (e.g., 234..255) cleanly to 255
  const whitePivot = 255 - paperWhiten * 28; // 255..227
  const whiteScale = 255 / Math.max(180, whitePivot);

  for (let y = 0; y < height; y++) {
    const gy = (y + 0.5) / scale - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(gy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = Math.max(0, Math.min(1, gy - y0));

    const row0 = y0 * sw;
    const row1 = y1 * sw;
    const dstRow = y * width * 4;

    for (let x = 0; x < width; x++) {
      const gx = (x + 0.5) / scale - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(gx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = Math.max(0, Math.min(1, gx - x0));

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = row0 + x0;
      const i10 = row0 + x1;
      const i01 = row1 + x0;
      const i11 = row1 + x1;

      const br = Math.max(
        30,
        bgR[i00] * w00 + bgR[i10] * w10 + bgR[i01] * w01 + bgR[i11] * w11
      );
      const bg = Math.max(
        30,
        bgG[i00] * w00 + bgG[i10] * w10 + bgG[i01] * w01 + bgG[i11] * w11
      );
      const bb = Math.max(
        30,
        bgB[i00] * w00 + bgB[i10] * w10 + bgB[i01] * w01 + bgB[i11] * w11
      );

      const pi = dstRow + x * 4;
      const sr = data[pi];
      const sg = data[pi + 1];
      const sb = data[pi + 2];

      // Division normalization removes multiplicative shadow darkening & color cast
      let nr = (sr * 255) / br;
      let ng = (sg * 255) / bg;
      let nb = (sb * 255) / bb;

      // Adaptive white-point whitening pushes faint paper grain to crisp white
      if (paperWhiten > 0.001) {
        const nLum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        if (nLum > whitePivot * 0.72) {
          nr *= whiteScale;
          ng *= whiteScale;
          nb *= whiteScale;
        }
      }

      nr = nr > 255 ? 255 : nr < 0 ? 0 : nr;
      ng = ng > 255 ? 255 : ng < 0 ? 0 : ng;
      nb = nb > 255 ? 255 : nb < 0 ? 0 : nb;

      // Smoothly blend by shadow strength
      out[pi] = clampByte(sr + (nr - sr) * strength);
      out[pi + 1] = clampByte(sg + (ng - sg) * strength);
      out[pi + 2] = clampByte(sb + (nb - sb) * strength);
      out[pi + 3] = 255;
    }
  }

  return { width, height, data: out };
}
