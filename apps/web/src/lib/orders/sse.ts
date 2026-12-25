/** Server-sent events helpers for the courier location stream. Pure, tested. */

export type LocationEvent = { type: 'location'; lat: number; lng: number } | { type: 'end'; status?: string };

/**
 * Reads an SSE byte stream fed chunk by chunk. Calls `onData` once per event with its
 * joined data lines. Comment lines (": waiting") are ignored.
 */
export function createSseParser(onData: (data: string) => void): (chunk: string) => void {
  let buffer = '';
  let data: string[] = [];
  return (chunk: string) => {
    buffer += chunk;
    let newline = buffer.search(/\r\n|\r|\n/);
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      const sep = buffer.startsWith('\r\n', newline) ? 2 : 1;
      buffer = buffer.slice(newline + sep);
      if (line === '') {
        if (data.length) onData(data.join('\n'));
        data = [];
      } else if (line.startsWith('data:')) {
        data.push(line.slice(5).replace(/^ /, ''));
      }
      newline = buffer.search(/\r\n|\r|\n/);
    }
  };
}

export type StreamOutcome = 'stream' | 'finished' | 'unauthorized' | 'forbidden' | 'missing' | 'rate_limited' | 'retry';

/** What a status code from the location stream means for the page. */
export function classifyStreamStatus(status: number): StreamOutcome {
  if (status === 200) return 'stream';
  if (status === 204) return 'finished';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'missing';
  if (status === 429) return 'rate_limited';
  return 'retry';
}

/**
 * Wait before the next connection attempt. Network drops back off 1s, 2s, 4s ... up to 30s.
 * Rate limiting waits much longer: 30s, 60s ... up to 2 minutes.
 */
export function reconnectDelay(attempt: number, reason: 'network' | 'rate_limited' = 'network'): number {
  const n = Math.max(0, Math.min(attempt, 10));
  if (reason === 'rate_limited') return Math.min(120_000, 30_000 * 2 ** n);
  return Math.min(30_000, 1_000 * 2 ** n);
}

/** Parses one event's data. Unknown or malformed data returns null and is ignored. */
export function parseLocationEvent(raw: string): LocationEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const body = value as { event?: unknown; status?: unknown; lat?: unknown; lng?: unknown };
  if (body.event === 'end') return { type: 'end', status: typeof body.status === 'string' ? body.status : undefined };
  if (typeof body.lat === 'number' && typeof body.lng === 'number' && Number.isFinite(body.lat) && Number.isFinite(body.lng)) {
    return { type: 'location', lat: body.lat, lng: body.lng };
  }
  return null;
}
