'use client';

import { useRouter } from '@/lib/motion/navigation';
import { useEffect, useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useOrderDraft } from '@/lib/store/order-draft';
import { formatToman, toPersianDigits } from '@barrow/types';

export default function PackageDetailsPage() {
  const router = useRouter();
  const { tier, parcelDescription, declaredWeightKg, walkingDistanceM, origin, destination, setParcel } =
    useOrderDraft();
  const [desc, setDesc] = useState(parcelDescription);
  const [weight, setWeight] = useState(String(declaredWeightKg || 1));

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
          وزن بسته توسط سفیر پس از دریافت بررسی می‌شود. در صورت اختلاف، از شما تأیید مجدد گرفته می‌شود.
        </div>

        <div className="price-bar">
          <span>مجموع تخمینی</span>
          <strong>{estimatedPrice != null ? formatToman(estimatedPrice) : '—'}</strong>
        </div>
      </div>

      <div className="order-flow-footer">
        <button
          type="button"
          className="order-cta"
          onClick={() => {
            setParcel(desc, Number(weight) || 1);
            router.push('/order/payment');
          }}
        >
          ادامه به پرداخت
        </button>
      </div>
    </div>
  );
}
