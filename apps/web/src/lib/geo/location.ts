export type GeoCoords = { lat: number; lng: number };

export type GeoStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

const GEO_OPTS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 12_000,
  maximumAge: 20_000,
};

export function geoSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
}

export function requestPosition(): Promise<GeoCoords> {
  return new Promise((resolve, reject) => {
    if (!geoSupported()) {
      reject(Object.assign(new Error('geolocation unavailable'), { code: 0 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(err),
      GEO_OPTS,
    );
  });
}

export function statusFromError(err: unknown): Exclude<GeoStatus, 'idle' | 'requesting' | 'granted'> {
  if (!geoSupported()) return 'unavailable';
  const code = typeof err === 'object' && err && 'code' in err ? Number((err as GeolocationPositionError).code) : 1;
  // 1 PERMISSION_DENIED, 2 POSITION_UNAVAILABLE, 3 TIMEOUT — all must re-ask.
  if (code === 2) return 'unavailable';
  return 'denied';
}
