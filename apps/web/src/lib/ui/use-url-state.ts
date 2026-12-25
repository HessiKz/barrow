'use client';

import { useCallback, useSyncExternalStore } from 'react';

const EVENT = 'barrow:url-state';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

/** Change several query parameters at once. Empty, null or default values are removed. */
export function setUrlParams(patch: Record<string, string | null | undefined>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  // Next keeps useSearchParams in sync with replaceState.
  window.history.replaceState(window.history.state, '', url);
  window.dispatchEvent(new Event(EVENT));
}

/**
 * A string state kept in the query string. No Suspense boundary needed: the
 * fallback is used on the server and during hydration.
 */
export function useUrlState(key: string, fallback = ''): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(key) ?? fallback,
    () => fallback,
  );
  const set = useCallback((next: string) => setUrlParams({ [key]: next === fallback ? null : next }), [key, fallback]);
  return [value, set];
}
