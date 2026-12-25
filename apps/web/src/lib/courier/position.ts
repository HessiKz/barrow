'use client';

import { useSyncExternalStore } from 'react';
import { useOptionalLocation } from '@/components/geo/LocationProvider';

type Position = { lat: number; lng: number };

let latest: Position | null = null;
const listeners = new Set<() => void>();

/** Called by CourierPresence, which owns the only GPS watch. */
export function publishPosition(next: Position) {
  latest = next;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** The courier's latest position: live while online or on a trip, else the one-off fix. */
export function useCourierPosition(): Position | null {
  const live = useSyncExternalStore(subscribe, () => latest, () => null);
  const once = useOptionalLocation()?.coords ?? null;
  return live ?? once;
}
