/**
 * Turns the ZarinPal return into one of four outcomes:
 * success, failed (the bank said no), cancelled (the person backed out or a refund was queued)
 * and pending (the gateway answer has not arrived yet: we are checking again, nobody pays again).
 */
export type VerifyKind = 'success' | 'failed' | 'cancelled' | 'pending';

export type VerifyResult = { status: string; refId?: string; orderId?: string; code?: string; message?: string };

export type CallbackResult = {
  kind: VerifyKind;
  refId?: string;
  orderId?: string;
  message?: string;
};

export const PAYMENT_CHECK_PENDING = 'payment_check_pending';

function isCancelStatus(status: string): boolean {
  return status === 'NOK' || status === 'Canceled' || status === 'Cancelled';
}

export async function verifyPaymentCallback(opts: {
  authority: string | null;
  status: string | null;
  verify: (authority: string, status: string) => Promise<VerifyResult>;
}): Promise<CallbackResult> {
  const authority = opts.authority?.trim() ?? '';
  if (!authority) {
    return { kind: 'failed', message: 'کد پرداخت در آدرس نیست. از صفحه سفارش دوباره تلاش کنید.' };
  }
  const status = opts.status || 'OK';

  const run = () => opts.verify(authority, status);
  let data: VerifyResult;
  try {
    data = await run();
  } catch {
    try {
      data = await run();
    } catch {
      // We could not reach the server, so the outcome is unknown: check again rather than claim a failure.
      if (isCancelStatus(status)) return { kind: 'cancelled' };
      return { kind: 'pending' };
    }
  }

  if (data.status === 'success') {
    return { kind: 'success', refId: data.refId, orderId: data.orderId, message: data.message };
  }
  if (data.code === PAYMENT_CHECK_PENDING) {
    return { kind: 'pending', orderId: data.orderId, message: data.message };
  }
  if (data.status === 'cancelled' || isCancelStatus(status)) {
    return { kind: 'cancelled', orderId: data.orderId, message: data.message };
  }
  return { kind: 'failed', orderId: data.orderId, message: data.message };
}

/** Delays between checks while the result is pending. Null means stop and show the order instead. */
const RECHECK_MS = [3_000, 5_000, 8_000, 12_000, 15_000, 15_000, 20_000, 20_000, 30_000, 30_000, 30_000, 30_000];

export function paymentRecheckDelay(attempt: number): number | null {
  if (attempt < 0 || attempt >= RECHECK_MS.length) return null;
  return RECHECK_MS[attempt];
}
