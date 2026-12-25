import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  clearCourierKycDraft,
  courierPostLoginPath,
  isValidIranianNationalId,
  loadCourierKycDraft,
  saveCourierKycDraft,
} from './kyc-draft.ts';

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

const sessionStore = makeStorage();

describe('courier kyc-draft helpers', () => {
  beforeEach(() => {
    sessionStore.clear();
    (globalThis as unknown as { window: unknown }).window = {};
    (globalThis as unknown as { sessionStorage: ReturnType<typeof makeStorage> }).sessionStorage = sessionStore;
  });

  it('saves, loads, and clears the courier KYC draft safely', () => {
    assert.equal(loadCourierKycDraft(), null);
    saveCourierKycDraft({ fullName: 'رضا محمدی', tier: 'on_foot' });
    assert.equal(loadCourierKycDraft()?.fullName, 'رضا محمدی');
    assert.equal(loadCourierKycDraft()?.tier, 'on_foot');

    clearCourierKycDraft();
    assert.equal(loadCourierKycDraft(), null);
  });

  it('does not throw when window is undefined or sessionStorage is blocked', () => {
    (globalThis as unknown as { window: unknown }).window = undefined;
    assert.doesNotThrow(() => clearCourierKycDraft());
    assert.equal(loadCourierKycDraft(), null);

    (globalThis as unknown as { window: unknown }).window = {};
    (globalThis as unknown as { sessionStorage: unknown }).sessionStorage = {
      removeItem: () => {
        throw new Error('blocked');
      },
      getItem: () => {
        throw new Error('blocked');
      },
    };
    assert.doesNotThrow(() => clearCourierKycDraft());
    assert.equal(loadCourierKycDraft(), null);
  });

  it('routes couriers after login based on KYC status', () => {
    assert.equal(courierPostLoginPath(null), '/courier/register/kyc');
    assert.equal(courierPostLoginPath({ kycStatus: 'approved' }), '/courier');
    assert.equal(courierPostLoginPath({ kycStatus: 'rejected' }), '/courier/kyc/rejected');
    assert.equal(courierPostLoginPath({ kycStatus: 'pending', submitted: false }), '/courier/register/kyc');
    assert.equal(courierPostLoginPath({ kycStatus: 'pending', submitted: true }), '/courier');
  });

  it('validates Iranian national IDs', () => {
    assert.equal(isValidIranianNationalId('0012345679'), true);
    assert.equal(isValidIranianNationalId('1111111111'), false);
    assert.equal(isValidIranianNationalId('12345'), false);
  });
});
