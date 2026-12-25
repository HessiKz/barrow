import type { QueryClient } from '@tanstack/react-query';
import { shouldForgetOnExpiry } from '@/lib/auth/expiry';
import { clearUserQueryCache } from '@/lib/auth/session-sync';
import { clearCourierKycDraft } from '@/lib/courier/kyc-draft';
import { clearRecentPlaces } from '@/lib/maps/search';
import { clearOrderDraft } from '@/lib/store/order-draft';

/** Which account the draft and recent places on this device belong to. */
const OWNER_KEY = 'barrow.data.owner';
let firstCheck = true;

export type ClearPersonalDataReason = 'logout' | 'expiry' | 'account-switch';

function readOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

/**
 * Removes addresses and recipient details, so the next person on this phone sees none.
 * The courier registration draft is cleared on logout (and account switch), not on
 * mid-registration session expiry by the same person.
 */
export function clearPersonalData(reason: ClearPersonalDataReason = 'logout') {
  clearOrderDraft();
  clearRecentPlaces();
  if (reason !== 'expiry') clearCourierKycDraft();
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {
    /* storage blocked */
  }
}

/** The server said who is signed in. A different account starts clean. */
export function sessionSeen(userId: string, qc?: QueryClient) {
  firstCheck = false;
  const owner = readOwner();
  if (owner && owner !== userId) {
    clearPersonalData('account-switch');
    void clearUserQueryCache(qc, { keepAuthMe: true });
  }
  try {
    localStorage.setItem(OWNER_KEY, userId);
  } catch {
    /* storage blocked */
  }
}

/** The server said nobody is signed in: a session may have expired. */
export function sessionMissing(qc?: QueryClient) {
  const forget = shouldForgetOnExpiry({ owner: readOwner(), pathname: window.location.pathname, firstCheck });
  firstCheck = false;
  if (forget) clearPersonalData('expiry');
  void clearUserQueryCache(qc, { keepAuthMe: true, clearAuthMeData: true });
}
