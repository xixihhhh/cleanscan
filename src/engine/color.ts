export interface HSV {
  /** Hue in degrees [0, 360) */
  h: number;
  /** Saturation [0, 1] */
  s: number;
  /** Value [0, 1] */
  v: number;
}

/** Fast RGB [0..255] to HSV conversion */
export function rgbToHsv(r: number, g: number, b: number): HSV {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = rn > gn ? (rn > bn ? rn : bn) : (gn > bn ? gn : bn);
  const min = rn < gn ? (rn < bn ? rn : bn) : (gn < bn ? gn : bn);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-6) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
    if (h < 0) h += 360;
  }

  const s = max > 1e-6 ? delta / max : 0;
  return { h, s, v: max };
}

/** Rec.601 / perceptual luminance in [0, 255] */
export function rgbLuminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Simple RGB chroma max(r,g,b) - min(r,g,b) in [0, 255] */
export function rgbChroma(r: number, g: number, b: number): number {
  const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
  return max - min;
}

/**
 * Paper-whiteness score: bright and low-chroma pixels score highest,
 * preventing saturated red seals or blue ink from polluting paper estimation.
 */
export function paperWhiteness(r: number, g: number, b: number): number {
  const lum = rgbLuminance(r, g, b);
  const chroma = rgbChroma(r, g, b);
  return lum - 0.65 * chroma;
}

/**
 * Classify whether a pixel is blue / cyan-blue / indigo handwriting ink.
 * Returns erase weight in [0, 1].
 */
export function blueInkWeight(
  r: number,
  g: number,
  b: number,
  sensitivity = 0.58
): number {
  const sens = Math.max(0.1, Math.min(1, sensitivity));
  const { h, s, v } = rgbToHsv(r, g, b);
  const chroma = rgbChroma(r, g, b);

  // Exclude near-white paper or completely black neutral print
  if (v > 0.96 && s < 0.08) return 0;

  // Blue / cyan-blue / indigo hue window (178°..268°)
  const inBlueHue = h >= 178 && h <= 268;
  const blueDominance = b - Math.max(r, g * 0.92);
  const minSat = 0.22 - sens * 0.14; // 0.08 at sens=1, 0.14 at sens=0.58
  const minChroma = 24 - sens * 14;  // 10 at sens=1, 16 at sens=0.58

  if (inBlueHue && s >= minSat && chroma >= minChroma && b > r + 8) {
    // Smooth ramp for clean anti-aliased edges
    const satScore = Math.min(1, (s - minSat) / 0.14 + 0.35);
    const domScore = Math.min(1, (b - r) / 28);
    return Math.min(1, Math.max(satScore, domScore));
  }

  // Catch subtle blue anti-aliased fringe pixels right around blue strokes
  if (inBlueHue && blueDominance > 10 - sens * 5 && s > minSat * 0.72 && v > 0.28) {
    return Math.min(1, (blueDominance / 22) * (0.65 + 0.35 * sens));
  }

  return 0;
}

/**
 * Classify whether a pixel is red / vermilion / carmine / pink-red ink.
 * Returns strength in [0, 1].
 */
export function redInkWeight(
  r: number,
  g: number,
  b: number,
  sensitivity = 0.56
): number {
  const sens = Math.max(0.1, Math.min(1, sensitivity));
  const { h, s, v } = rgbToHsv(r, g, b);
  const chroma = rgbChroma(r, g, b);

  if (v > 0.96 && s < 0.08) return 0;

  // Red / vermilion / crimson / magenta-red hue window
  const inRedHue = h <= 24 || h >= 330;
  const redDom = r - Math.max(g, b);
  const minSat = 0.24 - sens * 0.15;
  const minChroma = 26 - sens * 15;

  if (inRedHue && s >= minSat && chroma >= minChroma && redDom > 12 - sens * 5) {
    const satScore = Math.min(1, (s - minSat) / 0.14 + 0.35);
    const domScore = Math.min(1, redDom / 32);
    return Math.min(1, Math.max(satScore, domScore));
  }

  // Anti-aliased red fringe
  if (inRedHue && redDom > 10 - sens * 4 && s > minSat * 0.7 && v > 0.35) {
    return Math.min(1, (redDom / 24) * (0.65 + 0.35 * sens));
  }

  return 0;
}

/**
 * High-confidence vermilion/carmine seal pigment candidate test.
 * Official Chinese/corporate seals use saturated red/vermilion stamp ink.
 */
export function isRedSealCandidate(r: number, g: number, b: number): boolean {
  const { h, s, v } = rgbToHsv(r, g, b);
  const inSealHue = h <= 22 || h >= 336;
  const redDom = r - Math.max(g, b);
  return inSealHue && s >= 0.28 && v >= 0.34 && redDom >= 32;
}
