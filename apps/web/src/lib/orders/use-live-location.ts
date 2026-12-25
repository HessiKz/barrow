'use client';

import { useEffect, useState } from 'react';
import { classifyStreamStatus, createSseParser, parseLocationEvent, reconnectDelay } from '@/lib/orders/sse';

export type LiveLocation = { lat: number; lng: number };

export type LiveState =
  | 'idle'
  | 'connecting'
  | 'waiting'
  | 'live'
  | 'retrying'
  | 'limited'
  | 'ended'
  | 'forbidden'
  | 'unauthorized'
  | 'unavailable';

/**
 * The courier position of an order, streamed from /api/sse/orders/:id/location.
 * The connection closes on {"event":"end"}, when the page is hidden or left, and on
 * 204, 401, 403 and 404. It reconnects with a growing delay after drops and 429.
 */
export function useLiveLocation(orderId: string, enabled: boolean) {
  const [location, setLocation] = useState<LiveLocation | null>(null);
  const [state, setState] = useState<LiveState>('idle');

  useEffect(() => {
    if (!enabled) {
      // A stored position from an earlier courier must not outlive the trip.
      setLocation(null);
      setState('idle');
      return;
    }
    const url = `/api/sse/orders/${encodeURIComponent(orderId)}/location`;
    let controller: AbortController | null = null;
    let timer: number | undefined;
    let attempt = 0;
    let finished = false;
    let open = false;

    const stop = (next: LiveState) => {
      finished = true;
      window.clearTimeout(timer);
      controller?.abort();
      setState(next);
    };

    const retry = (reason: 'network' | 'rate_limited') => {
      if (finished || document.hidden) return;
      const delay = reconnectDelay(attempt, reason);
      attempt += 1;
      setState(reason === 'rate_limited' ? 'limited' : 'retrying');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void connect(), delay);
    };

    const connect = async () => {
      window.clearTimeout(timer);
      if (finished || open || document.hidden) return;
      open = true;
      const ctl = new AbortController();
      controller = ctl;
      setState((prev) => (prev === 'live' || prev === 'waiting' ? prev : attempt === 0 ? 'connecting' : 'retrying'));

      try {
        let response: Response;
        try {
          response = await fetch(url, { headers: { Accept: 'text/event-stream' }, cache: 'no-store', signal: ctl.signal });
        } catch {
          if (!ctl.signal.aborted) retry('network');
          return;
        }

        const outcome = classifyStreamStatus(response.status);
        if (outcome !== 'stream') {
          void response.body?.cancel().catch(() => undefined);
          if (outcome === 'rate_limited') return retry('rate_limited');
          if (outcome === 'retry') return retry('network');
          if (outcome === 'finished') return stop('ended');
          if (outcome === 'unauthorized') return stop('unauthorized');
          if (outcome === 'forbidden') return stop('forbidden');
          return stop('unavailable');
        }
        if (!response.body) return retry('network');

        setState((prev) => (prev === 'live' ? prev : 'waiting'));
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const parse = createSseParser((data) => {
          const event = parseLocationEvent(data);
          if (!event) return;
          attempt = 0;
          if (event.type === 'end') {
            stop('ended');
            return;
          }
          setLocation({ lat: event.lat, lng: event.lng });
          setState('live');
        });

        for (;;) {
          const { done, value } = await reader.read();
          if (done || finished) break;
          parse(decoder.decode(value, { stream: true }));
        }
        if (!finished && !ctl.signal.aborted) retry('network');
      } catch {
        if (!finished && !controller?.signal.aborted) retry('network');
      } finally {
        open = false;
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        window.clearTimeout(timer);
        controller?.abort();
        return;
      }
      if (!finished && !open) {
        attempt = 0;
        void connect();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    void connect();

    return () => {
      finished = true;
      window.clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [orderId, enabled]);

  return { location, state };
}
