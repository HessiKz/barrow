'use client';

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SESSION_EVENT } from '@/lib/auth/session-sync';
import type { SearchResult } from '@/lib/maps/search';

export type Tier = 'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot';

interface DraftData {
  origin?: SearchResult;
  destination?: SearchResult;
  tier?: Tier;
  parcelDescription: string;
  declaredWeightKg: number;
  recipientName: string;
  recipientPhone: string;
  paymentMethod: 'online' | 'cash' | 'wallet';
  paidBy: 'sender' | 'recipient';
  /** The order this draft became. Kept after the draft is cleared, for /order/placed. */
  orderId?: string;
  /** Names the attempt to create `requestFor`, so a resend cannot make a second order. */
  requestId?: string;
  requestFor?: string;
  walkingDistanceM?: number;
  /** Signed-in account the draft belongs to; a guest's draft has none. */
  ownerId?: string;
}

interface Draft extends DraftData {
  setOrigin: (r: SearchResult) => void;
  setDestination: (r: SearchResult) => void;
  setTier: (t: Tier) => void;
  setParcel: (desc: string, weight: number) => void;
  setRecipient: (name: string, phone: string) => void;
  setPayment: (m: 'online' | 'cash' | 'wallet') => void;
  setPaidBy: (p: 'sender' | 'recipient') => void;
  setOrderId: (id: string) => void;
  setWalkingDistanceM: (m: number) => void;
  /** The id for this exact request body: kept while it is resent, new once anything in it changes. */
  requestIdFor: (body: string) => string;
  /** The order was created: clear everything the user typed, keep what `placed` needs. */
  placed: (orderId: string) => void;
  reset: () => void;
}

const EMPTY: DraftData = {
  origin: undefined,
  destination: undefined,
  tier: undefined,
  parcelDescription: '',
  declaredWeightKg: 1,
  recipientName: '',
  recipientPhone: '',
  paymentMethod: 'online',
  paidBy: 'sender',
  orderId: undefined,
  requestId: undefined,
  requestFor: undefined,
  walkingDistanceM: undefined,
  ownerId: undefined,
};

/** Session storage can be missing (server) or blocked; the draft then lives in memory. */
const memory = new Map<string, string>();
const safeStorage = {
  getItem: (key: string) => {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  setItem: (key: string, value: string) => {
    try {
      window.sessionStorage.setItem(key, value);
    } catch {
      memory.set(key, value);
    }
  },
  removeItem: (key: string) => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      memory.delete(key);
    }
  },
};

/** `randomUUID` only exists on secure origins (and newer browsers). */
function newRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const random = () => Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${random()}-${random()}`;
}

export const useOrderDraft = create<Draft>()(
  persist(
    (set, get) => ({
      ...EMPTY,
      setOrigin: (origin) => set({ origin }),
      setDestination: (destination) => set({ destination }),
      setTier: (tier) => set({ tier }),
      setParcel: (parcelDescription, declaredWeightKg) => set({ parcelDescription, declaredWeightKg }),
      setRecipient: (recipientName, recipientPhone) => set({ recipientName, recipientPhone }),
      setPayment: (paymentMethod) => set({ paymentMethod }),
      setPaidBy: (paidBy) =>
        set((s) => ({ paidBy, paymentMethod: paidBy === 'recipient' ? 'cash' : s.paymentMethod })),
      setOrderId: (orderId) => set({ orderId }),
      setWalkingDistanceM: (walkingDistanceM) => set({ walkingDistanceM }),
      requestIdFor: (body) => {
        const { requestId, requestFor } = get();
        if (requestId && requestFor === body) return requestId;
        const next = newRequestId();
        set({ requestId: next, requestFor: body });
        return next;
      },
      placed: (orderId) => set((s) => ({ ...EMPTY, ownerId: s.ownerId, orderId })),
      reset: () => set({ ...EMPTY }),
    }),
    { name: 'barrow.order-draft', version: 1, storage: createJSONStorage(() => safeStorage) },
  ),
);

export function clearOrderDraft() {
  useOrderDraft.getState().reset();
}

// The session event fires on sign-in and sign-out. Only a sign-out answers 401.
if (typeof window !== 'undefined') {
  window.addEventListener(SESSION_EVENT, () => {
    if (!useOrderDraft.getState().ownerId) return;
    void fetch('/api/auth/me').then((r) => {
      if (r.status === 401) clearOrderDraft();
    }, () => undefined);
  });
}

/**
 * False on the server and on the first client render, so markup that depends on
 * the stored draft never mismatches.
 */
export function useDraftReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}

/**
 * Keeps a draft from crossing accounts. `userId` is undefined while unknown and
 * null for a guest.
 */
export function useDraftOwner(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    const s = useOrderDraft.getState();
    if (s.ownerId && s.ownerId !== userId) s.reset();
    useOrderDraft.setState({ ownerId: userId });
  }, [userId]);
}

/** Where to send someone who opened a step the draft is not ready for; null when complete. */
export function missingStepHref(d: Pick<DraftData, 'origin' | 'destination' | 'tier'>): string | null {
  if (!d.origin) return '/order?step=origin';
  if (!d.destination) return '/order?step=dest';
  if (!d.tier) return '/order?step=service';
  return null;
}
