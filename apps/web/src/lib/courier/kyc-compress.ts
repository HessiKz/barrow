/**
 * Shrinks photos before upload. Decoding and scaling happen off the main thread
 * when the browser supports createImageBitmap with resize options, so the
 * screen keeps moving on a cheap phone. Falls back to an <img> decode.
 */

const JPEG_Q = 0.82;
const WEBP_Q = 0.84;

export async function compressImage(blob: Blob, maxEdge: number): Promise<Blob> {
  if (blob.type.startsWith('video/') || blob.size === 0) return blob;
  try {
    const bitmap = await decode(blob, maxEdge);
    if (!bitmap) return blob;
    const { width, height } = bitmap;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return blob;
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    if ('close' in bitmap) (bitmap as ImageBitmap).close();

    // Some phones return an empty webp; keep whichever result is smallest and valid.
    const webp = await canvasBlob(canvas, 'image/webp', WEBP_Q);
    const jpeg = await canvasBlob(canvas, 'image/jpeg', JPEG_Q);
    const candidates = [webp, jpeg, blob].filter((b): b is Blob => b != null && b.size > 0);
    candidates.sort((a, b) => a.size - b.size);
    return candidates[0] ?? blob;
  } catch {
    return blob;
  }
}

export function imageMaxEdgeForKind(kind: string) {
  if (kind === 'selfie') return 720;
  if (kind === 'vehicle') return 1280;
  return 1400;
}

type Scalable = ImageBitmap | HTMLImageElement;

async function decode(blob: Blob, maxEdge: number): Promise<Scalable | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const probe = await createImageBitmap(blob);
      const scale = Math.min(1, maxEdge / Math.max(probe.width, probe.height));
      if (scale >= 1) return probe;
      const w = Math.max(1, Math.round(probe.width * scale));
      const h = Math.max(1, Math.round(probe.height * scale));
      probe.close();
      return await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
    } catch {
      /* fall through to the <img> path */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return null;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const scaled = await loadImage(canvas.toDataURL('image/png'));
    return scaled;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('خواندن تصویر ناموفق بود'));
    img.src = src;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), type, quality);
  });
}
