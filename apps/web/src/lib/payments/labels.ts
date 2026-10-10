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

/** Sender can settle with wallet after accept, unless cash was already chosen. */
export function needsWalletPayAfterAccept(input: {
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
}): boolean {
  if (input.paymentStatus === 'paid') return false;
  if (input.paidBy === 'recipient') return false;
  if (input.paymentMethod === 'cash') return false;
  return PAY_AFTER_ACCEPT.has(input.status ?? '');
}
