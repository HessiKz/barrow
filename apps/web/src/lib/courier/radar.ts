import { apiFetch } from '@/lib/http/api';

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

function withDefaults(data: Partial<CourierPreferences>, radius = 3000): CourierPreferences {
  return { radiusM: data.radiusM ?? radius, prefOrigin: data.prefOrigin ?? null, prefDest: data.prefDest ?? null };
}

export async function fetchPreferences(): Promise<CourierPreferences> {
  return withDefaults(await apiFetch<Partial<CourierPreferences>>('/api/courier/preferences'));
}

export async function savePreferences(p: CourierPreferences): Promise<CourierPreferences> {
  const data = await apiFetch<Partial<CourierPreferences>>('/api/courier/preferences', { method: 'PUT', json: p });
  return withDefaults(data, p.radiusM);
}

export function radiusLabel(m: number): string {
  if (m < 1000) return `${m.toLocaleString('fa-IR')} متر`;
  return `${(m / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} کیلومتر`;
}
