import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { afterEach, describe, it } from 'node:test';
import { QueryClient, QueryObserver } from '@tanstack/react-query';

const stubLog: string[] = [];

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/push/subscription') return { url: 'stub://push', shortCircuit: true };
    if (specifier === '@/lib/auth/personal-data') return { url: 'stub://personal-data', shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub://push') {
      return {
        format: 'module',
        source: 'export async function unsubscribePush() { globalThis.__syncLog.push("unsubscribePush"); }',
        shortCircuit: true,
      };
    }
    if (url === 'stub://personal-data') {
      return {
        format: 'module',
        source: 'export function clearPersonalData(reason) { globalThis.__syncLog.push(`clearPersonalData:${reason}`); }',
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

(globalThis as unknown as { __syncLog: string[] }).__syncLog = stubLog;

const {
  PUBLIC_QUERY_ROOTS,
  SESSION_EVENT,
  SESSION_QUERY_KEYS,
  clearUserQueryCache,
  isUserScopedQueryKey,
  logoutAndRefresh,
  refreshAuthQueries,
  registerQueryClient,
} = await import('./session-sync.ts');

afterEach(() => {
  registerQueryClient(null);
  stubLog.length = 0;
});

describe('session query keys and scope classification', () => {
  it('keeps legacy SESSION_QUERY_KEYS export intact', () => {
    assert.ok(SESSION_QUERY_KEYS.some((k) => k[0] === 'auth-me'));
    assert.ok(SESSION_QUERY_KEYS.some((k) => k[0] === 'profile'));
    assert.ok(SESSION_QUERY_KEYS.some((k) => k[0] === 'orders'));
  });

  it('treats public map/pricing/support-contact keys as public and everything else as user-scoped', () => {
    for (const root of PUBLIC_QUERY_ROOTS) {
      assert.equal(isUserScopedQueryKey([root, 'arg']), false, root);
    }
    const userKeys = [
      ['auth-me'],
      ['profile'],
      ['orders'],
      ['order', 'o1'],
      ['order-messages', 'o1'],
      ['wallet'],
      ['transactions'],
      ['tickets'],
      ['ticket', 't1', 'messages'],
      ['notifications'],
      ['notifications-page'],
      ['notifications-unread'],
      ['courier-profile'],
      ['courier-orders'],
      ['courier-offer'],
      ['courier-stats'],
      ['courier-bank'],
      ['courier-vehicles'],
      ['referral'],
      ['terms', 'customer'],
      ['admin-overview'],
    ];
    for (const key of userKeys) {
      assert.equal(isUserScopedQueryKey(key), true, JSON.stringify(key));
    }
  });
});

describe('refreshAuthQueries and clearUserQueryCache', () => {
  it('removes all inactive user-scoped cache on sign-in, refetches active user queries, and preserves public data', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
    let meCalls = 0;
    let currentMe = { id: 'u1', role: 'customer' };
    const meOpts = {
      queryKey: ['auth-me'],
      queryFn: async () => {
        meCalls++;
        return currentMe;
      },
    };

    await qc.fetchQuery(meOpts);
    qc.setQueryData(['wallet'], { balance: 99_000 });
    qc.setQueryData(['tickets'], [{ id: 't1' }]);
    qc.setQueryData(['notifications-page'], { pages: [{ items: [{ id: 'n1' }] }] });
    qc.setQueryData(['orders'], [{ id: 'o1' }]);
    qc.setQueryData(['courier-profile'], { fullName: 'Old Courier' });
    qc.setQueryData(['route', 35.7, 51.3, 35.8, 51.4], { distanceMeters: 1200 });
    qc.setQueryData(['pricing', 'two_wheel'], { basePrice: 15_000 });
    qc.setQueryData(['reverse-geocode', 35.7, 51.3], { label: 'میدان انقلاب' });
    qc.setQueryData(['support-contact'], { phone: '02100000000' });

    const obs = new QueryObserver(qc, meOpts);
    const unsub = obs.subscribe(() => {});

    currentMe = { id: 'u2', role: 'courier' };
    await refreshAuthQueries(qc);

    // Inactive user queries are completely gone.
    assert.equal(qc.getQueryData(['wallet']), undefined);
    assert.equal(qc.getQueryData(['tickets']), undefined);
    assert.equal(qc.getQueryData(['notifications-page']), undefined);
    assert.equal(qc.getQueryData(['orders']), undefined);
    assert.equal(qc.getQueryData(['courier-profile']), undefined);

    // Active auth-me refetched cleanly for u2.
    assert.equal(meCalls, 2);
    assert.deepEqual(obs.getCurrentResult().data, { id: 'u2', role: 'courier' });

    // Public queries stayed intact without flashing.
    assert.deepEqual(qc.getQueryData(['route', 35.7, 51.3, 35.8, 51.4]), { distanceMeters: 1200 });
    assert.deepEqual(qc.getQueryData(['pricing', 'two_wheel']), { basePrice: 15_000 });
    assert.deepEqual(qc.getQueryData(['reverse-geocode', 35.7, 51.3]), { label: 'میدان انقلاب' });
    assert.deepEqual(qc.getQueryData(['support-contact']), { phone: '02100000000' });

    unsub();
  });

  it('clears all user-scoped cache without refetching on logout and preserves public data', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
    let walletCalls = 0;
    const walletOpts = {
      queryKey: ['wallet'],
      queryFn: async () => {
        walletCalls++;
        return { balance: 50_000 };
      },
    };
    await qc.fetchQuery(walletOpts);
    qc.setQueryData(['tickets'], [{ id: 't1' }]);
    qc.setQueryData(['courier-profile'], { fullName: 'سفیر' });
    qc.setQueryData(['pricing', 'on_foot'], { basePrice: 10_000 });

    const obs = new QueryObserver(qc, walletOpts);
    const unsub = obs.subscribe(() => {});

    await clearUserQueryCache(qc);

    assert.equal(walletCalls, 1);
    assert.equal(obs.getCurrentResult().data, undefined);
    assert.equal(qc.getQueryData(['tickets']), undefined);
    assert.equal(qc.getQueryData(['courier-profile']), undefined);
    assert.deepEqual(qc.getQueryData(['pricing', 'on_foot']), { basePrice: 10_000 });

    unsub();
  });

  it('purges other user queries and stale auth-me data on missing session without looping auth-me', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: false } } });
    registerQueryClient(qc);
    let authed = true;
    let meCalls = 0;
    const meOpts = {
      queryKey: ['auth-me'],
      queryFn: async () => {
        meCalls++;
        if (!authed) {
          void clearUserQueryCache(undefined, { keepAuthMe: true, clearAuthMeData: true });
          throw new Error('401');
        }
        return { id: 'u1', role: 'customer' };
      },
    };

    await qc.fetchQuery(meOpts);
    qc.setQueryData(['wallet'], { balance: 25_000 });
    qc.setQueryData(['tickets'], [{ id: 't1' }]);
    qc.setQueryData(['route', 1, 2], { distanceMeters: 800 });

    const obs = new QueryObserver(qc, meOpts);
    const unsub = obs.subscribe(() => {});

    authed = false;
    await obs.refetch();

    assert.equal(meCalls, 2);
    assert.equal(obs.getCurrentResult().status, 'error');
    assert.equal(obs.getCurrentResult().data, undefined);
    assert.equal(qc.getQueryData(['wallet']), undefined);
    assert.equal(qc.getQueryData(['tickets']), undefined);
    assert.deepEqual(qc.getQueryData(['route', 1, 2]), { distanceMeters: 800 });

    unsub();
  });

  it('clears personal data (logout reason) and user cache during logoutAndRefresh even if logout request fails', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
    qc.setQueryData(['auth-me'], { id: 'u1' });
    qc.setQueryData(['tickets'], [{ id: 't1' }]);
    qc.setQueryData(['wallet'], { balance: 10_000 });
    qc.setQueryData(['support-contact'], { phone: '021' });

    const origFetch = globalThis.fetch;
    const origWindow = globalThis.window;
    let events = 0;
    const fakeWindow = {
      dispatchEvent: (ev: Event) => {
        if (ev.type === SESSION_EVENT) events++;
        return true;
      },
    };
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    (globalThis as unknown as { window: unknown }).window = fakeWindow;

    try {
      await assert.rejects(() => logoutAndRefresh(qc), /offline/);
    } finally {
      globalThis.fetch = origFetch;
      (globalThis as unknown as { window: unknown }).window = origWindow;
    }

    assert.ok(stubLog.includes('clearPersonalData:logout'));
    assert.equal(qc.getQueryData(['auth-me']), undefined);
    assert.equal(qc.getQueryData(['tickets']), undefined);
    assert.equal(qc.getQueryData(['wallet']), undefined);
    assert.deepEqual(qc.getQueryData(['support-contact']), { phone: '021' });
    assert.equal(events, 1);
  });
});
