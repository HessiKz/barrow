export type EarnTrip = {
  id: string;
  orderNumber?: string;
  tier?: string;
  deliveredAt?: string;
  fare?: number;
  earn?: number;
};

export function tehranDateKey(input: Date | string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(typeof input === 'string' ? new Date(input) : input);
}

/** Saturday-start week, matching the API earnings window. */
export function tehranWeekStartKey(now: Date | string = new Date()): string {
  const [y, m, d] = tehranDateKey(now).split('-').map(Number);
  const day = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const back = (day.getUTCDay() + 1) % 7;
  day.setUTCDate(day.getUTCDate() - back);
  return day.toISOString().slice(0, 10);
}

export function tripInPeriod(trip: EarnTrip, period: 'today' | 'week' | 'month' | 'all', now: Date = new Date()): boolean {
  if (period === 'all') return true;
  if (!trip.deliveredAt) return false;
  const key = tehranDateKey(trip.deliveredAt);
  if (period === 'today') return key === tehranDateKey(now);
  if (period === 'week') return key >= tehranWeekStartKey(now);
  return key.slice(0, 7) === tehranDateKey(now).slice(0, 7);
}
