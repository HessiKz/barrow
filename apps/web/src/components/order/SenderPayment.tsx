'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { formatToman, roundToman } from '@barrow/types';
import { courierPaymentLabel, needsOnlinePayAfterAccept, needsPaymentChoice, needsWalletPayAfterAccept } from '@/lib/payments/labels';

type PayOrder = {
  id: string;
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  paidBy?: string | null;
  quotedPrice?: number | null;
};

export function SenderPayment({ order }: { order: PayOrder }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'online' | 'cash' | 'wallet' | null>(null);
  const choice = needsPaymentChoice(order);
  const online = needsOnlinePayAfterAccept(order);
  const walletPay = needsWalletPayAfterAccept(order);
  const label = courierPaymentLabel(order);
  const displayPrice =
    order.quotedPrice != null && Number.isFinite(order.quotedPrice)
      ? roundToman(order.quotedPrice)
      : null;

  const payOnline = async () => {
    setError('');
    setBusy('online');
    try {
      const r = await fetch('/api/payments/zarinpal/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id }),
      });
      const data = await r.json();
      if (!r.ok || !data.paymentUrl) {
        throw new Error(data.error ?? 'اتصال به درگاه ناموفق بود');
      }
      window.location.href = data.paymentUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'پرداخت ناموفق بود');
      setBusy(null);
    }
  };

  const payWallet = async () => {
    setError('');
    setBusy('wallet');
    try {
      const r = await fetch(`/api/orders/${order.id}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: 'wallet' }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? 'پرداخت از کیف پول ناموفق بود');
      await queryClient.invalidateQueries({ queryKey: ['order', order.id] });
      await queryClient.invalidateQueries({ queryKey: ['wallet'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'پرداخت از کیف پول ناموفق بود');
    } finally {
      setBusy(null);
    }
  };

  const payCash = async () => {
    setError('');
    setBusy('cash');
    try {
      const r = await fetch(`/api/orders/${order.id}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: 'cash' }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? 'ثبت پرداخت نقدی ناموفق بود');
      await queryClient.invalidateQueries({ queryKey: ['order', order.id] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ثبت پرداخت نقدی ناموفق بود');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="bx-row-sub" style={{ fontWeight: 800, color: 'var(--accent-600)' }}>
        {label}
        {displayPrice != null ? ` · ${formatToman(displayPrice)}` : ''}
      </div>
      {choice ? (
        <p className="bx-row-sub" style={{ marginTop: 8 }}>
          سفیر بسته را قبول کرد. روش پرداخت را انتخاب کنید.
        </p>
      ) : null}
      {choice || online ? (
        <button
          type="button"
          className="bx-btn"
          style={{ width: '100%', marginTop: 12, minHeight: 48 }}
          disabled={busy != null}
          onClick={payOnline}
        >
          {busy === 'online' ? 'در حال اتصال به درگاه…' : 'پرداخت آنلاین'}
        </button>
      ) : null}
      {walletPay ? (
        <button
          type="button"
          className="bx-btn bx-btn-ghost"
          style={{ width: '100%', marginTop: 8, minHeight: 46 }}
          disabled={busy != null}
          onClick={() => void payWallet()}
        >
          {busy === 'wallet' ? 'در حال برداشت از کیف پول…' : 'پرداخت از کیف پول'}
        </button>
      ) : null}
      {choice ? (
        <button
          type="button"
          className="bx-btn bx-btn-ghost"
          style={{ width: '100%', marginTop: 8, minHeight: 46 }}
          disabled={busy != null}
          onClick={payCash}
        >
          {busy === 'cash' ? 'در حال ثبت…' : 'نقدی به سفیر'}
        </button>
      ) : null}
      {error ? <div className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 8 }}>{error}</div> : null}
    </div>
  );
}
