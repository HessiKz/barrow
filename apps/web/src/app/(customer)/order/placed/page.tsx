'use client';

import { useEffect } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery } from '@tanstack/react-query';
import { useOrderDraft } from '@/lib/store/order-draft';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { formatToman } from '@barrow/types';
import { formatOrderNumber } from '@/lib/orders/contact';
import { OrderCancelButton } from '@/components/order/OrderCancelButton';

export default function OrderPlacedPage() {
  const router = useRouter();
  const { orderId, reset } = useOrderDraft();
  const { data: order } = useQuery({
    queryKey: ['order', orderId],
    enabled: !!orderId,
    queryFn: async () => (await fetch(`/api/orders/${orderId}`)).json(),
    refetchInterval: 5000,
  });

  useEffect(() => {
    if (orderId && order?.status && order.status !== 'placed') {
      router.replace(`/order/track/${orderId}`);
    }
  }, [orderId, order?.status, router]);

  if (!orderId) {
    return (
      <div className="bx-page" style={{ textAlign: 'center' }}>
        <div className="bx-empty" style={{ marginBottom: 12 }}>سفارشی ثبت نشده است</div>
        <button type="button" className="bx-btn" onClick={() => router.push('/order')}>
          ثبت سفارش جدید
        </button>
      </div>
    );
  }

  return (
    <>
      <AppHeader title="سفارش ثبت شد" brand={false} onBack={() => router.push('/dashboard')} />
      <div className="bx-page" style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 88,
            height: 88,
            borderRadius: '50%',
            margin: '18px auto 16px',
            background: 'var(--accent-600)',
            color: 'var(--cream-50)',
            display: 'grid',
            placeItems: 'center',
            boxShadow: '0 12px 28px color-mix(in srgb, var(--accent-600) 30%, transparent)',
            animation: 'scaleIn 0.45s cubic-bezier(0.22,1,0.36,1) both',
          }}
        >
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <path d="M5 12l4 4L19 7" />
          </svg>
        </div>
        <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 900 }}>سفارش شما ثبت شد</h2>
        <p style={{ color: 'var(--ink-500)', fontSize: '0.86rem', marginTop: 8 }}>در حال پیدا کردن سفیر مناسب…</p>

        <div className="bx-panel" style={{ marginTop: 18, textAlign: 'center' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--ink-500)' }}>شماره سفارش</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--accent-600)', margin: '6px 0' }}>
            {formatOrderNumber(order?.orderNumber)}
          </div>
          <span className="bx-badge bx-badge-live">در جستجوی سفیر</span>
        </div>

        <button
          type="button"
          className="bx-btn"
          style={{ marginTop: 14, position: 'sticky', bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', zIndex: 2, boxShadow: '0 10px 22px color-mix(in srgb, var(--accent-600) 24%, transparent)' }}
          onClick={() => router.push(`/order/track/${orderId}`)}
        >
          پیگیری زنده سفارش
        </button>

        <div className="bx-panel" style={{ marginTop: 12, textAlign: 'right' }}>
          {[
            ['نوع سفیر', order?.tier === 'four_wheel' ? 'گاری' : order?.tier === 'hand_cart' ? 'چرخ‌دستی' : order?.tier === 'two_wheel' ? 'دوچرخه' : 'پیاده'],
            ['مسافت', order?.walkingDistanceM ? `${Math.round(order.walkingDistanceM / 10) / 100} کیلومتر` : '—'],
            ['وزن', order?.declaredWeightKg ? `${order.declaredWeightKg} کیلوگرم` : '—'],
            ['مجموع', order ? formatToman(order.quotedPrice) : '—'],
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--cream-200)', fontSize: '0.86rem' }}>
              <span style={{ color: 'var(--ink-500)', fontWeight: 600 }}>{k}</span>
              <span style={{ fontWeight: 800, color: k === 'مجموع' ? 'var(--accent-600)' : 'var(--ink-900)' }}>{v}</span>
            </div>
          ))}
        </div>

        <AdBanner slot="order_placed" />

        <OrderCancelButton
          orderId={orderId}
          status={order?.status}
          hint="سفارش لغو شود؟ دیگر سفیری برای آن پیدا نمی‌شود."
          onCancelled={() => {
            reset();
            router.replace('/dashboard');
          }}
        />

        <button
          type="button"
          className="bx-btn bx-btn-ghost"
          style={{ marginTop: 10 }}
          onClick={() => {
            reset();
            router.push('/order');
          }}
        >
          سفارش جدید
        </button>
      </div>
      <style>{`@keyframes scaleIn{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:scale(1)}}`}</style>
    </>
  );
}
