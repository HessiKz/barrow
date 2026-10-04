import type { QueryClient } from '@tanstack/react-query';

export const SESSION_EVENT = 'barrow-session';

export const SESSION_QUERY_KEYS = [['auth-me'], ['profile'], ['orders']] as const;

export function notifySessionChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export async function refreshAuthQueries(qc: QueryClient) {
  notifySessionChanged();
  await Promise.all(SESSION_QUERY_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey: [...queryKey] })));
}

export async function logoutAndRefresh(qc: QueryClient) {
  await fetch('/api/auth/logout', { method: 'POST' });
  qc.setQueryData(['auth-me'], null);
  qc.setQueryData(['profile'], null);
  qc.setQueryData(['orders'], []);
  await refreshAuthQueries(qc);
}
