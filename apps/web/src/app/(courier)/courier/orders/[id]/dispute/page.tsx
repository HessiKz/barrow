'use client';

import { use } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { formatOrderFare, formatToman, fromPersianDigits, quotePriceFromRule, toPersianDigits } from '@barrow/types';
import { useState } from 'react';

type Order = {
  id: string;
  orderNumber?: string;
  declaredWeightKg: number;
  quotedPrice: number;
  walkingDistanceM?: number;
  sender?: { name?: string };
  status: string;
  tier?: string;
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

  return (
    <>
      <div className="hdr">
        <button className="back" type="button" onClick={() => router.back()}>‹</button>
        <span className="hdr-title">اعلام اختلاف وزن</span>
      </div>
      <div className="body">
        <div className="card accent">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="pb-id">{order?.orderNumber || id}</span>
            <span className="badge-muted">در جریان</span>
          </div>
          <div className="card-row"><span className="lbl">وزن اعلامی</span><span className="val">{toPersianDigits(order?.declaredWeightKg ?? 0)} کg</span></div>
          <div className="card-row" style={{ border: 'none' }}><span className="lbl">فرستنده</span><span className="val">{order?.sender?.name || '—'}</span></div>
        </div>
        <div className="label first">وزن واقعی (کیلوگرم)</div>
        <input
          className="weight-input-lg"
          type="text"
          value={toPersianDigits(weight)}
          onChange={(e) => setWeight(fromPersianDigits(e.target.value).replace(/[^\d.]/g, ''))}
          inputMode="decimal"
          style={{ direction: 'ltr' }}
        />
        <div className="label">محاسبه مجدد قیمت</div>
        <div className="breakdown">
          <div className="br-row"><span>قیمت اولیه</span><span>{order ? formatOrderFare(order) : '—'}</span></div>
          <div className="br-row"><span>قیمت پیشنهادی</span><span>{revised != null && flagged > 0 ? formatToman(revised) : '—'}</span></div>
        </div>
        <div className="alert-card">
          <p className="text-sm">فرستنده باید قیمت جدید را تأیید کند. در صورت رد، سفارش لغو می‌شود. ادمین در این اختلاف رأی نمی‌دهد.</p>
        </div>
        {submit.isError ? <p className="text-sm" style={{ color: 'var(--danger)' }}>{(submit.error as Error).message}</p> : null}
        <button
          className="btn-primary"
          type="button"
          disabled={submit.isPending || flagged <= 0}
          onClick={() => submit.mutate()}
        >
          {submit.isPending ? 'در حال ارسال…' : 'ارسال درخواست تأیید ←'}
        </button>
      </div>
      <style>{`.hdr{display:flex;align-items:center;padding:8px 20px 12px;border-bottom:1px solid var(--cream-200);gap:8px}.back{font-size:1.8rem;font-weight:600;color:var(--accent-600);cursor:pointer;line-height:1}.hdr-title{font-size:1rem;font-weight:800;color:var(--ink-900);flex:1}.body{padding:20px}.card{background:var(--cream-100);border:1px solid var(--cream-200);border-radius:8px;padding:16px;margin-bottom:14px}.card.accent{border-color:var(--accent-600);background:color-mix(in srgb, var(--accent-600) 4%, transparent)}.card-row{display:flex;justify-content:space-between;align-items:center;padding:6px 0;font-size:.85rem}.lbl{color:var(--ink-500);font-weight:500}.val{color:var(--ink-900);font-weight:700;font-variant-numeric:tabular-nums}.pb-id{font-size:.95rem;font-weight:900;color:var(--accent-600);letter-spacing:.04em}.badge-muted{display:inline-block;font-size:.65rem;font-weight:700;padding:3px 10px;border-radius:6px;background:var(--cream-200);color:var(--ink-500)}.label{font-size:.72rem;font-weight:700;color:var(--ink-500);letter-spacing:.08em;margin:16px 0 10px}.label.first{margin-top:0}.weight-input-lg{width:100%;padding:18px;font-size:1.8rem;font-weight:900;text-align:center;border:1px solid var(--cream-300);border-radius:12px;background:var(--cream-100);color:var(--ink-900);outline:none;font-family:'Vazirmatn',sans-serif}.breakdown{background:var(--cream-100);border:1px solid var(--cream-200);border-radius:8px;overflow:hidden;margin-bottom:16px}.br-row{display:flex;justify-content:space-between;padding:12px 16px;font-size:.82rem;border-bottom:1px solid var(--cream-200)}.br-row:last-child{border-bottom:none;background:var(--cream-50);padding:16px;font-weight:800;font-size:.95rem}.br-row span:first-child{color:var(--ink-500);font-weight:500}.br-row span:last-child{color:var(--ink-900);font-weight:700;font-variant-numeric:tabular-nums}.br-row:last-child span:last-child{color:var(--accent-600);font-size:1.05rem}.alert-card{background:var(--cream-100);border:1px solid var(--accent-500);border-inline-start:4px solid var(--accent-500);border-radius:8px;padding:16px;margin-bottom:14px}.text-sm{font-size:.82rem;color:var(--ink-700);line-height:1.5}.btn-primary{width:100%;padding:16px;background:var(--accent-600);color:var(--cream-50);font-family:'Vazirmatn',sans-serif;font-size:.95rem;font-weight:700;border:none;border-radius:8px;cursor:pointer}`}</style>
    </>
  );
}
