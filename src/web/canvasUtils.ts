import { RGBAImage } from '../engine/types.js';

/** Render an RGBAImage onto a target HTMLCanvasElement crisply. */
export function drawRgbaToCanvas(
  canvas: HTMLCanvasElement,
  img: RGBAImage
): void {
  if (canvas.width !== img.width) canvas.width = img.width;
  if (canvas.height !== img.height) canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = new ImageData(
    new Uint8ClampedArray(img.data),
    img.width,
    img.height
  );
  ctx.putImageData(imgData, 0, 0);
}

/** Generate a small JPEG data URL thumbnail for the filmstrip queue. */
export function rgbaToThumbnailUrl(img: RGBAImage, maxSide = 220): string {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const tw = Math.max(1, Math.round(img.width * scale));
  const th = Math.max(1, Math.round(img.height * scale));
  const srcCanvas = document.createElement('canvas');
  drawRgbaToCanvas(srcCanvas, img);

  const thumb = document.createElement('canvas');
  thumb.width = tw;
  thumb.height = th;
  const tctx = thumb.getContext('2d');
  if (!tctx) return '';
  tctx.drawImage(srcCanvas, 0, 0, tw, th);
  return thumb.toDataURL('image/jpeg', 0.82);
}

/** Decode a browser File or Blob (PNG/JPEG/WebP) into an RGBAImage, capping extreme dimensions to keep real-time UX snappy. */
export async function fileToRgbaImage(
  file: Blob,
  maxDimension = 2200
): Promise<RGBAImage> {
  const url = URL.createObjectURL(file);
  try {
    const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image file'));
      el.src = url;
    });

    const scale = Math.min(
      1,
      maxDimension / Math.max(imgEl.naturalWidth, imgEl.naturalHeight)
    );
    const w = Math.max(1, Math.round(imgEl.naturalWidth * scale));
    const h = Math.max(1, Math.round(imgEl.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(imgEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    return { width: w, height: h, data: new Uint8ClampedArray(data) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Encode RGBAImage to browser PNG or JPEG bytes. */
export async function rgbaToEncodedBytes(
  img: RGBAImage,
  mime: 'image/png' | 'image/jpeg',
  quality = 0.92
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  drawRgbaToCanvas(canvas, img);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Canvas encode failed'))),
      mime,
      mime === 'image/jpeg' ? quality : undefined
    );
  });
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

/** Trigger an immediate client-side file download (zero network upload). */
export function triggerDownload(
  bytes: Uint8Array | string,
  filename: string,
  mimeType: string
): void {
  const blob =
    typeof bytes === 'string'
      ? new Blob([bytes], { type: mimeType })
      : new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: mimeType
        });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
