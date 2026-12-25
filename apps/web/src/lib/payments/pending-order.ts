/**
 * Remembers which order a gateway payment was started for, so the return page can link back
 * to it even when the gateway answer carries no order id.
 */
const KEY = 'barrow:payment-order';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function rememberPaymentOrder(orderId: string): void {
  if (!UUID.test(orderId)) return;
  try {
    window.sessionStorage.setItem(KEY, orderId);
  } catch {
    /* Storage can be blocked; the return page then falls back to the orders list. */
  }
}

export function recallPaymentOrder(): string | null {
  try {
    const value = window.sessionStorage.getItem(KEY);
    return value && UUID.test(value) ? value : null;
  } catch {
    return null;
  }
}
