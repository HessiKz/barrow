import type { SenderDispatch } from '@/lib/orders/dispatch-text';
import type { Tier } from '@/lib/store/order-draft';

/** The fields of the API's order that these pages read. */
export type OrderRecord = {
  id: string;
  orderNumber: string;
  status: string;
  tier: Tier;
  originAddress: string;
  originLat: number;
  originLng: number;
  destinationAddress: string;
  destLat: number;
  destLng: number;
  walkingDistanceM?: number;
  parcelDescription: string;
  declaredWeightKg: number;
  quotedPrice: number;
  paidBy?: 'sender' | 'recipient';
  recipientName?: string;
  recipientPhone?: string;
  cancellationReason?: string;
  createdAt: string;
  matchedAt?: string | null;
  /** Once a courier has the order; only the order detail carries it. */
  courier?: { name?: string; phone?: string; photo?: string } | null;
  /** The time the courier took the parcel; absent until it happened. */
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  /** Only while an unpaid search for a courier will time out. */
  searchWaitMinutes?: number;
  searchExpiresAt?: string;
  /** While `placed` with dispatch on. */
  dispatch?: SenderDispatch;
  paymentStatus?: string | null;
};
