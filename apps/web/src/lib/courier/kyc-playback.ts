export function mediaTypeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return '';
}

export function attachLiveStream(el: HTMLVideoElement, stream: MediaStream) {
  el.srcObject = stream;
  el.removeAttribute('src');
  el.muted = true;
  el.playsInline = true;
  el.autoplay = true;
}

export function pauseLivePreview(el: HTMLVideoElement) {
  el.pause();
}

export function assertBlobPlayable(blob: Blob, timeoutMs = 8000): Promise<void> {
  if (!blob.size) return Promise.reject(new Error('empty'));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    el.preload = 'auto';
    let settled = false;
    const finish = (ok: boolean, reason?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      el.onerror = null;
      el.onloadedmetadata = null;
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(new Error(reason ?? 'unplayable'));
    };
    const timer = window.setTimeout(() => {
      if (blob.size >= 80_000) finish(true);
      else finish(false, 'timeout');
    }, timeoutMs);
    el.onerror = () => finish(false, 'error');
    el.onloadedmetadata = () => finish(true);
    el.src = url;
  });
}
