import type { Query, QueryClient } from '@tanstack/react-query';

export const SESSION_EVENT = 'barrow-session';

export const SESSION_QUERY_KEYS = [['auth-me'], ['profile'], ['orders']] as const;

/**
 * Public, non-account query roots whose responses are identical for every visitor.
 * Everything else in React Query is treated as user-scoped and cleared on session
 * changes so one account's data never flashes to another.
 */
export const PUBLIC_QUERY_ROOTS: ReadonlySet<string> = new Set([
  'route',
  'pricing',
  'reverse-geocode',
  'support-contact',
]);

let activeQueryClient: QueryClient | null = null;

export function registerQueryClient(qc: QueryClient | null) {
  activeQueryClient = qc;
}

export function isUserScopedQueryKey(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0];
  return typeof root !== 'string' || !PUBLIC_QUERY_ROOTS.has(root);
}

function isUserScopedQuery(query: Query): boolean {
  return isUserScopedQueryKey(query.queryKey);
}

function isNonAuthUserQuery(query: Query): boolean {
  return query.queryKey[0] !== 'auth-me' && isUserScopedQueryKey(query.queryKey);
}

export function notifySessionChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/**
 * Cancels, resets, and removes user-scoped React Query entries without touching
 * public queries. When called from inside fetchMe (sessionMissing / sessionSeen),
 * `keepAuthMe` avoids deleting the in-flight auth-me query (which would loop 401s).
 */
export async function clearUserQueryCache(
  qc?: QueryClient | null,
  options?: { keepAuthMe?: boolean; clearAuthMeData?: boolean },
) {
  const client = qc ?? activeQueryClient;
  if (!client) return;
  if (qc) registerQueryClient(qc);

  const predicate = options?.keepAuthMe ? isNonAuthUserQuery : isUserScopedQuery;
  const cancelling = client.cancelQueries({ predicate });
  for (const query of client.getQueryCache().findAll({ predicate })) {
    query.reset();
  }
  client.removeQueries({ predicate });

  if (options?.clearAuthMeData) {
    const meQuery = client.getQueryCache().find({ queryKey: ['auth-me'] });
    if (meQuery && meQuery.state.data !== undefined) {
      meQuery.setState({ data: undefined, dataUpdatedAt: 0 });
    }
  }
  await cancelling;
}

export async function refreshAuthQueries(qc: QueryClient) {
  registerQueryClient(qc);
  await qc.cancelQueries({ predicate: isUserScopedQuery });
  // Remove inactive user-scoped queries so the next screen never renders the
  // previous account's stale wallet, tickets, notifications, orders, or profile.
  qc.removeQueries({ type: 'inactive', predicate: isUserScopedQuery });
  notifySessionChanged();
  // Reset and refetch currently mounted user-scoped queries (e.g. auth-me under
  // LoginModal) so old data clears immediately while public queries stay intact.
  await qc.resetQueries({ type: 'active', predicate: isUserScopedQuery });
}

export async function logoutAndRefresh(qc: QueryClient) {
  registerQueryClient(qc);
  // This device must stop receiving the account's notifications. Never block logout on it.
  try {
    const { unsubscribePush } = await import('@/lib/push/subscription');
    await unsubscribePush();
  } catch {
    /* offline or unsupported */
  }
  // Forget this device's addresses, drafts, KYC draft and cached account data even
  // when the request fails (offline, server error): nothing of theirs may stay.
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } finally {
    // Loaded here: the order draft imports this module for SESSION_EVENT.
    const { clearPersonalData } = await import('@/lib/auth/personal-data');
    clearPersonalData('logout');
    await clearUserQueryCache(qc);
    notifySessionChanged();
  }
}
