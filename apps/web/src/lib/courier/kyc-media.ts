export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('خواندن فایل ناموفق بود'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadKycMedia(opts: {
  kind: string;
  blob: Blob;
  filename: string;
  notes?: string;
}): Promise<{ url: string }> {
  const dataBase64 = await blobToBase64(opts.blob);
  const res = await fetch('/api/courier/kyc/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: opts.kind,
      filename: opts.filename,
      contentType: opts.blob.type || 'application/octet-stream',
      dataBase64,
      notes: opts.notes,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error ?? 'آپلود ناموفق بود');
  }
  return { url: data.url as string };
}

export async function uploadGuardianLetter(blob: Blob, filename: string): Promise<{ url: string }> {
  const dataBase64 = await blobToBase64(blob);
  const res = await fetch('/api/courier/kyc/guardian-letter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename,
      contentType: blob.type || 'application/octet-stream',
      dataBase64,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error ?? 'آپلود رضایت‌نامه ناموفق بود');
  }
  return { url: data.url as string };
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
