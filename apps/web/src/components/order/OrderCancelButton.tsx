'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { apiFetch, errorMessage } from '@/lib/http/api';
import styles from './order.module.css';

const CANCELABLE = new Set(['placed', 'matched', 'picked_up', 'weight_dispute_pending', 'in_transit']);

export function canCancelOrder(status?: string | null): boolean {
  return CANCELABLE.has(status || '');
}

/** Cancel with a confirmation. The confirm button is the verb of the action. */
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!canCancelOrder(status)) return null;

  const cancel = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/orders/${orderId}/status`, { json: { status: 'cancelled' } });
      setOpen(false);
      // Move on at once: the pages refetch when they mount, so no screen waits for these.
      void Promise.all(
        ['order', 'orders', 'courier-orders', 'orders-available'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      );
      onCancelled?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="danger-ghost"
        block
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        لغو سفارش
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => void cancel()}
        title="سفارش لغو شود؟"
        description={hint || 'بعد از لغو، سفارش دیگر ادامه پیدا نمی‌کند.'}
        confirmLabel={busy ? 'در حال لغو…' : 'بله، لغو کن'}
        cancelLabel="انصراف"
        danger
        loading={busy}
      >
        {error ? (
          <p role="alert" className={styles.payNote + ' is-error'}>
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
