'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useOrderDraft } from '@/lib/store/order-draft';
import { formatToman } from '@barrow/types';

export default function PaymentPage() {
  const router = useRouter();
  const {
    origin,
    destination,
    tier,
    parcelDescription,
    declaredWeightKg,
    paymentMethod,
    walkingDistanceM,
    setPayment,
    setOrderId,
  } = useOrderDraft();

  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: async () => (await fetch('/api/wallet')).json(),
  });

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
    return p;
  }, [pricing, walkingDistanceM]);

  const create = useMutation({
    mutationFn: async () => {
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
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'خطا در ثبت سفارش');
      return data;
    },
    onSuccess: async (data) => {
      setOrderId(data.id);
      if (paymentMethod === 'online') {
        try {
          const pRes = await fetch('/api/payments/zarinpal/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: data.id,
              amount: data.quotedPrice,
              callback: window.location.origin + '/payment/callback',
            }),
          });
          const pData = await pRes.json();
          if (pData.paymentUrl) {
            window.location.href = pData.paymentUrl;
            return;
          }
        } catch {
          /* fall through to placed */
        }
      }
      router.push('/order/placed');
    },
  });

  const methods = [
    {
      key: 'online' as const,
      label: 'پرداخت آنلاین',
      desc: 'درگاه زرین‌پال',
    },
    {
      key: 'cash' as const,
      label: 'پرداخت در محل',
      desc: 'نقدی هنگام تحویل',
    },
    {
      key: 'wallet' as const,
      label: 'کیف پول بارو',
      desc: wallet ? `موجودی: ${formatToman(wallet.balance)}` : 'موجودی: —',
    },
  ];

  return (
    <div className="order-flow-page">
      <header className="order-flow-header">
        <button type="button" className="order-sheet-back" onClick={() => router.back()} aria-label="بازگشت">
          ‹
        </button>
        <h1 className="order-flow-title">روش پرداخت</h1>
        <span style={{ width: 28 }} />
      </header>

      <div className="order-flow-body animate-sheet-in">
        <p className="field-label" style={{ marginTop: 0 }}>
          انتخاب روش پرداخت
        </p>
        <div className="pay-list">
          {methods.map((m) => {
            const active = paymentMethod === m.key;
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
