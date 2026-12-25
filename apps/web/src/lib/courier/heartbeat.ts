/** When a GPS fix is worth a request. Pure, so it can be tested. */

export type SentFix = { lat: number; lng: number; at: number };

/** The server drops a courier after 2 minutes of silence. */
export const HEARTBEAT_MS = 45_000;

const RULES = {
  /** On a trip the customer watches the marker. */
  active: { minGapMs: 8_000, minMoveM: 20 },
  /** Waiting for offers only needs a rough position. */
  idle: { minGapMs: 20_000, minMoveM: 80 },
};

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

export function shouldSendFix(
  last: SentFix | null,
  next: { lat: number; lng: number },
  now: number,
  active: boolean,
): boolean {
  if (!last) return true;
  const rule = active ? RULES.active : RULES.idle;
  const gap = now - last.at;
  if (gap < rule.minGapMs) return false;
  return gap >= HEARTBEAT_MS || distanceM(last, next) >= rule.minMoveM;
}
