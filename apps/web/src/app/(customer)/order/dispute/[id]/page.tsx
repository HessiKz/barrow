'use client';

import { use } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatOrderFare, toPersianDigits } from '@barrow/types';

type Dispute = {
  originalWeightKg: number;
  flaggedWeightKg: number;
  originalPrice: number;
  revisedPrice: number;
  customerDecision: string;
};

type Order = {
  id: string;
  declaredWeightKg: number;
  quotedPrice: number;
  dispute?: Dispute | null;
};

export default function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);
  const qc = useQueryClient();

  const { data: order } = useQuery<Order>({
    queryKey: ['order', id],
    queryFn: async () => {
      const r = await fetch(`/api/orders/${id}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error || 'سفارش پیدا نشد');
      return json;
    },
  });

  const decide = useMutation({
    mutationFn: async (decision: 'accepted' | 'rejected') => {
      const res = await fetch(`/api/orders/${id}/dispute/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ثبت تصمیم ناموفق بود');
      return json;
    },
    onSuccess: (_d, decision) => {
      void qc.invalidateQueries({ queryKey: ['order', id] });
      router.push(decision === 'accepted' ? `/order/track/${id}` : '/customer/orders');
    },
  });

  const d = order?.dispute;
  const originalW = d?.originalWeightKg ?? order?.declaredWeightKg ?? 0;
  const flaggedW = d?.flaggedWeightKg ?? 0;
  const originalP = d?.originalPrice ?? order?.quotedPrice ?? 0;
  const revisedP = d?.revisedPrice;

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => router.back()}>‹</button><span className="hdr-title">اختلاف وزن</span></div>
      <div className="px-5 py-4" style={{ paddingBottom: 'calc(28px + env(safe-area-inset-bottom, 0px))' }}>
        <div className="alert-card">
          <div style={{ fontWeight: 800, marginBottom: 6 }}>سفیر اعلام کرده وزن واقعی بسته با وزن اعلامی شما متفاوت است.</div>
          <p className="text-sm">ادمین در این اختلاف دخالت نمی‌کند. تأیید یا رد قیمت با شماست.</p>
        </div>

        <div className="compare">
          <div className="compare-col"><div className="compare-col-label">وزن اعلامی</div><div className="compare-col-val">{toPersianDigits(originalW)} کg</div></div>
          <div className="compare-col accent"><div className="compare-col-label">وزن واقعی</div><div className="compare-col-val text-mustard">{flaggedW ? `${toPersianDigits(flaggedW)} کg` : '—'}</div></div>
        </div>
        <div className="compare">
          <div className="compare-col"><div className="compare-col-label">قیمت اولیه</div><div className="compare-col-val">{formatOrderFare({ quotedPrice: originalP })}</div></div>
          <div className="compare-col accent"><div className="compare-col-label">قیمت اصلاح‌شده</div><div className="compare-col-val text-mustard">{revisedP != null ? formatOrderFare({ quotedPrice: revisedP }) : '—'}</div></div>
        </div>

        <p className="text-center text-sm" style={{ margin: '18px 0' }}>آیا با قیمت جدید موافق هستید؟</p>
        {decide.isError ? <p className="text-sm" style={{ color: 'var(--danger)' }}>{(decide.error as Error).message}</p> : null}
        <div className="flex gap-2">
          <button className="btn-primary" type="button" disabled={decide.isPending || !d} onClick={() => decide.mutate('accepted')} style={{ flex: 1 }}>تأیید و ادامه</button>
          <button className="btn-outline danger" type="button" disabled={decide.isPending || !d} onClick={() => decide.mutate('rejected')}>لغو سفارش</button>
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
