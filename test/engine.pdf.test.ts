import { describe, expect, it } from 'vitest';
import {
  A4_HEIGHT_PT,
  A4_WIDTH_PT,
  buildMultiPagePdf,
  createSolidImage
} from '../src/engine/index.js';
import { encodeJpeg } from '../src/cli/codec.js';

describe('Pure-JS Multi-Page A4 PDF 1.4 Exporter', () => {
  it('generates valid %PDF-1.4 header, catalog, pages tree, xref table, and %%EOF', () => {
    const img = createSolidImage(120, 170, 250, 250, 250, 255);
    const jpeg = encodeJpeg(img, 90);
    const pdf = buildMultiPagePdf([
      { kind: 'jpeg', width: img.width, height: img.height, jpegBytes: jpeg }
    ]);

    const text = Buffer.from(pdf).toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Type /Catalog');
    expect(text).toContain('/Type /Pages');
    expect(text).toContain('/Count 1');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('xref\n0 7\n');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);

    // Verify startxref byte offset actually points to "xref"
    const match = text.match(/startxref\n(\d+)\n%%EOF/);
    expect(match).not.toBeNull();
    const xrefOffset = Number(match![1]);
    expect(text.slice(xrefOffset, xrefOffset + 4)).toBe('xref');
  });

  it('builds a valid multi-page (3-page) PDF with exact per-page XObject references', () => {
    const pages = [1, 2, 3].map((n) => {
      const img = createSolidImage(100, 140, 240 - n * 10, 245, 250, 255);
      return {
        kind: 'jpeg' as const,
        width: img.width,
        height: img.height,
        jpegBytes: encodeJpeg(img, 88)
      };
    });

    const pdf = buildMultiPagePdf(pages, { title: 'Three Page Exam' });
    const text = Buffer.from(pdf).toString('latin1');

    expect(text).toContain('/Count 3');
    expect(text).toContain('/Kids [4 0 R 7 0 R 10 0 R]');
    expect(text).toContain('/Title (Three Page Exam)');
    // 3 base objects + 3*3 page objects + object 0 = 13 entries
    expect(text).toContain('xref\n0 13\n');
  });

  it('supports lossless raw RGBAImage embedding without JPEG compression', () => {
    const img = createSolidImage(40, 60, 200, 100, 50, 255);
    const pdf = buildMultiPagePdf([{ kind: 'rgba', image: img }]);
    const text = Buffer.from(pdf).toString('latin1');

    expect(text).toContain('/Width 40 /Height 60');
    expect(text).toContain('/ColorSpace /DeviceRGB /BitsPerComponent 8');
    expect(text).toContain(`/Length ${40 * 60 * 3}`);
    expect(text).not.toContain('/Filter /DCTDecode');
  });

  it('sets exact ISO A4 MediaBox for portrait and auto-rotates for landscape pages', () => {
    const portrait = createSolidImage(200, 300, 255, 255, 255, 255);
    const landscape = createSolidImage(300, 200, 255, 255, 255, 255);

    const pdf = buildMultiPagePdf([
      { kind: 'rgba', image: portrait },
      { kind: 'rgba', image: landscape }
    ]);
    const text = Buffer.from(pdf).toString('latin1');

    expect(text).toContain(
      `/MediaBox [0 0 ${A4_WIDTH_PT.toFixed(2)} ${A4_HEIGHT_PT.toFixed(2)}]`
    );
    expect(text).toContain(
      `/MediaBox [0 0 ${A4_HEIGHT_PT.toFixed(2)} ${A4_WIDTH_PT.toFixed(2)}]`
    );
  });

  it('contains zero watermarks and clean local producer metadata', () => {
    const img = createSolidImage(80, 110, 255, 255, 255, 255);
    const pdf = buildMultiPagePdf([{ kind: 'rgba', image: img }]);
    const text = Buffer.from(pdf).toString('latin1');

    expect(text).toContain('/Producer (CleanScan Local Engine)');
    expect(text.toLowerCase()).not.toContain('watermark');
    expect(text.toLowerCase()).not.toContain('camscanner');
  });

  it('throws a descriptive error when given zero pages', () => {
    expect(() => buildMultiPagePdf([])).toThrow(/zero pages/i);
  });
});
