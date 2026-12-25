export type PaidBy = 'sender' | 'recipient';

export function courierPaymentLabel(input: {
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
}): string {
  if (input.paymentStatus === 'paid') return 'پرداخت شده';
  const who = input.paidBy === 'recipient' ? 'گیرنده' : 'فرستنده';
  if (input.paymentMethod === 'online') {
    return `در انتظار پرداخت آنلاین (${who})`;
  }
  if (input.paymentMethod === 'wallet') {
    return `پرداخت از کیف پول (${who})`;
  }
  if (input.paymentMethod === 'cash') {
    return `نقدی هنگام تحویل (${who})`;
  }
  return 'پرداخت پس از قبول سفیر';
}

const PAY_AFTER_ACCEPT = new Set(['matched', 'picked_up', 'weight_dispute_pending', 'in_transit']);

/** Sender still has to pick online or cash, and the courier has already accepted. */
export function needsPaymentChoice(input: {
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
}): boolean {
  if (input.paymentStatus === 'paid') return false;
  if (input.paidBy === 'recipient') return false;
  if (input.paymentMethod === 'cash' || input.paymentMethod === 'online') return false;
  return PAY_AFTER_ACCEPT.has(input.status ?? '');
}

export function needsOnlinePayAfterAccept(input: {
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
}): boolean {
  if (input.paymentStatus === 'paid') return false;
  if (input.paymentMethod !== 'online') return false;
  if (input.paidBy === 'recipient') return false;
  return PAY_AFTER_ACCEPT.has(input.status ?? '');
}

/** Sender wallet pay is paused. Courier settlement still uses the courier wallet. */
export function needsWalletPayAfterAccept(_input: {
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
}): boolean {
  return false;
}

/**
 * What the sender still owes on an order: the server's amountDue when present, else the fare.
 * Zero once paid.
 */
export function amountStillDue(order: {
  paymentStatus?: string | null;
  amountDue?: number | null;
  finalPrice?: number | null;
  quotedPrice?: number | null;
}): number {
  if (order.paymentStatus === 'paid' || order.paymentStatus === 'verified') return 0;
  if (typeof order.amountDue === 'number' && Number.isFinite(order.amountDue)) return Math.max(0, order.amountDue);
  const fare = order.finalPrice != null && order.finalPrice > 0 ? order.finalPrice : order.quotedPrice;
  return fare != null && fare > 0 ? fare : 0;
}
