/** Who pays the fare, and how, in words. Only what the order says; no invented method. */
const PAYMENT_METHOD_LABEL: Record<string, string> = { online: 'آنلاین', cash: 'نقدی', wallet: 'کیف پول' };

export function payerLine(order: { paidBy?: string | null; paymentMethod?: string | null }): string {
  const who = order.paidBy === 'recipient' ? 'گیرنده می‌پردازد' : 'فرستنده می‌پردازد';
  const how = PAYMENT_METHOD_LABEL[order.paymentMethod ?? ''];
  return how ? `${how}، ${who}` : who;
}

/** The payment line of the bill: «نقدی، پرداخت شد» once paid, otherwise who still has to pay. */
export function paymentLine(order: { paidBy?: string | null; paymentMethod?: string | null; paymentStatus?: string | null }): string {
  const paid = order.paymentStatus === 'paid' || order.paymentStatus === 'verified';
  if (!paid) return payerLine(order);
  const how = PAYMENT_METHOD_LABEL[order.paymentMethod ?? ''];
  return how ? `${how}، پرداخت شد` : 'پرداخت شد';
}
