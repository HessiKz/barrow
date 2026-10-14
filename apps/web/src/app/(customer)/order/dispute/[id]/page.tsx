'use client';

import { use } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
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
  status: string;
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
    refetchInterval: 4000,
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
  const decided = d && d.customerDecision && d.customerDecision !== 'pending';
  const pending = order?.status === 'weight_dispute_pending' && !decided;

  return (
    <>
      <AppHeader title="اختلاف وزن" brand={false} backHref={order ? `/order/track/${id}` : '/customer/orders'} />
      <div className="bx-page">
        <div className="bx-panel" style={{ borderColor: 'var(--accent-600)', marginBottom: 14 }}>
          <div style={{ fontWeight: 800, marginBottom: 6 }}>وزن بسته با اعلام شما فرق دارد</div>
          <p className="bx-row-sub" style={{ lineHeight: 1.6 }}>
            سفیر وزن واقعی را ثبت کرده. ادمین رأی نمی‌دهد؛ تأیید قیمت جدید یا لغو سفارش با شماست.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
          <div className="bx-panel" style={{ margin: 0 }}>
            <div className="bx-row-sub">وزن اعلامی شما</div>
            <div style={{ fontWeight: 900, fontSize: '1.35rem', marginTop: 6 }}>{toPersianDigits(originalW)} کیلو</div>
          </div>
          <div className="bx-panel" style={{ margin: 0, borderColor: 'var(--accent-600)' }}>
            <div className="bx-row-sub">وزن اعلام‌شده سفیر</div>
            <div style={{ fontWeight: 900, fontSize: '1.35rem', marginTop: 6, color: 'var(--accent-600)' }}>
              {flaggedW ? `${toPersianDigits(flaggedW)} کیلو` : '—'}
            </div>
          </div>
          <div className="bx-panel" style={{ margin: 0 }}>
            <div className="bx-row-sub">کرایه اولیه</div>
            <div style={{ fontWeight: 800, marginTop: 6 }}>{formatOrderFare({ quotedPrice: originalP })}</div>
          </div>
          <div className="bx-panel" style={{ margin: 0, borderColor: 'var(--accent-600)' }}>
            <div className="bx-row-sub">کرایه اصلاح‌شده</div>
            <div style={{ fontWeight: 800, marginTop: 6, color: 'var(--accent-600)' }}>
              {revisedP != null ? formatOrderFare({ quotedPrice: revisedP }) : '—'}
            </div>
          </div>
        </div>

        {decided ? (
          <div className="bx-empty">
            {d?.customerDecision === 'accepted' ? 'قیمت جدید را تأیید کردید.' : 'سفارش به‌خاطر رد قیمت لغو شد.'}
          </div>
        ) : pending ? (
          <>
            <p className="bx-row-sub" style={{ textAlign: 'center', margin: '8px 0 14px' }}>با کرایه جدید موافقید؟</p>
            {decide.isError ? <p className="bx-row-sub" style={{ color: 'var(--danger)' }}>{(decide.error as Error).message}</p> : null}
            <button type="button" className="bx-btn" style={{ width: '100%' }} disabled={decide.isPending || !d} onClick={() => decide.mutate('accepted')}>
              تأیید قیمت و ادامه سفر
            </button>
            <button type="button" className="bx-btn bx-btn-ghost" style={{ width: '100%', marginTop: 8, color: 'var(--danger)' }} disabled={decide.isPending || !d} onClick={() => decide.mutate('rejected')}>
              رد و لغو سفارش
            </button>
            <p className="bx-row-sub" style={{ textAlign: 'center', marginTop: 12 }}>اگر لغو کنید سفیر به مبدأ برمی‌گردد.</p>
          </>
        ) : (
          <div className="bx-empty">اختلاف وزنی برای این سفارش ثبت نشده.</div>
        )}
      </div>
    </>
  );
}
