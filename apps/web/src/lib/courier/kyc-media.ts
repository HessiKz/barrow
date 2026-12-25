import { compressImage, imageMaxEdgeForKind } from '@/lib/courier/kyc-compress';

const ERROR_FA: Record<string, string> = {
  'invalid file data': 'دادهٔ فایل نامعتبر است. دوباره بگیرید و ارسال کنید.',
  'upload failed': 'ارسال به سرور ناموفق بود. اتصال اینترنت را بررسی کنید و دوباره بفرستید.',
  'invalid upload': 'درخواست آپلود ناقص است. دوباره تلاش کنید.',
  'invalid multipart upload': 'ارسال فایل ناموفق بود. حجم را کمتر کنید و دوباره بفرستید.',
  'file required': 'فایل برای ارسال پیدا نشد. دوباره بگیرید.',
  'empty file': 'فایل خالی است. دوباره بگیرید.',
  'invalid document kind': 'نوع مدرک نامعتبر است.',
  'Service unavailable': 'ارتباط با سرور برقرار نشد. کمی بعد دوباره تلاش کنید.',
  'vehicle photo or notes required': 'عکس وسیله یا مشخصات آن لازم است.',
};

export function kycErrorFa(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? '');
  const trimmed = text.trim();
  if (!trimmed) return 'ارسال فایل ناموفق بود.';
  if (/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  const mapped = ERROR_FA[trimmed];
  if (mapped) return mapped;
  const hit = Object.entries(ERROR_FA).find(([en]) => trimmed.toLowerCase().includes(en.toLowerCase()));
  return hit ? hit[1] : 'ارسال فایل ناموفق بود. دوباره تلاش کنید.';
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const marker = ';base64,';
      const at = result.indexOf(marker);
      resolve(at >= 0 ? result.slice(at + marker.length) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('خواندن فایل ناموفق بود'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareKycBlob(kind: string, blob: Blob): Promise<Blob> {
  if (kind === 'liveness' || blob.type.startsWith('video/')) return blob;
  return compressImage(blob, imageMaxEdgeForKind(kind));
}

export async function uploadKycMedia(opts: {
  kind: string;
  blob: Blob;
  filename: string;
  notes?: string;
  onProgress?: (pct: number) => void;
}): Promise<{ url: string }> {
  const file = await prepareKycBlob(opts.kind, opts.blob);
  opts.onProgress?.(8);
  const form = new FormData();
  form.append('kind', opts.kind);
  form.append('file', file, opts.filename.replace(/\.[^.]+$/, '') + '.' + extensionForBlob(file, opts.kind === 'liveness' ? 'webm' : 'jpg'));
  if (opts.notes) form.append('notes', opts.notes);
  const data = await postForm('/api/courier/kyc/upload', form, opts.onProgress);
  if (!data.url) throw new Error('آدرس فایل پس از ارسال برنگشت. دوباره تلاش کنید.');
  return { url: data.url as string };
}

export async function uploadGuardianLetter(
  blob: Blob,
  filename: string,
  onProgress?: (pct: number) => void,
): Promise<{ url: string }> {
  const file = await compressImage(blob, 1600);
  onProgress?.(8);
  const form = new FormData();
  form.append('file', file, filename.replace(/\.[^.]+$/, '') + '.' + extensionForBlob(file, 'jpg'));
  const data = await postForm('/api/courier/kyc/guardian-letter', form, onProgress);
  if (!data.url) throw new Error('آدرس رضایت‌نامه برنگشت. دوباره تلاش کنید.');
  return { url: data.url as string };
}

export function postForm(
  url: string,
  form: FormData,
  onProgress?: (pct: number) => void,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable) return;
      const pct = 8 + Math.round((ev.loaded / Math.max(1, ev.total)) * 90);
      onProgress?.(Math.min(98, pct));
    };
    xhr.onerror = () => reject(new Error('ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.'));
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(data);
        return;
      }
      reject(new Error(kycErrorFa(data.error ?? `HTTP ${xhr.status}`)));
    };
    xhr.send(form);
  });
}

export function livenessScript(fullName: string) {
  const name = fullName.trim() || 'سفیر بارو';
  return `سلام، ${name} هستم، سفیر آینده بارو، پلتفرم امن ارسال بسته‌های شما`;
}

export function extensionForBlob(blob: Blob, fallback: 'jpg' | 'webm' | 'mp4' = 'jpg') {
  if (blob.type.includes('png')) return 'png';
  if (blob.type.includes('webp')) return 'webp';
  if (blob.type.includes('mp4')) return 'mp4';
  if (blob.type.includes('webm')) return 'webm';
  return fallback;
}
