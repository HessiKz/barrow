'use client';

import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useOrderDraft } from '@/lib/store/order-draft';
import { formatToman } from '@barrow/types';

export default function OrderPlacedPage() {
  const router = useRouter();
  const { orderId, reset } = useOrderDraft();

  const { data: order } = useQuery({
    queryKey: ['order', orderId],
    enabled: !!orderId,
    queryFn: async () => (await fetch(`/api/orders/${orderId}`)).json(),
  });

  if (!orderId) {
    return (
      <div className="flex flex-col items-center gap-3 px-5 py-20 text-center">
        <div className="text-sm text-ink-500">سفارشی ثبت نشده است.</div>
        <button className="btn-link" onClick={() => router.push('/order')}>ثبت سفارش جدید</button>
      </div>
    );
  }

  return (
    <>
      <div className="hdr"><button className="back" type="button" onClick={() => router.push('/order')}>‹</button><span className="hdr-title">سفارش ثبت شد</span></div>
      <div className="px-5 py-4">
        <div className="confirm-circle">
          <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#FDFCF8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7"/></svg>
        </div>
        <h2 className="text-center" style={{ fontSize: '1.1rem', fontWeight: 800 }}>سفارش شما ثبت شد</h2>
        <p className="text-sm text-center" style={{ marginTop: 6 }}>در حال جستجوی پیک مناسب…</p>

        <div className="card text-center" style={{ marginTop: 16 }}>
          <div className="text-xs">شماره سفارش</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--accent-600)', margin: '4px 0' }}>{order?.orderNumber ?? '—'}</div>
          <span className="badge-mustard">در جستجوی پیک</span>
        </div>
        <div className="card">
          <div className="flex items-center justify-between py-1.5 text-sm"><span className="text-ink-500">نوع پیک</span><span className="font-bold text-ink-900">{order?.tier === 'four_wheel' ? 'گاری' : order?.tier === 'two_wheel' ? 'دوچرخ' : order?.tier === 'on_foot' ? 'پیاده' : '—'}</span></div>
          <div className="flex items-center justify-between py-1.5 text-sm"><span className="text-ink-500">مسافت</span><span className="font-bold text-ink-900">{order?.walkingDistanceM ? `${Math.round(order.walkingDistanceM / 10) / 100} کیلومتر` : '—'}</span></div>
          <div className="flex items-center justify-between py-1.5 text-sm"><span className="text-ink-500">وزن</span><span className="font-bold text-ink-900">{order?.declaredWeightKg ? `${order.declaredWeightKg} کیلوگرم` : '—'}</span></div>
          <div className="flex items-center justify-between py-1.5 text-sm"><span className="text-ink-500">مجموع</span><span className="text-accent-600 font-extrabold">{order ? formatToman(order.quotedPrice) : '—'}</span></div>
        </div>

        <button className="btn-primary" onClick={() => router.push(`/order/track/${orderId}`)}>پیگیری سفارش ←</button>
        <div className="text-center mt-3"><button className="btn-link" onClick={() => { reset(); router.push('/order'); }}>بازگشت به سفارش جدید</button></div>
      </div>
      <style>{`
        .hdr { display: flex; align-items: center; padding: 8px 20px 12px; border-bottom: 1px solid var(--cream-200); gap: 8px; }
        .back { font-size: 1.8rem; font-weight: 600; color: var(--accent-600); cursor: pointer; line-height: 1; }
        .hdr-title { font-size: 1rem; font-weight: 800; color: var(--ink-900); flex: 1; }
        .confirm-circle {
          width: 88px; height: 88px; border-radius: 50%; background: var(--accent-600);
          display: flex; align-items: center; justify-content: center;
          margin: 24px auto 16px; color: var(--cream-50);
        }
        .card {
          background: var(--cream-100); border: 1px solid var(--cream-200); border-radius: 8px;
          padding: 16px; margin-bottom: 14px;
        }
        .text-xs { font-size: 0.72rem; color: var(--ink-500); }
        .badge-mustard {
          display: inline-block; font-size: 0.65rem; font-weight: 700;
          padding: 3px 10px; border-radius: 6px;
          background: var(--accent-600); color: var(--cream-50);
        }
        .btn-primary {
          width: 100%; padding: 16px; background: var(--accent-600); color: var(--cream-50);
          font-size: 0.95rem; font-weight: 700; border: none; border-radius: 8px; cursor: pointer;
        }
        .btn-link { background: none; border: none; color: var(--accent-600); font-size: 0.85rem; font-weight: 600; cursor: pointer; font-family: 'Vazirmatn', sans-serif; }
      `}</style>
    </>
  );
}
