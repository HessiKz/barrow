'use client';

import { use } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import { formatToman, toPersianDigits } from '@barrow/types';

export default function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);

  const { data: order } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => (await fetch(`/api/orders/${id}`)).json(),
  });

  const accept = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/orders/${id}/dispute/decision`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'accept' }),
      });
      return res.json();
    },
    onSuccess: () => router.push('/customer/orders'),
  });

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => router.back()}>‹</button><span className="hdr-title">اختلاف وزن</span></div>
      <div className="px-5 py-4" style={{ paddingBottom: 'calc(28px + env(safe-area-inset-bottom, 0px))' }}>
        <div className="alert-card">
          <div style={{ fontWeight: 800, marginBottom: 6 }}>⓵ سفیر اعلام کرده است که وزن واقعی بسته با وزن اعلامی شما متفاوت است.</div>
          <p className="text-sm">برای ادامه، باید قیمت اصلاح‌شده را تأیید کنید.</p>
        </div>

        <div className="compare">
          <div className="compare-col"><div className="compare-col-label">وزن اعلامی</div><div className="compare-col-val">{toPersianDigits(order?.declaredWeightKg ?? 0)} کg</div></div>
          <div className="compare-col accent"><div className="compare-col-label">وزن واقعی</div><div className="compare-col-val text-mustard">{toPersianDigits(order?.declaredWeightKg ?? 0)} کg</div></div>
        </div>
        <div className="compare">
          <div className="compare-col"><div className="compare-col-label">قیمت اولیه</div><div className="compare-col-val">{order ? formatToman(order.quotedPrice) : '—'}</div></div>
          <div className="compare-col accent"><div className="compare-col-label">قیمت اصلاح‌شده</div><div className="compare-col-val text-mustard">—</div></div>
        </div>

        <p className="text-center text-sm" style={{ margin: '18px 0' }}>آیا با قیمت جدید موافق هستید؟</p>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => accept.mutate()} style={{ flex: 1 }}>تأیید و ادامه</button>
          <button className="btn-outline danger">لغو سفارش</button>
        </div>
        <div className="text-xs text-center" style={{ marginTop: 12 }}>در صورت لغو، سفیر به محل اولیه باز خواهد گشت.</div>
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .alert-card { background: var(--cream-100); border: 1px solid var(--accent-500); border-inline-start: 4px solid var(--accent-500); border-radius: 8px; padding: 16px; margin-bottom: 14px; }
        .text-sm { font-size: 0.82rem; color: var(--ink-700); line-height: 1.5; }
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .compare { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 12px 0; }
        .compare-col { background: var(--cream-50); padding: 10px 12px; border-radius: 6px; border: 1px solid var(--cream-200); }
        .compare-col.accent { border-color: var(--accent-600); background: color-mix(in srgb, var(--accent-600) 5%, transparent); }
        .compare-col-label { font-size: 0.65rem; color: var(--ink-500); margin-bottom: 3px; }
        .compare-col-val { font-size: 0.92rem; font-weight: 800; color: var(--ink-900); font-variant-numeric: tabular-nums; }
        .text-mustard { color: var(--accent-600); font-weight: 700; }
        .btn-primary { width: 100%; padding: 16px; background: var(--accent-600); color: var(--cream-50); font-size: 0.95rem; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .btn-outline { width: 100%; padding: 14px; background: var(--cream-50); color: var(--ink-900); border: 1px solid var(--accent-600); font-size: 0.9rem; font-weight: 700; border-radius: 8px; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
        .btn-outline.danger { border-color: var(--danger); color: var(--danger); }
      `}</style>
    </>
  );
}
