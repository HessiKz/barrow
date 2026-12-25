export type GeoCoords = { lat: number; lng: number };

export type GeoStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

const GEO_OPTS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 12_000,
  maximumAge: 20_000,
};

/** Second try after a high-accuracy failure with code 2 or 3: a coarse fix is enough. */
export const COARSE_GEO_OPTS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 120_000,
};

export function geoSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
}

/** Position unavailable (2) or timed out (3) may succeed with a coarse fix. Never code 1 (denied). */
export function shouldRetryCoarse(err: unknown): boolean {
  const code = typeof err === 'object' && err && 'code' in err ? Number((err as GeolocationPositionError).code) : 0;
  return code === 2 || code === 3;
}

export function requestPosition(): Promise<GeoCoords> {
  return new Promise((resolve, reject) => {
    if (!geoSupported()) {
      reject(Object.assign(new Error('geolocation unavailable'), { code: 0 }));
      return;
    }
    const toCoords = (pos: GeolocationPosition): GeoCoords => ({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(toCoords(pos)),
      (err) => {
        if (!shouldRetryCoarse(err)) {
          reject(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve(toCoords(pos)),
          (retryErr) => reject(retryErr),
          COARSE_GEO_OPTS,
        );
      },
      GEO_OPTS,
    );
  });
}

export function statusFromError(err: unknown): Exclude<GeoStatus, 'idle' | 'requesting' | 'granted'> {
  if (!geoSupported()) return 'unavailable';
  const code = typeof err === 'object' && err && 'code' in err ? Number((err as GeolocationPositionError).code) : 1;
  // 1 PERMISSION_DENIED is the only denial. 2 POSITION_UNAVAILABLE and 3 TIMEOUT must re-ask, not say «denied».
  if (code === 2 || code === 3) return 'unavailable';
  return 'denied';
}
