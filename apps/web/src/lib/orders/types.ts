/** The order JSON the API returns to a participant. Only the fields the customer pages read. */
export type OrderParty = { name?: string; phone?: string; photo?: string };

import type { SenderDispatch } from './dispatch-text';

/** completedTrips: counted from delivered orders, 0 is real. */
export type OrderCourier = OrderParty & { tier?: string; completedTrips?: number | null; vehicle?: { title: string; color?: string } | null };

export type OrderDispute = {
  id?: string;
  originalWeightKg: number;
  flaggedWeightKg: number;
  originalPrice: number;
  revisedPrice: number;
  customerDecision: string;
  decidedAt?: string | null;
};

export type OrderView = {
  id: string;
  orderNumber: string;
  tier: string;
  status: string;
  originAddress: string;
  destinationAddress: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  walkingDistanceM?: number | null;
  /** On foot only, for pickup to destination; absent on older orders. */
  walkingDurationSec?: number | null;
  parcelDescription?: string;
  declaredWeightKg?: number;
  quotedPrice?: number | null;
  finalPrice?: number | null;
  amountDue?: number | null;
  paidAmount?: number | null;
  cashCollected?: number | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  sender?: OrderParty | null;
  recipient?: OrderParty | null;
  courier?: OrderCourier | null;
  dispute?: OrderDispute | null;
  createdAt: string;
  matchedAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  /** Sender only, while `placed` with dispatch on. */
  dispatch?: SenderDispatch;
};
