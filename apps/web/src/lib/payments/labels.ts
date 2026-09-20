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
  return `نقدی هنگام تحویل (${who})`;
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
  return input.status === 'matched' || input.status === 'picked_up' || input.status === 'weight_dispute_pending' || input.status === 'in_transit';
}
