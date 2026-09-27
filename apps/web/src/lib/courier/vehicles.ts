import { compressImage } from '@/lib/courier/kyc-compress';
import { extensionForBlob, postForm } from '@/lib/courier/kyc-media';

export type CourierTier = 'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot';

export const TIER_OPTIONS: { key: CourierTier; label: string; hint: string }[] = [
  { key: 'four_wheel', label: 'گاری', hint: 'بار سنگین و حجیم' },
  { key: 'hand_cart', label: 'چرخ‌دستی', hint: 'بار متوسط، مسیر کوتاه' },
  { key: 'two_wheel', label: 'دوچرخه', hint: 'بسته سبک، سریع' },
  { key: 'on_foot', label: 'پیاده', hint: 'بسته کوچک، محله‌ای' },
];

export function tierLabel(tier?: string | null): string {
  return TIER_OPTIONS.find((t) => t.key === tier)?.label ?? 'پیاده';
}

export type VehiclePhoto = { id: string; url: string; createdAt: string };

export type Vehicle = {
  id: string;
  tier: CourierTier;
  title: string;
  color: string;
  capacityKg: number | null;
  notes: string;
  isActive: boolean;
  photos: VehiclePhoto[];
  createdAt: string;
  updatedAt: string;
};

export type VehicleInput = {
  tier: CourierTier;
  title: string;
  color: string;
  capacityKg: number | null;
  notes: string;
};

export const MAX_VEHICLE_PHOTOS = 6;

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || fallback);
  return data;
}

export async function listVehicles(): Promise<Vehicle[]> {
  const data = await jsonOrThrow<Vehicle[] | null>(await fetch('/api/courier/vehicles'), 'دریافت وسایل ناموفق بود');
  return Array.isArray(data) ? data : [];
}

export async function getVehicle(id: string): Promise<Vehicle> {
  return jsonOrThrow<Vehicle>(await fetch(`/api/courier/vehicles/${encodeURIComponent(id)}`), 'وسیله پیدا نشد');
}

export async function createVehicle(input: VehicleInput): Promise<Vehicle> {
  return jsonOrThrow<Vehicle>(
    await fetch('/api/courier/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
    'ثبت وسیله ناموفق بود',
  );
}

export async function updateVehicle(id: string, input: VehicleInput): Promise<Vehicle> {
  return jsonOrThrow<Vehicle>(
    await fetch(`/api/courier/vehicles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
    'ذخیره مشخصات ناموفق بود',
  );
}

export async function activateVehicle(id: string): Promise<Vehicle> {
  return jsonOrThrow<Vehicle>(
    await fetch(`/api/courier/vehicles/${encodeURIComponent(id)}/activate`, { method: 'POST' }),
    'فعال‌سازی وسیله ناموفق بود',
  );
}

export async function deleteVehicle(id: string): Promise<void> {
  await jsonOrThrow<{ ok: boolean }>(
    await fetch(`/api/courier/vehicles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    'حذف وسیله ناموفق بود',
  );
}

export async function deleteVehiclePhoto(id: string, photoId: string): Promise<Vehicle> {
  return jsonOrThrow<Vehicle>(
    await fetch(`/api/courier/vehicles/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`, {
      method: 'DELETE',
    }),
    'حذف عکس ناموفق بود',
  );
}

export async function uploadVehiclePhoto(
  id: string,
  file: Blob,
  opts: { replacePhotoId?: string; onProgress?: (pct: number) => void } = {},
): Promise<Vehicle> {
  const compressed = await compressImage(file, 1600);
  opts.onProgress?.(8);
  const form = new FormData();
  form.append('file', compressed, `vehicle.${extensionForBlob(compressed)}`);
  if (opts.replacePhotoId) form.append('replacePhotoId', opts.replacePhotoId);
  const data = await postForm(`/api/courier/vehicles/${encodeURIComponent(id)}/photos`, form, opts.onProgress);
  return data as unknown as Vehicle;
}
