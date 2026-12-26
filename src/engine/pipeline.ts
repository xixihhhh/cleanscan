import {
  DEFAULT_SCAN_OPTIONS,
  PRESET_OPTIONS,
  RGBAImage,
  ScanOptions,
  ScanPresetId,
  ScanResult,
  cloneImage
} from './types.js';
import {
  isIdentityQuad,
  unwarpPerspective
} from './perspective.js';
import {
  measureIlluminationUniformity,
  removeShadowsAndNormalize
} from './illumination.js';
import { eraseHandwriting } from './handwriting.js';

/** Merge preset or partial options onto DEFAULT_SCAN_OPTIONS cleanly. */
export function resolveScanOptions(
  partial?: Partial<ScanOptions>,
  preset?: ScanPresetId
): ScanOptions {
  return {
    ...DEFAULT_SCAN_OPTIONS,
    ...(preset ? PRESET_OPTIONS[preset] : {}),
    ...(partial ?? {})
  };
}

/**
 * Full deterministic CleanScan computer-vision pipeline:
 * 1. Optional 4-corner perspective unwarp (3×3 homography + bilinear)
 * 2. Multi-scale background illumination estimation + shadow removal + paper whitening
 * 3. Color-space handwriting eraser (blue / red / pencil) + Red Official Seal protection + brush masks
 * 4. Print contrast enhancement + full pixel telemetry
 */
export function runScanPipeline(
  src: RGBAImage,
  partialOptions?: Partial<ScanOptions>
): ScanResult {
  const startTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const options = resolveScanOptions(partialOptions);

  // Stage 1: Perspective correction (skip when quad covers full frame)
  const unwarpedOriginal =
    options.quad && !isIdentityQuad(options.quad, src.width, src.height)
      ? unwarpPerspective(src, options.quad, options.aspectPreset ?? 'auto')
      : cloneImage(src);

  const metricsBefore = measureIlluminationUniformity(unwarpedOriginal);

  // Stage 2: Shadow & uneven lighting removal
  const illuminated = options.removeShadow
    ? removeShadowsAndNormalize(unwarpedOriginal, {
        strength: options.shadowStrength,
        paperWhiten: options.paperWhiten
      })
    : cloneImage(unwarpedOriginal);

  // Stage 3: Handwriting erasure + red official seal protection + crispness
  const erased = eraseHandwriting(illuminated, unwarpedOriginal, {
    eraseBlue: options.eraseBlue,
    blueSensitivity: options.blueSensitivity,
    eraseRed: options.eraseRed,
    redSensitivity: options.redSensitivity,
    protectRedSeal: options.protectRedSeal,
    sealBoost: options.sealBoost,
    erasePencil: options.erasePencil,
    pencilCutoff: options.pencilCutoff,
    inkThreshold: options.inkThreshold,
    crispness: options.crispness,
    monochrome: options.monochrome,
    brushStrokes: options.brushStrokes
  });

  const metricsAfter = measureIlluminationUniformity(erased.image);
  const elapsedMs = Math.max(
    1,
    Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) -
        startTime
    )
  );

  return {
    image: erased.image,
    unwarpedOriginal,
    stats: {
      width: erased.image.width,
      height: erased.image.height,
      elapsedMs,
      erasedBluePixels: erased.erasedBluePixels,
      erasedRedPixels: erased.erasedRedPixels,
      erasedPencilPixels: erased.erasedPencilPixels,
      protectedSealPixels: erased.protectedSealPixels,
      sealRegions: erased.sealRegions,
      meanPaperBrightnessBefore: metricsBefore.meanPaperBrightness,
      meanPaperBrightnessAfter: metricsAfter.meanPaperBrightness,
      illuminationUniformityBefore: metricsBefore.uniformityScore,
      illuminationUniformityAfter: metricsAfter.uniformityScore
    }
  };
}
