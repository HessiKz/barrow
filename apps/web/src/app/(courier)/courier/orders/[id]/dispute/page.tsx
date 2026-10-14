'use client';

import { use, useState } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatOrderFare, formatToman, fromPersianDigits, quotePriceFromRule, toPersianDigits } from '@barrow/types';

type Order = {
  id: string;
  orderNumber?: string;
  declaredWeightKg: number;
  quotedPrice: number;
  walkingDistanceM?: number;
  sender?: { name?: string };
  status: string;
  tier?: string;
  dispute?: { flaggedWeightKg: number; revisedPrice: number; customerDecision: string } | null;
};

export default function Dispute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [weight, setWeight] = useState('');
  const { data: order } = useQuery<Order>({
    queryKey: ['order', id],
    queryFn: async () => {
      const r = await fetch(`/api/orders/${id}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error || 'سفارش پیدا نشد');
      return json;
    },
  });
  const { data: pricing } = useQuery({
    queryKey: ['pricing', order?.tier],
    enabled: !!order?.tier,
    queryFn: async () => {
      const r = await fetch(`/api/orders/pricing?tier=${order?.tier}`);
      if (!r.ok) return null;
      return r.json();
    },
  });

  const flagged = Number(fromPersianDigits(weight)) || 0;
  const revised = order
    ? quotePriceFromRule(pricing, order.walkingDistanceM || 0, flagged || order.declaredWeightKg)
    : null;

  const submit = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/orders/${id}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flaggedWeightKg: flagged }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ثبت اختلاف ناموفق بود');
      return json;
    },
    onSuccess: () => router.replace(`/courier/orders/${id}`),
  });

  const waiting = order?.status === 'weight_dispute_pending';

  return (
    <>
      <AppHeader title="اختلاف وزن" brand={false} backHref={`/courier/orders/${id}`} />
      <div className="bx-page">
        <div className="bx-panel" style={{ marginBottom: 14 }}>
          <div className="bx-row-sub">{order?.orderNumber || id}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
            <span className="bx-row-sub">وزن اعلامی فرستنده</span>
            <strong>{toPersianDigits(order?.declaredWeightKg ?? 0)} کیلو</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            <span className="bx-row-sub">فرستنده</span>
            <strong>{order?.sender?.name || '—'}</strong>
          </div>
        </div>

        {waiting ? (
          <div className="bx-panel">
            <strong>منتظر تأیید فرستنده</strong>
            <p className="bx-row-sub" style={{ marginTop: 8, lineHeight: 1.6 }}>
              وزن {toPersianDigits(order?.dispute?.flaggedWeightKg ?? 0)} کیلو ثبت شد.
              تا تأیید یا رد قیمت نمی‌توانی سفر را جلو ببری.
            </p>
          </div>
        ) : (
          <>
            <label className="bx-row-sub" style={{ display: 'block', marginBottom: 8 }}>وزن واقعی روی ترازو (کیلوگرم)</label>
            <input
              className="bx-auth-input"
              type="text"
              value={toPersianDigits(weight)}
              onChange={(e) => setWeight(fromPersianDigits(e.target.value).replace(/[^\d.]/g, ''))}
              inputMode="decimal"
              dir="ltr"
              style={{ textAlign: 'center', fontSize: '1.6rem', fontWeight: 900, padding: 18 }}
            />
            <div className="bx-panel" style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid var(--cream-200)' }}>
                <span className="bx-row-sub">کرایه فعلی</span>
                <strong>{order ? formatOrderFare(order) : '—'}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10 }}>
                <span className="bx-row-sub">کرایه با وزن جدید</span>
                <strong style={{ color: 'var(--accent-600)' }}>{revised != null && flagged > 0 ? formatToman(revised) : '—'}</strong>
              </div>
            </div>
            <p className="bx-row-sub" style={{ margin: '12px 0', lineHeight: 1.6 }}>
              فرستنده باید قیمت را تأیید کند. اگر رد کند سفارش لغو می‌شود.
            </p>
            {submit.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)' }}>{(submit.error as Error).message}</p> : null}
            <button
              className="bx-btn"
              type="button"
              style={{ width: '100%' }}
              disabled={submit.isPending || flagged <= 0 || flagged === order?.declaredWeightKg}
              onClick={() => submit.mutate()}
            >
              {submit.isPending ? 'در حال ارسال…' : 'ارسال برای تأیید فرستنده'}
            </button>
          </>
        )}
      </div>
    </>
  );
}
