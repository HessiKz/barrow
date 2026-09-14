/** Shrink stills without a visible quality drop: cap edge, prefer WebP. */

const JPEG_Q = 0.82;
const WEBP_Q = 0.84;

export async function compressImage(blob: Blob, maxEdge: number): Promise<Blob> {
  if (blob.type.startsWith('video/')) return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return blob;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return blob;
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const webp = await canvasBlob(canvas, 'image/webp', WEBP_Q);
    const jpeg = await canvasBlob(canvas, 'image/jpeg', JPEG_Q);
    const candidates = [webp, jpeg, blob].filter((b): b is Blob => b != null && b.size > 0);
    candidates.sort((a, b) => a.size - b.size);
    return candidates[0] ?? blob;
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function imageMaxEdgeForKind(kind: string) {
  if (kind === 'selfie') return 720;
  if (kind === 'vehicle') return 1280;
  return 1400;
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
