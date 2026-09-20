'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useOrderDraft } from '@/lib/store/order-draft';
import { formatToman, roundToman } from '@barrow/types';

export default function PaymentPage() {
  const router = useRouter();
  const {
    origin,
    destination,
    tier,
    parcelDescription,
    declaredWeightKg,
    paymentMethod,
    paidBy,
    walkingDistanceM,
    setPayment,
    setPaidBy,
    setOrderId,
  } = useOrderDraft();

  const { data: pricing } = useQuery({
    queryKey: ['pricing', tier],
    queryFn: async () => {
      if (!tier) return null;
      const r = await fetch(`/api/orders/pricing?tier=${tier}`);
      if (!r.ok) return null;
      return r.json();
    },
    enabled: !!tier,
  });

  const estimatedPrice = useMemo(() => {
    if (!pricing) return null;
    const km = (walkingDistanceM || 0) / 1000;
    let p = (pricing.baseFee ?? 0) + Math.round(km * (pricing.perKmRate ?? 0));
    if (pricing.minFee != null && p < pricing.minFee) p = pricing.minFee;
    return roundToman(p);
  }, [pricing, walkingDistanceM]);

  const create = useMutation({
    mutationFn: async () => {
      const method = paidBy === 'recipient' ? 'cash' : paymentMethod === 'online' ? 'online' : 'cash';
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier,
          originAddress: origin?.label,
          originLat: origin?.lat,
          originLng: origin?.lng,
          destAddress: destination?.label,
          destLat: destination?.lat,
          destLng: destination?.lng,
          parcelDescription,
          declaredWeightKg,
          paymentMethod: method,
          paidBy,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'خطا در ثبت سفارش');
      return data;
    },
    onSuccess: async (data) => {
      setOrderId(data.id);
      router.push('/order/placed');
    },
  });

  const payers = [
    { key: 'sender' as const, label: 'فرستنده پرداخت می‌کند', desc: 'بعد از قبول سفیر، خودتان تسویه می‌کنید' },
    { key: 'recipient' as const, label: 'گیرنده پرداخت می‌کند', desc: 'نقدی هنگام تحویل در مقصد' },
  ];

  const methods =
    paidBy === 'recipient'
      ? [{ key: 'cash' as const, label: 'نقدی هنگام تحویل', desc: 'سفیر مبلغ را از گیرنده می‌گیرد' }]
      : [
          { key: 'online' as const, label: 'پرداخت آنلاین', desc: 'زرین‌پال؛ بعد از قبول سفیر' },
          { key: 'cash' as const, label: 'نقدی به سفیر', desc: 'هنگام دریافت بار در مبدأ' },
        ];

  return (
    <div className="order-flow-page">
      <header className="order-flow-header">
        <button type="button" className="order-sheet-back" onClick={() => router.back()} aria-label="بازگشت">
          ‹
        </button>
        <h1 className="order-flow-title">پرداخت</h1>
        <span style={{ width: 28 }} />
      </header>

      <div className="order-flow-body animate-sheet-in">
        <p className="field-label" style={{ marginTop: 0 }}>
          چه کسی هزینه را می‌دهد؟
        </p>
        <div className="pay-list">
          {payers.map((m) => {
            const active = paidBy === m.key;
            return (
              <button
                key={m.key}
                type="button"
                className={`pay-option${active ? ' is-active' : ''}`}
                onClick={() => setPaidBy(m.key)}
              >
                <span className="pay-option-text">
                  <span className="pay-option-label">{m.label}</span>
                  <span className="pay-option-desc">{m.desc}</span>
                </span>
                <span className={`pay-check${active ? ' is-on' : ''}`} aria-hidden>
                  {active ? '✓' : ''}
                </span>
              </button>
            );
          })}
        </div>

        <p className="field-label">روش پرداخت</p>
        <div className="pay-list">
          {methods.map((m) => {
            const active = (paidBy === 'recipient' ? 'cash' : paymentMethod) === m.key;
            return (
              <button
                key={m.key}
                type="button"
                className={`pay-option${active ? ' is-active' : ''}`}
                onClick={() => setPayment(m.key)}
              >
                <span className="pay-option-text">
                  <span className="pay-option-label">{m.label}</span>
                  <span className="pay-option-desc">{m.desc}</span>
                </span>
                <span className={`pay-check${active ? ' is-on' : ''}`} aria-hidden>
                  {active ? '✓' : ''}
                </span>
              </button>
            );
          })}
        </div>

        <div className="price-bar">
          <span>مجموع سفارش</span>
          <strong>{estimatedPrice != null ? formatToman(estimatedPrice) : '—'}</strong>
        </div>

        {create.isError && (
          <p className="order-error">{(create.error as Error).message}</p>
        )}
      </div>

      <div className="order-flow-footer">
        <button
          type="button"
          className="order-cta"
          disabled={create.isPending || !origin || !destination || !tier}
          onClick={() => create.mutate()}
        >
          {create.isPending ? 'در حال ثبت…' : 'ثبت سفارش'}
        </button>
      </div>
    </div>
  );
}
