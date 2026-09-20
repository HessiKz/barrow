export type VerifyKind = 'success' | 'failed' | 'cancelled';

export type VerifyResult = { status: string; refId?: string; orderId?: string };

export async function verifyPaymentCallback(opts: {
  authority: string | null;
  status: string | null;
  verify: (authority: string, status: string) => Promise<VerifyResult>;
}): Promise<{ kind: VerifyKind; refId?: string; orderId?: string }> {
  const authority = opts.authority?.trim() ?? '';
  if (!authority) {
    return { kind: 'failed' };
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
      if (status === 'NOK' || status === 'Canceled' || status === 'Cancelled') {
        return { kind: 'cancelled' };
      }
      return { kind: 'failed' };
    }
  }

  if (data.status === 'success') {
    return { kind: 'success', refId: data.refId, orderId: data.orderId };
  }
  if (data.status === 'cancelled' || status === 'NOK' || status === 'Canceled') {
    return { kind: 'cancelled' };
  }
  return { kind: 'failed' };
}
