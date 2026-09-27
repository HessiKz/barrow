'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Sheet } from '@/components/shared/Sheet';

const CANCELABLE = new Set([
  'placed',
  'matched',
  'picked_up',
  'weight_dispute_pending',
  'in_transit',
]);

export function canCancelOrder(status?: string | null): boolean {
  return CANCELABLE.has(status || '');
}

export function OrderCancelButton({
  orderId,
  status,
  hint,
  onCancelled,
}: {
  orderId: string;
  status?: string | null;
  hint?: string;
  onCancelled?: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const cancel = useMutation({
    mutationFn: async () => {
      const r = await fetch(`/api/orders/${orderId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(body.error || 'لغو نشد');
      return body;
    },
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['order', orderId] });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['courier-orders'] });
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
      onCancelled?.();
    },
  });

  if (!canCancelOrder(status)) return null;

  return (
    <>
      <button
        type="button"
        className="bx-btn bx-btn-ghost is-danger"
        style={{ width: '100%', minHeight: 46, marginTop: 12 }}
        onClick={() => setOpen(true)}
      >
        لغو سفارش
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="لغو سفارش"
        footer={
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="bx-btn bx-btn-ghost" style={{ flex: 1 }} onClick={() => setOpen(false)}>
              انصراف
            </button>
            <button
              type="button"
              className="bx-btn is-danger"
              style={{ flex: 1 }}
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              {cancel.isPending ? 'در حال لغو…' : 'بله، لغو شود'}
            </button>
          </div>
        }
      >
        <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600, lineHeight: 1.7, color: 'var(--ink-800)' }}>
          {hint || 'این سفارش لغو شود؟ بعد از لغو دیگر قابل ادامه نیست.'}
        </p>
        {cancel.isError ? <p className="order-error">{(cancel.error as Error).message}</p> : null}
      </Sheet>
    </>
  );
}
