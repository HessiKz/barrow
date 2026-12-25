import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, it } from 'node:test';
import { QueryClient } from '@tanstack/react-query';

const webSrc = path.resolve(import.meta.dirname, '../..');

const calls = {
  clearOrderDraft: 0,
  clearRecentPlaces: 0,
};

// Wire @/ aliases and stub React/Zustand UI modules so personal-data.ts runs directly under node --test.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/maps/search') return { url: 'stub://maps-search', shortCircuit: true };
    if (specifier === '@/lib/store/order-draft') return { url: 'stub://order-draft', shortCircuit: true };
    if (specifier.startsWith('@/')) {
      const target = path.join(webSrc, `${specifier.slice(2)}.ts`);
      return { url: pathToFileURL(target).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub://maps-search') {
      return {
        format: 'module',
        source: 'export function clearRecentPlaces() { globalThis.__pdCalls.clearRecentPlaces++; }',
        shortCircuit: true,
      };
    }
    if (url === 'stub://order-draft') {
      return {
        format: 'module',
        source: 'export function clearOrderDraft() { globalThis.__pdCalls.clearOrderDraft++; }',
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

(globalThis as unknown as { __pdCalls: typeof calls }).__pdCalls = calls;

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

const localStore = makeStorage();
const sessionStore = makeStorage();
let pathname = '/dashboard';

(globalThis as unknown as { localStorage: ReturnType<typeof makeStorage> }).localStorage = localStore;
(globalThis as unknown as { sessionStorage: ReturnType<typeof makeStorage> }).sessionStorage = sessionStore;
(globalThis as unknown as { window: unknown }).window = {
  get location() {
    return { pathname };
  },
  dispatchEvent: () => true,
};

const { clearPersonalData, sessionMissing, sessionSeen } = await import('./personal-data.ts');
const { loadCourierKycDraft, saveCourierKycDraft } = await import('../courier/kyc-draft.ts');
const { registerQueryClient } = await import('./session-sync.ts');

describe('personal-data and kyc-draft lifecycle', () => {
  beforeEach(() => {
    localStore.clear();
    sessionStore.clear();
    calls.clearOrderDraft = 0;
    calls.clearRecentPlaces = 0;
    pathname = '/dashboard';
    registerQueryClient(null);
  });

  it('clears kyc-draft on logout so the next person on the device never sees it', () => {
    localStore.setItem('barrow.data.owner', 'u1');
    saveCourierKycDraft({ fullName: 'سفیر اول', nationalIdNumber: '0012345678' });

    clearPersonalData('logout');

    assert.equal(loadCourierKycDraft(), null);
    assert.equal(localStore.getItem('barrow.data.owner'), null);
    assert.equal(calls.clearOrderDraft, 1);
    assert.equal(calls.clearRecentPlaces, 1);
  });

  it('preserves kyc-draft on mid-registration expiry while still purging user-scoped query cache', () => {
    const qc = new QueryClient();
    registerQueryClient(qc);
    qc.setQueryData(['auth-me'], { id: 'u1', role: 'courier' });
    qc.setQueryData(['courier-profile'], { fullName: 'سفیر اول' });
    qc.setQueryData(['tickets'], [{ id: 't1' }]);
    qc.setQueryData(['pricing', 'two_wheel'], { basePrice: 15_000 });

    sessionSeen('u1', qc);
    saveCourierKycDraft({ fullName: 'سفیر اول', nationalIdNumber: '0012345678' });
    pathname = '/courier/register/kyc';

    sessionMissing();

    // KYC draft survives expiry so the same courier does not lose registration progress.
    assert.equal(loadCourierKycDraft()?.fullName, 'سفیر اول');
    // User-scoped cache is cleared; public cache remains.
    assert.equal(qc.getQueryData(['courier-profile']), undefined);
    assert.equal(qc.getQueryData(['tickets']), undefined);
    assert.equal(qc.getQueryData(['auth-me']), undefined);
    assert.deepEqual(qc.getQueryData(['pricing', 'two_wheel']), { basePrice: 15_000 });
  });

  it('does not wipe a guest order draft when a guest gets 401 or then signs in', () => {
    const qc = new QueryClient();
    registerQueryClient(qc);
    qc.setQueryData(['route', 35.7, 51.3], { distanceMeters: 1500 });
    pathname = '/order/details';

    // Guest hits 401 before sign-in
    sessionMissing();
    assert.equal(calls.clearOrderDraft, 0);
    assert.deepEqual(qc.getQueryData(['route', 35.7, 51.3]), { distanceMeters: 1500 });

    // Guest signs in as u11
    sessionSeen('u11', qc);
    assert.equal(calls.clearOrderDraft, 0);
    assert.equal(localStore.getItem('barrow.data.owner'), 'u11');
  });

  it('clears personal data, kyc-draft, and user cache when a different account is seen', () => {
    const qc = new QueryClient();
    registerQueryClient(qc);
    sessionSeen('u1', qc);
    saveCourierKycDraft({ fullName: 'سفیر اول', nationalIdNumber: '0012345678' });
    qc.setQueryData(['wallet'], { balance: 80_000 });
    qc.setQueryData(['support-contact'], { phone: '021' });

    sessionSeen('u2', qc);

    assert.equal(calls.clearOrderDraft, 1);
    assert.equal(calls.clearRecentPlaces, 1);
    assert.equal(loadCourierKycDraft(), null);
    assert.equal(localStore.getItem('barrow.data.owner'), 'u2');
    assert.equal(qc.getQueryData(['wallet']), undefined);
    assert.deepEqual(qc.getQueryData(['support-contact']), { phone: '021' });
  });
});
