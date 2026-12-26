export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Point2D {
  x: number;
  y: number;
}

/** Four corners in clockwise order: Top-Left, Top-Right, Bottom-Right, Bottom-Left */
export type QuadPoints = [Point2D, Point2D, Point2D, Point2D];

export type AspectPreset = 'auto' | 'a4-portrait' | 'a4-landscape' | 'letter';

export type ScanPresetId = 'exam' | 'contract' | 'notes' | 'bw';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropBox extends Rect {
  id: string;
  pageId: string;
  label?: string;
}

export interface BrushStroke {
  id: string;
  mode: 'seal-keep' | 'erase' | 'restore';
  radius: number; // normalized fraction of image width (e.g. 0.025)
  points: Point2D[]; // normalized [0..1, 0..1]
}

export interface ScanOptions {
  /** Remove uneven lighting, phone shadows, and yellow paper cast */
  removeShadow: boolean;
  /** Shadow removal blend strength [0..1] */
  shadowStrength: number;
  /** Paper white-point stretch [0..1] */
  paperWhiten: number;
  /** Erase blue/cyan/indigo ballpoint & gel pen handwriting */
  eraseBlue: boolean;
  /** Blue detection sensitivity [0..1], default 0.55 */
  blueSensitivity: number;
  /** Erase red pen / teacher grading marks */
  eraseRed: boolean;
  /** Red detection sensitivity [0..1], default 0.55 */
  redSensitivity: number;
  /** Protect high-saturation red official circular/oval seals from red erasure */
  protectRedSeal: boolean;
  /** Seal crimson vibrancy boost [0..1], default 0.35 */
  sealBoost: number;
  /** Erase light/medium graphite pencil strokes while keeping dark printed ink */
  erasePencil: boolean;
  /** Pencil luminance cutoff [100..235], default 165 */
  pencilCutoff: number;
  /** Luminance threshold for black printed text preservation [60..210], default 142 */
  inkThreshold: number;
  /** Sharpening / print contrast enhancement [0..1], default 0.35 */
  crispness: number;
  /** Convert non-seal output to pure archival monochrome */
  monochrome: boolean;
  /** Optional 4-corner perspective unwarp (pixel coordinates) */
  quad?: QuadPoints;
  /** Output aspect when quad unwarp is applied */
  aspectPreset?: AspectPreset;
  /** Optional user brush strokes in normalized coordinates [0..1] */
  brushStrokes?: BrushStroke[];
}

export const DEFAULT_SCAN_OPTIONS: ScanOptions = {
  removeShadow: true,
  shadowStrength: 0.92,
  paperWhiten: 0.72,
  eraseBlue: true,
  blueSensitivity: 0.58,
  eraseRed: true,
  redSensitivity: 0.56,
  protectRedSeal: true,
  sealBoost: 0.38,
  erasePencil: false,
  pencilCutoff: 168,
  inkThreshold: 142,
  crispness: 0.38,
  monochrome: false
};

export const PRESET_OPTIONS: Record<ScanPresetId, Partial<ScanOptions>> = {
  exam: {
    removeShadow: true,
    shadowStrength: 0.94,
    paperWhiten: 0.78,
    eraseBlue: true,
    blueSensitivity: 0.64,
    eraseRed: true,
    redSensitivity: 0.62,
    protectRedSeal: false,
    sealBoost: 0.2,
    erasePencil: true,
    pencilCutoff: 158,
    inkThreshold: 138,
    crispness: 0.48,
    monochrome: false
  },
  contract: {
    removeShadow: true,
    shadowStrength: 0.9,
    paperWhiten: 0.74,
    eraseBlue: true,
    blueSensitivity: 0.6,
    eraseRed: true,
    redSensitivity: 0.56,
    protectRedSeal: true,
    sealBoost: 0.45,
    erasePencil: false,
    pencilCutoff: 168,
    inkThreshold: 145,
    crispness: 0.38,
    monochrome: false
  },
  notes: {
    removeShadow: true,
    shadowStrength: 0.9,
    paperWhiten: 0.68,
    eraseBlue: false,
    blueSensitivity: 0.5,
    eraseRed: false,
    redSensitivity: 0.5,
    protectRedSeal: true,
    sealBoost: 0.3,
    erasePencil: false,
    pencilCutoff: 175,
    inkThreshold: 155,
    crispness: 0.34,
    monochrome: false
  },
  bw: {
    removeShadow: true,
    shadowStrength: 0.96,
    paperWhiten: 0.85,
    eraseBlue: true,
    blueSensitivity: 0.6,
    eraseRed: true,
    redSensitivity: 0.58,
    protectRedSeal: true,
    sealBoost: 0.42,
    erasePencil: true,
    pencilCutoff: 162,
    inkThreshold: 140,
    crispness: 0.55,
    monochrome: true
  }
};

export interface SealRegion extends Rect {
  pixelCount: number;
  quadrantBalance: number;
  ringScore: number;
}

export interface ProcessingStats {
  width: number;
  height: number;
  elapsedMs: number;
  erasedBluePixels: number;
  erasedRedPixels: number;
  erasedPencilPixels: number;
  protectedSealPixels: number;
  sealRegions: SealRegion[];
  meanPaperBrightnessBefore: number;
  meanPaperBrightnessAfter: number;
  illuminationUniformityBefore: number;
  illuminationUniformityAfter: number;
}

export interface ScanResult {
  image: RGBAImage;
  unwarpedOriginal: RGBAImage;
  stats: ProcessingStats;
}

export function cloneImage(src: RGBAImage): RGBAImage {
  return {
    width: src.width,
    height: src.height,
    data: new Uint8ClampedArray(src.data)
  };
}

export function createSolidImage(
  width: number,
  height: number,
  r = 255,
  g = 255,
  b = 255,
  a = 255
): RGBAImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width, height, data };
}

export function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
