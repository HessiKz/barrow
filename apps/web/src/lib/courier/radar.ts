export type RadarPlace = { label: string; lat: number; lng: number };

export type CourierPreferences = {
  radiusM: number;
  prefOrigin: RadarPlace | null;
  prefDest: RadarPlace | null;
};

export const RADIUS_PRESETS_M = [1000, 3000, 5000, 10_000, 20_000];
export const MIN_RADIUS_M = 500;
export const MAX_RADIUS_M = 30_000;
/** Drop-offs within this distance of the preferred destination count as "on your way". */
export const DEST_MATCH_M = 2000;

export async function fetchPreferences(): Promise<CourierPreferences> {
  const res = await fetch('/api/courier/preferences');
  const data = (await res.json().catch(() => ({}))) as Partial<CourierPreferences> & { error?: string };
  if (!res.ok) throw new Error(data.error || 'دریافت تنظیمات ناموفق بود');
  return { radiusM: data.radiusM ?? 3000, prefOrigin: data.prefOrigin ?? null, prefDest: data.prefDest ?? null };
}

export async function savePreferences(p: CourierPreferences): Promise<CourierPreferences> {
  const res = await fetch('/api/courier/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<CourierPreferences> & { error?: string };
  if (!res.ok) throw new Error(data.error || 'ذخیرهٔ تنظیمات ناموفق بود');
  return { radiusM: data.radiusM ?? p.radiusM, prefOrigin: data.prefOrigin ?? null, prefDest: data.prefDest ?? null };
}

export function radiusLabel(m: number): string {
  if (m < 1000) return `${m.toLocaleString('fa-IR')} متر`;
  return `${(m / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} کیلومتر`;
}
