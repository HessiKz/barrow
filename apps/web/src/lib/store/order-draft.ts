'use client';

import { create } from 'zustand';
import type { SearchResult } from '@/lib/maps/search';

export type Tier = 'four_wheel' | 'hand_cart' | 'two_wheel' | 'on_foot';

interface Draft {
  origin?: SearchResult;
  destination?: SearchResult;
  tier?: Tier;
  parcelDescription: string;
  declaredWeightKg: number;
  recipientName: string;
  recipientPhone: string;
  paymentMethod: 'online' | 'cash' | 'wallet';
  paidBy: 'sender' | 'recipient';
  orderId?: string;
  walkingDistanceM?: number;
  setOrigin: (r: SearchResult) => void;
  setDestination: (r: SearchResult) => void;
  setTier: (t: Tier) => void;
  setParcel: (desc: string, weight: number) => void;
  setRecipient: (name: string, phone: string) => void;
  setPayment: (m: 'online' | 'cash' | 'wallet') => void;
  setPaidBy: (p: 'sender' | 'recipient') => void;
  setOrderId: (id: string) => void;
  setWalkingDistanceM: (m: number) => void;
  reset: () => void;
}

export const useOrderDraft = create<Draft>((set) => ({
  parcelDescription: '',
  declaredWeightKg: 1,
  recipientName: '',
  recipientPhone: '',
  paymentMethod: 'online',
  paidBy: 'sender',
  setOrigin: (origin) => set({ origin }),
  setDestination: (destination) => set({ destination }),
  setTier: (tier) => set({ tier }),
  setParcel: (parcelDescription, declaredWeightKg) => set({ parcelDescription, declaredWeightKg }),
  setRecipient: (recipientName, recipientPhone) => set({ recipientName, recipientPhone }),
  setPayment: (paymentMethod) => set({ paymentMethod }),
  setPaidBy: (paidBy) =>
    set((s) => ({
      paidBy,
      paymentMethod: paidBy === 'recipient' ? 'cash' : s.paymentMethod === 'wallet' ? 'online' : s.paymentMethod,
    })),
  setOrderId: (orderId) => set({ orderId }),
  setWalkingDistanceM: (walkingDistanceM) => set({ walkingDistanceM }),
  reset: () =>
    set({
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
      walkingDistanceM: undefined,
    }),
}));
