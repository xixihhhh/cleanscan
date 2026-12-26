import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PDF_RASTER_SCALE,
  LOCAL_PDF_WORKER_PATH,
  PdfCanvasLike,
  PdfImportProgress,
  PdfJsModuleLike,
  buildMultiPagePdf,
  computePdfRenderViewport,
  createSolidImage,
  isPdfFile,
  rasterizePdfBytes,
  resolveLocalPdfWorkerUrl,
  validatePdfBytes
} from '../src/engine/index.js';
import { encodeJpeg } from '../src/cli/codec.js';

function createMockCanvasFactory(): {
  factory: (w: number, h: number) => PdfCanvasLike;
  fillCalls: Array<{ w: number; h: number; style: string }>;
} {
  const fillCalls: Array<{ w: number; h: number; style: string }> = [];
  const factory = (w: number, h: number): PdfCanvasLike => {
    const canvas: PdfCanvasLike = {
      width: w,
      height: h,
      getContext: () => ({
        fillStyle: '',
        fillRect(this: { fillStyle: string }, _x: number, _y: number, rw: number, rh: number) {
          fillCalls.push({ w: rw, h: rh, style: this.fillStyle });
        },
        getImageData: (_sx: number, _sy: number, sw: number, sh: number) => {
          const data = new Uint8ClampedArray(sw * sh * 4);
          data.fill(255);
          // Paint deterministic dark print pixel at (10, 10)
          if (sw > 10 && sh > 10) {
            const idx = (10 * sw + 10) * 4;
            data[idx] = 20;
            data[idx + 1] = 20;
            data[idx + 2] = 24;
            data[idx + 3] = 255;
          }
          return { data };
        }
      })
    };
    return canvas;
  };
  return { factory, fillCalls };
}

describe('Multi-Page Local PDF Import Engine (src/engine/pdf-import.ts)', () => {
  it('identifies PDF files by MIME type or extension accurately', () => {
    expect(isPdfFile({ name: 'exam.pdf', type: 'application/pdf' })).toBe(true);
    expect(isPdfFile({ name: 'CONTRACT.PDF', type: '' })).toBe(true);
    expect(isPdfFile({ name: 'blob', type: 'application/pdf' })).toBe(true);
    expect(isPdfFile({ name: 'scan.png', type: 'image/png' })).toBe(false);
    expect(isPdfFile({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false);
  });

  it('validates %PDF- magic signatures and rejects corrupted or empty payloads', () => {
    const validPdf = buildMultiPagePdf([
      {
        kind: 'jpeg',
        width: 200,
        height: 280,
        jpegBytes: encodeJpeg(createSolidImage(200, 280, 245, 245, 245, 255), 85)
      }
    ]);
    expect(validatePdfBytes(validPdf)).toEqual({ valid: true, headerOffset: 0 });
    expect(validatePdfBytes(new Uint8Array(0)).valid).toBe(false);
    expect(validatePdfBytes(new TextEncoder().encode('NOT A PDF FILE')).valid).toBe(false);

    // Leading bytes before %PDF- within first 1024 bytes (allowed by PDF spec §7.5.2)
    const padded = new Uint8Array(validPdf.length + 4);
    padded.set([0x20, 0x20, 0x0a, 0x0d], 0);
    padded.set(validPdf, 4);
    expect(validatePdfBytes(padded)).toEqual({ valid: true, headerOffset: 4 });
  });

  it('computes crisp 2x scale for A4 and clamps giant dimensions safely', () => {
    const a4 = computePdfRenderViewport(595.28, 841.89, DEFAULT_PDF_RASTER_SCALE);
    expect(a4.scale).toBe(2);
    expect(a4.width).toBe(1191);
    expect(a4.height).toBe(1684);

    const giant = computePdfRenderViewport(2000, 3000, 2, 2400);
    expect(giant.height).toBe(2400);
    expect(giant.width).toBe(1600);
    expect(giant.scale).toBeCloseTo(0.8, 4);
  });

  it('resolves strictly same-origin local worker URL (zero external CDN)', () => {
    const ghPages = resolveLocalPdfWorkerUrl(
      'https://xixihhhh.github.io/cleanscan/?lang=zh'
    );
    expect(ghPages).toBe(
      'https://xixihhhh.github.io/cleanscan/studio-assets/pdf.worker.min.mjs'
    );
    expect(ghPages).not.toContain('cdn');
    expect(ghPages).not.toContain('unpkg');
    expect(ghPages).not.toContain('jsdelivr');

    const local = resolveLocalPdfWorkerUrl('http://127.0.0.1:4173/');
    expect(local).toBe('http://127.0.0.1:4173/studio-assets/pdf.worker.min.mjs');

    expect(resolveLocalPdfWorkerUrl('')).toBe(LOCAL_PDF_WORKER_PATH);
  });

  it('rasterizes multi-page PDF at 2x scale with progress reporting, white backdrop & cleanup', async () => {
    const dummyPdf = new TextEncoder().encode('%PDF-1.4\n%%EOF\n');
    const { factory, fillCalls } = createMockCanvasFactory();
    const progressEvents: PdfImportProgress[] = [];
    let workerSrcAssigned = '';
    let cleanedPages = 0;
    let docDestroyed = false;

    const fakePdfJs: PdfJsModuleLike = {
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: (src) => {
        expect(src.isEvalSupported).toBe(false);
        expect(src.data.length).toBe(dummyPdf.length);
        return {
          promise: Promise.resolve({
            numPages: 3,
            getPage: async () => ({
              getViewport: ({ scale }: { scale: number }) => ({
                width: 300 * scale,
                height: 420 * scale
              }),
              render: () => ({ promise: Promise.resolve() }),
              cleanup: () => {
                cleanedPages++;
              }
            }),
            destroy: () => {
              docDestroyed = true;
            }
          })
        };
      }
    };

    const pages = await rasterizePdfBytes(dummyPdf, {
      scale: 2,
      fileName: 'midterm-exam.pdf',
      workerSrc: 'http://127.0.0.1:4173/studio-assets/pdf.worker.min.mjs',
      canvasFactory: factory,
      pdfLoader: async () => fakePdfJs,
      onProgress: (p) => progressEvents.push(p)
    });

    workerSrcAssigned = fakePdfJs.GlobalWorkerOptions?.workerSrc ?? '';
    expect(workerSrcAssigned).toBe(
      'http://127.0.0.1:4173/studio-assets/pdf.worker.min.mjs'
    );
    expect(pages).toHaveLength(3);
    expect(pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
    expect(pages[0].width).toBe(600);
    expect(pages[0].height).toBe(840);
    expect(pages[0].image.data.length).toBe(600 * 840 * 4);
    expect(fillCalls).toHaveLength(3);
    expect(fillCalls.every((c) => c.style === '#FFFFFF')).toBe(true);
    expect(progressEvents).toEqual([
      { currentPage: 1, totalPages: 3, fileName: 'midterm-exam.pdf' },
      { currentPage: 2, totalPages: 3, fileName: 'midterm-exam.pdf' },
      { currentPage: 3, totalPages: 3, fileName: 'midterm-exam.pdf' }
    ]);
    expect(cleanedPages).toBe(3);
    expect(docDestroyed).toBe(true);
  });

  it('rejects invalid non-PDF payloads cleanly before invoking pdfjs', async () => {
    let loaderInvoked = false;
    await expect(
      rasterizePdfBytes(new TextEncoder().encode('hello world'), {
        pdfLoader: async () => {
          loaderInvoked = true;
          throw new Error('should not load');
        }
      })
    ).rejects.toThrow(/%PDF-/);
    expect(loaderInvoked).toBe(false);
  });

  it('parses a real 2-page PDF built by buildMultiPagePdf via real pdfjs-dist', async () => {
    const pdfBytes = buildMultiPagePdf([
      {
        kind: 'jpeg',
        width: 300,
        height: 424,
        jpegBytes: encodeJpeg(createSolidImage(300, 424, 245, 244, 240, 255), 88)
      },
      {
        kind: 'jpeg',
        width: 300,
        height: 424,
        jpegBytes: encodeJpeg(createSolidImage(300, 424, 242, 244, 248, 255), 88)
      }
    ]);

    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({
      data: new Uint8Array(pdfBytes),
      isEvalSupported: false,
      useSystemFonts: true
    }).promise;

    try {
      expect(doc.numPages).toBe(2);
      const p1 = await doc.getPage(1);
      const vp1 = p1.getViewport({ scale: 1 });
      const target = computePdfRenderViewport(vp1.width, vp1.height, 2);
      expect(target.width).toBe(1191);
      expect(target.height).toBe(1684);
      p1.cleanup();
    } finally {
      await doc.destroy();
    }
  });
});
