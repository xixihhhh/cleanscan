import { describe, expect, it } from 'vitest';
import {
  PRESET_OPTIONS,
  generateProceduralDemoPure,
  resolveScanOptions,
  rgbToHsv,
  runScanPipeline
} from '../src/engine/index.js';

describe('End-to-End Pipeline & Realistic Procedural Demo Documents', () => {
  it('converts RGB landmarks to HSV hues accurately', () => {
    const red = rgbToHsv(255, 0, 0);
    expect(red.h).toBeCloseTo(0, 3);
    expect(red.s).toBeCloseTo(1, 3);

    const green = rgbToHsv(0, 255, 0);
    expect(green.h).toBeCloseTo(120, 3);

    const blue = rgbToHsv(0, 0, 255);
    expect(blue.h).toBeCloseTo(240, 3);

    const gray = rgbToHsv(128, 128, 128);
    expect(gray.s).toBe(0);
  });

  it('cleans procedural Math Exam Sheet: removes diagonal shadow + blue/red/pencil handwriting', () => {
    const demo = generateProceduralDemoPure('math-exam', 640, 904);
    const result = runScanPipeline(demo.image, PRESET_OPTIONS.exam);

    expect(result.stats.width).toBe(640);
    expect(result.stats.height).toBe(904);
    expect(result.stats.erasedBluePixels).toBeGreaterThan(2000);
    expect(result.stats.erasedRedPixels).toBeGreaterThan(800);
    expect(result.stats.erasedPencilPixels).toBeGreaterThan(200);
    expect(result.stats.illuminationUniformityAfter).toBeGreaterThan(
      result.stats.illuminationUniformityBefore + 0.08
    );
    expect(result.stats.meanPaperBrightnessAfter).toBeGreaterThan(245);
  });

  it('cleans procedural Stamped Business Contract: unwarps skew, erases blue/red marks, AND protects official red seal', () => {
    const demo = generateProceduralDemoPure('stamped-contract', 640, 904);
    expect(demo.recommendedQuad).toBeDefined();

    const result = runScanPipeline(demo.image, {
      ...PRESET_OPTIONS.contract,
      quad: demo.recommendedQuad,
      aspectPreset: 'a4-portrait'
    });

    expect(result.stats.sealRegions.length).toBeGreaterThanOrEqual(1);
    expect(result.stats.protectedSealPixels).toBeGreaterThan(1200);
    expect(result.stats.erasedBluePixels).toBeGreaterThan(600);
    expect(result.stats.erasedRedPixels).toBeGreaterThan(50);
    expect(result.stats.illuminationUniformityAfter).toBeGreaterThan(0.92);
  });

  it('enhances Physics Notes under notes preset: removes fold shadow while keeping colored ink intact', () => {
    const demo = generateProceduralDemoPure('physics-notes', 640, 904);
    const result = runScanPipeline(demo.image, PRESET_OPTIONS.notes);

    expect(result.stats.erasedBluePixels).toBe(0);
    expect(result.stats.erasedRedPixels).toBe(0);
    expect(result.stats.illuminationUniformityAfter).toBeGreaterThan(
      result.stats.illuminationUniformityBefore
    );
    expect(result.stats.meanPaperBrightnessAfter).toBeGreaterThan(240);
  });

  it('merges preset defaults and explicit option overrides cleanly', () => {
    const merged = resolveScanOptions({ eraseBlue: false, inkThreshold: 120 }, 'exam');
    expect(merged.eraseBlue).toBe(false);
    expect(merged.eraseRed).toBe(true);
    expect(merged.inkThreshold).toBe(120);
  });

  it('reports valid processing duration and preserves exact unwarpedOriginal reference', () => {
    const demo = generateProceduralDemoPure('math-exam', 360, 508);
    const result = runScanPipeline(demo.image, PRESET_OPTIONS.exam);
    expect(result.stats.elapsedMs).toBeGreaterThanOrEqual(1);
    expect(result.unwarpedOriginal.width).toBe(360);
    expect(result.unwarpedOriginal.height).toBe(508);
  });
});
