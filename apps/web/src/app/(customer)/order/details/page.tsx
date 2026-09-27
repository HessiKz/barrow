'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState, useMemo } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useOrderDraft } from '@/lib/store/order-draft';
import { formatToman, fromPersianDigits, toPersianDigits } from '@barrow/types';

export default function PackageDetailsPage() {
  const router = useRouter();
  const {
    tier,
    parcelDescription,
    declaredWeightKg,
    recipientName,
    recipientPhone,
    walkingDistanceM,
    origin,
    destination,
    setParcel,
    setRecipient,
    setOrderId,
  } = useOrderDraft();
  const [desc, setDesc] = useState(parcelDescription);
  const [weight, setWeight] = useState(String(declaredWeightKg || 1));
  const [recvName, setRecvName] = useState(recipientName);
  const [recvPhone, setRecvPhone] = useState(recipientPhone);

  useEffect(() => {
    if (!origin || !destination || !tier) router.replace('/order');
  }, [origin, destination, tier, router]);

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
    const w = Number(weight) || 1;
    const km = (walkingDistanceM || 0) / 1000;
    let p = (pricing.baseFee ?? 0) + Math.round(km * (pricing.perKmRate ?? 0));
    if (pricing.weightSurchargeThreshold != null && pricing.weightSurchargePerKg != null) {
      if (w > pricing.weightSurchargeThreshold) {
        p += Math.round((w - pricing.weightSurchargeThreshold) * pricing.weightSurchargePerKg);
      }
    }
    if (pricing.minFee != null && p < pricing.minFee) p = pricing.minFee;
    return p;
  }, [pricing, weight, walkingDistanceM]);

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
          parcelDescription: desc,
          declaredWeightKg: Number(weight) || 1,
          recipientName: recvName.trim(),
          recipientPhone: fromPersianDigits(recvPhone).replace(/\D/g, ''),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'خطا در ثبت سفارش');
      return data as { id: string };
    },
    onSuccess: (data) => {
      setParcel(desc, Number(weight) || 1);
      setRecipient(recvName.trim(), fromPersianDigits(recvPhone).replace(/\D/g, ''));
      setOrderId(data.id);
      router.push('/order/placed');
    },
  });

  return (
    <div className="order-flow-page">
      <header className="order-flow-header">
        <button type="button" className="order-sheet-back" onClick={() => router.back()} aria-label="بازگشت">
          ‹
        </button>
        <h1 className="order-flow-title">جزئیات بسته</h1>
        <span style={{ width: 28 }} />
      </header>

      <div className="order-flow-body animate-sheet-in">
        <div className="addr-summary" style={{ marginBottom: 18 }}>
          <div className="addr-row is-filled">
            <span className="addr-dot addr-dot-origin" />
            <span className="addr-row-text">{origin?.label}</span>
          </div>
          <div className="addr-row is-filled">
            <span className="addr-dot addr-dot-dest" />
            <span className="addr-row-text">{destination?.label}</span>
          </div>
        </div>

        <label className="field-label" htmlFor="parcel-desc">
          توضیحات بسته
        </label>
        <textarea
          id="parcel-desc"
          className="field-input field-textarea"
          placeholder="مثال: یک جعبه کوچک شامل کتاب"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />

        <label className="field-label" htmlFor="recipient-name">
          نام گیرنده
        </label>
        <input
          id="recipient-name"
          className="field-input"
          value={recvName}
          placeholder="نام و نام خانوادگی گیرنده"
          onChange={(e) => setRecvName(e.target.value)}
        />

        <label className="field-label" htmlFor="recipient-phone">
          شماره موبایل گیرنده
        </label>
        <input
          id="recipient-phone"
          className="field-input"
          type="tel"
          inputMode="numeric"
          dir="ltr"
          placeholder="۰۹xxxxxxxxx"
          value={toPersianDigits(recvPhone)}
          onChange={(e) =>
            setRecvPhone(fromPersianDigits(e.target.value).replace(/\D/g, '').slice(0, 11))
          }
        />

        <label className="field-label" htmlFor="parcel-weight">
          وزن تقریبی (کیلوگرم)
        </label>
        <input
          id="parcel-weight"
          className="field-input"
          type="tel"
          inputMode="numeric"
          value={toPersianDigits(weight)}
          onChange={(e) =>
            setWeight(
              e.target.value.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString()).replace(/[^\d.]/g, ''),
            )
          }
        />

        <div className="order-note">
          وزن بسته توسط سفیر پس از دریافت بررسی می‌شود. در صورت اختلاف، از شما تأیید مجدد گرفته می‌شود. پرداخت بعد از قبول سفیر انجام می‌شود.
        </div>
        {create.isError ? <p className="order-error">{(create.error as Error).message}</p> : null}

        <div className="price-bar">
          <span>مجموع تخمینی</span>
          <strong>{estimatedPrice != null ? formatToman(estimatedPrice) : '—'}</strong>
        </div>
      </div>

      <div className="order-flow-footer">
        <button
          type="button"
          className="order-cta"
          disabled={
            create.isPending ||
            !origin ||
            !destination ||
            !tier ||
            recvName.trim().length < 2 ||
            !/^09\d{9}$/.test(fromPersianDigits(recvPhone))
          }
          onClick={() => create.mutate()}
        >
          {create.isPending ? 'در حال ثبت…' : 'ثبت سفارش'}
        </button>
      </div>
    </div>
  );
}
