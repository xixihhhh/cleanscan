import { RGBAImage } from './types.js';

export const LOCAL_PDF_WORKER_PATH = './studio-assets/pdf.worker.min.mjs';
export const DEFAULT_PDF_RASTER_SCALE = 2;
export const MAX_PDF_PAGE_DIMENSION = 2400;

export interface PdfImportProgress {
  currentPage: number;
  totalPages: number;
  fileName?: string;
}

export interface PdfRasterizedPage {
  pageNumber: number;
  totalPages: number;
  width: number;
  height: number;
  image: RGBAImage;
}

export interface PdfViewportLike {
  width: number;
  height: number;
}

export interface PdfCanvasContextLike {
  fillStyle: string;
  fillRect: (x: number, y: number, w: number, h: number) => void;
  getImageData: (
    sx: number,
    sy: number,
    sw: number,
    sh: number
  ) => { data: Uint8ClampedArray };
}

export interface PdfCanvasLike {
  width: number;
  height: number;
  getContext: (type: '2d') => PdfCanvasContextLike | null;
}

export interface PdfPageLike {
  getViewport: (params: { scale: number }) => PdfViewportLike;
  render: (params: {
    canvasContext: unknown;
    viewport: PdfViewportLike;
    background?: string;
  }) => { promise: Promise<void> };
  cleanup?: () => void;
}

export interface PdfDocumentLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy?: () => Promise<void> | void;
}

export interface PdfJsModuleLike {
  GlobalWorkerOptions?: { workerSrc: string };
  getDocument: (src: {
    data: Uint8Array;
    isEvalSupported?: boolean;
    useSystemFonts?: boolean;
    disableWorker?: boolean;
  }) => { promise: Promise<PdfDocumentLike> };
}

export interface PdfImportOptions {
  /** Target render scale (default 2x for crisp handwriting & print fidelity). */
  scale?: number;
  /** Cap longest page edge to prevent mobile memory pressure (default 2400px). */
  maxDimension?: number;
  /** Optional explicit local worker URL; defaults to same-origin studio-assets worker. */
  workerSrc?: string;
  /** Optional filename metadata forwarded to progress callback. */
  fileName?: string;
  /** Page-by-page progress hook. */
  onProgress?: (progress: PdfImportProgress) => void;
  /** Optional injectable canvas creator (defaults to document.createElement('canvas')). */
  canvasFactory?: (width: number, height: number) => PdfCanvasLike;
  /** Optional injectable pdfjs module loader for deterministic testing. */
  pdfLoader?: () => Promise<PdfJsModuleLike>;
}

/** Detect whether a File or file-like metadata represents a PDF document. */
export function isPdfFile(file: { name?: string; type?: string }): boolean {
  const mime = (file.type ?? '').trim().toLowerCase();
  if (mime === 'application/pdf' || mime === 'application/x-pdf') {
    return true;
  }
  const name = (file.name ?? '').trim().toLowerCase();
  return name.endsWith('.pdf');
}

/**
 * Validate raw PDF bytes per PDF spec §7.5.2 (`%PDF-` signature within first 1024 bytes).
 */
export function validatePdfBytes(bytes: Uint8Array): {
  valid: boolean;
  reason?: string;
  headerOffset?: number;
} {
  if (!bytes || bytes.length < 8) {
    return { valid: false, reason: 'PDF payload is empty or too short' };
  }
  const limit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return { valid: true, headerOffset: i };
    }
  }
  return { valid: false, reason: 'Missing %PDF- header signature' };
}

/**
 * Compute target render scale and pixel dimensions while keeping crisp 2x scale
 * on standard A4/Letter pages and clamping giant pages cleanly.
 */
export function computePdfRenderViewport(
  baseWidth: number,
  baseHeight: number,
  desiredScale = DEFAULT_PDF_RASTER_SCALE,
  maxDimension = MAX_PDF_PAGE_DIMENSION
): { scale: number; width: number; height: number } {
  const safeW = Math.max(1, Number.isFinite(baseWidth) ? baseWidth : 595);
  const safeH = Math.max(1, Number.isFinite(baseHeight) ? baseHeight : 842);
  const clampedScale = Math.max(0.5, Math.min(4, desiredScale));
  const longest = Math.max(safeW, safeH);
  const effectiveScale = Math.min(clampedScale, maxDimension / longest);
  return {
    scale: effectiveScale,
    width: Math.max(1, Math.round(safeW * effectiveScale)),
    height: Math.max(1, Math.round(safeH * effectiveScale))
  };
}

/**
 * Resolve the local same-origin pdf.js worker URL — NEVER uses any external CDN.
 */
export function resolveLocalPdfWorkerUrl(baseUrl?: string): string {
  const candidateBase =
    baseUrl ??
    (typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : '');

  if (candidateBase) {
    try {
      return new URL(LOCAL_PDF_WORKER_PATH, candidateBase).href;
    } catch {
      // Fallback to relative path below
    }
  }
  return LOCAL_PDF_WORKER_PATH;
}

function defaultCanvasFactory(width: number, height: number): PdfCanvasLike {
  if (typeof document === 'undefined') {
    throw new Error('Canvas 2D environment unavailable for PDF rasterization');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas as unknown as PdfCanvasLike;
}

async function defaultPdfLoader(): Promise<PdfJsModuleLike> {
  const mod = await import('pdfjs-dist');
  return mod as unknown as PdfJsModuleLike;
}

function yieldFrame(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
  return Promise.resolve();
}

/**
 * Rasterize every page of a local multi-page PDF byte buffer into crisp RGBAImage pages.
 * Runs 100% locally in browser RAM via locally bundled pdfjs-dist worker (zero cloud/CDN requests).
 */
export async function rasterizePdfBytes(
  pdfBytes: Uint8Array,
  options: PdfImportOptions = {}
): Promise<PdfRasterizedPage[]> {
  const validation = validatePdfBytes(pdfBytes);
  if (!validation.valid) {
    throw new Error(validation.reason ?? 'Invalid PDF bytes');
  }

  const scale = options.scale ?? DEFAULT_PDF_RASTER_SCALE;
  const maxDimension = options.maxDimension ?? MAX_PDF_PAGE_DIMENSION;
  const createCanvas = options.canvasFactory ?? defaultCanvasFactory;
  const loadPdfJs = options.pdfLoader ?? defaultPdfLoader;

  const pdfjs = await loadPdfJs();
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc =
      options.workerSrc ?? resolveLocalPdfWorkerUrl();
  }

  // Clone bytes so transferring to Web Worker never detaches caller's buffer
  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);

  const loadingTask = pdfjs.getDocument({
    data: dataCopy,
    isEvalSupported: false,
    useSystemFonts: true
  });

  const doc = await loadingTask.promise;
  const totalPages = Math.max(0, doc.numPages);
  if (totalPages === 0) {
    await doc.destroy?.();
    throw new Error('PDF contains zero pages');
  }

  const results: PdfRasterizedPage[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      options.onProgress?.({
        currentPage: pageNumber,
        totalPages,
        fileName: options.fileName
      });
      await yieldFrame();

      const page = await doc.getPage(pageNumber);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const target = computePdfRenderViewport(
          baseViewport.width,
          baseViewport.height,
          scale,
          maxDimension
        );
        const viewport = page.getViewport({ scale: target.scale });
        const width = Math.max(1, Math.round(viewport.width));
        const height = Math.max(1, Math.round(viewport.height));

        const canvas = createCanvas(width, height);
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D context unavailable while rasterizing PDF');
        }

        // Paint archival pure white background so transparent PDFs never rasterize black
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        await page.render({
          canvasContext: ctx,
          viewport,
          background: 'rgb(255, 255, 255)'
        }).promise;

        const imgData = ctx.getImageData(0, 0, width, height);
        results.push({
          pageNumber,
          totalPages,
          width,
          height,
          image: {
            width,
            height,
            data: new Uint8ClampedArray(imgData.data)
          }
        });
      } finally {
        page.cleanup?.();
      }
    }
  } finally {
    await doc.destroy?.();
  }

  return results;
}

/** Read a browser File or Blob and rasterize every PDF page locally at crisp 2x scale. */
export async function rasterizePdfFile(
  file: Blob & { name?: string },
  options: PdfImportOptions = {}
): Promise<PdfRasterizedPage[]> {
  const ab = await file.arrayBuffer();
  return rasterizePdfBytes(new Uint8Array(ab), {
    fileName: file.name,
    ...options
  });
}
