'use client';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatToman, formatJalaliFull } from '@barrow/types';
import { SenderPayment } from '@/components/order/SenderPayment';
import { PackageCard, PartyCard } from '@/components/order/PartyCard';
import { OrderContactBar } from '@/components/order/OrderChat';
import { formatOrderNumber } from '@/lib/orders/contact';
import { OrderCancelButton } from '@/components/order/OrderCancelButton';
import { useRouter } from '@/lib/motion/navigation';
import { useOrderDraft } from '@/lib/store/order-draft';

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: order } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => { const r = await fetch(`/api/orders/${id}`); return r.json(); }
  });

  const statusLabel = (s: string) => {
    const labels: Record<string, string> = { placed: 'در انتظار سفیر', matched: 'سفیر یافت شد', picked_up: 'در حال ارسال', in_transit: 'در مسیر', delivered: 'تحویل شد', cancelled: 'لغو شد' };
    return labels[s] || s;
  };

  const statusClass = (s: string) => {
    const classes: Record<string, string> = { delivered: 'rgba(74,124,89,0.14)', cancelled: 'rgba(160,69,69,0.14)', matched: 'color-mix(in srgb, var(--accent-600) 14%, transparent)', picked_up: 'color-mix(in srgb, var(--accent-600) 14%, transparent)', in_transit: 'color-mix(in srgb, var(--accent-600) 14%, transparent)' };
    return classes[s] || 'color-mix(in srgb, var(--accent-600) 14%, transparent)';
  };
  const statusTextClass = (s: string) => {
    const classes: Record<string, string> = { delivered: 'var(--success)', cancelled: 'var(--danger)' };
    return classes[s] || 'var(--accent-600)';
  };

  if (!order) return <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--ink-500)', fontSize: '.82rem' }}>در حال بارگذاری...</div>;

  const steps = [
    { title: 'ثبت سفارش', meta: order.createdAt },
    { title: 'انتخاب سفیر', meta: order.matchedAt || '—' },
    { title: 'دریافت بار', meta: order.pickedUpAt || '—' },
    { title: 'تحویل بار', meta: order.deliveredAt || '—' },
  ];

  const tierLabel = (t: string) => t === 'four_wheel' ? 'گاری' : t === 'hand_cart' ? 'چرخ‌دستی' : t === 'two_wheel' ? 'دوچرخه' : t === 'on_foot' ? 'پیاده' : '—';

  const items = [
    { label: 'نوع سفیر', value: tierLabel(order.tier) },
    { label: 'مسافت', value: order.walkingDistanceM ? `${Math.round(order.walkingDistanceM / 10) / 100} کیلومتر` : '—' },
    { label: 'وزن', value: `${order.declaredWeightKg} کیلوگرم${order.finalPrice && order.finalPrice !== order.quotedPrice ? ' (اصلاح شده)' : ''}` },
  ];

  const paymentLabels: Record<string, string> = { online: 'آنلاین', cash: 'نقدی', wallet: 'کیف پول' };
  const paymentStatusLabels: Record<string, string> = { pending: 'در انتظار پرداخت', paid: 'پرداخت شد', refunded: 'مسترد شد' };

  const payments = [
    { label: 'روش پرداخت', value: paymentLabels[order.paymentMethod || ''] || '—' },
    { label: 'پرداخت‌کننده', value: order.paidBy === 'recipient' ? 'گیرنده' : 'فرستنده' },
    { label: 'مبلغ', value: formatToman(order.finalPrice || order.quotedPrice), accent: true },
    { label: 'وضعیت', value: paymentStatusLabels[order.paymentStatus] || order.paymentStatus || '—' },
  ];

  return (
    <div style={{ fontFamily: 'Vazirmatn' }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '8px 20px 12px', borderBottom: '1px solid var(--cream-200)', gap: 8 }}>
        <span onClick={() => window.history.back()} style={{ fontSize: '1.8rem', fontWeight: 600, color: 'var(--accent-600)', cursor: 'pointer', lineHeight: 1 }}>‹</span>
        <span style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--ink-900)', flex: 1 }}>{formatOrderNumber(order.orderNumber)}</span>
      </div>
      <div style={{ textAlign: 'center', padding: '14px 20px 4px' }}>
        <span style={{ display: 'inline-block', padding: '5px 14px', borderRadius: 6, fontSize: '.65rem', fontWeight: 700, background: statusClass(order.status), color: statusTextClass(order.status) }}>{statusLabel(order.status)}</span>
      </div>
      <div style={{ height: 130, margin: '12px 20px', borderRadius: 8, background: 'var(--cream-100)', backgroundImage: 'repeating-linear-gradient(0deg,transparent,transparent 40px,var(--cream-200) 40px,var(--cream-200) 41px),repeating-linear-gradient(90deg,transparent,transparent 40px,var(--cream-200) 40px,var(--cream-200) 41px)' }} />
      <div style={{ padding: '0 20px' }}>
        <div style={{ margin: '12px 0', paddingInlineEnd: 18, borderInlineEnd: '2px solid var(--cream-200)' }}>
          {steps.map((s, i) => (
            <div key={i} style={{ position: 'relative', padding: '6px 0 14px 16px', fontSize: '.8rem' }}>
              <div style={{ content: '""', position: 'absolute', right: -23, top: 10, width: 12, height: 12, borderRadius: '50%', background: 'var(--accent-600)', border: '2px solid var(--cream-50)' }} />
              <div style={{ fontWeight: 700, color: 'var(--ink-900)' }}>{s.title}</div>
              <div style={{ color: 'var(--ink-500)', marginTop: 2, fontSize: '.7rem' }}>{typeof s.meta === 'string' ? s.meta : formatJalaliFull(s.meta)}</div>
            </div>
          ))}
        </div>
        <div style={{ background: 'var(--cream-100)', border: '1px solid var(--cream-200)', borderRadius: 8, padding: 16, marginBottom: 14 }}>
          {items.map((r, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', fontSize: '.85rem' }}>
              <span style={{ color: 'var(--ink-500)', fontWeight: 500 }}>{r.label}</span>
              <span style={{ color: 'var(--ink-900)', fontWeight: 700 }}>{r.value}</span>
            </div>
          ))}
        </div>
        <div className="bx-party-grid" style={{ marginBottom: 14 }}>
          <PackageCard description={order.parcelDescription} weightKg={order.declaredWeightKg} />
          {order.courier ? <PartyCard title="سفیر" party={order.courier} /> : null}
          {order.recipient ? <PartyCard title="گیرنده" party={order.recipient} /> : null}
        </div>
        {order.courier && order.status !== 'cancelled' ? (
          <div style={{ marginBottom: 14 }}>
            <OrderContactBar
              callLabel="تماس با سفیر"
              chatLabel="گفتگو"
              chatTitle="گفتگو با سفیر"
              chatPeer={order.courier.name || 'سفیر'}
              chatPhoto={order.courier.photo}
              phone={order.courier?.phone}
              orderId={id}
            />
          </div>
        ) : null}
        <SenderPayment order={order} />
        <div style={{ background: 'var(--cream-100)', border: '1px solid var(--cream-200)', borderRadius: 8, padding: 16, marginBottom: 14 }}>
          {payments.map((r, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', fontSize: '.85rem' }}>
              <span style={{ color: 'var(--ink-500)', fontWeight: 500 }}>{r.label}</span>
              <span style={{ color: r.accent ? 'var(--accent-600)' : 'var(--ink-900)', fontWeight: 700 }}>{r.value}</span>
            </div>
          ))}
        </div>
        <button
          type="button"
          style={{ width: '100%', padding: 14, background: 'var(--cream-50)', color: 'var(--ink-900)', border: '1px solid var(--accent-600)', fontSize: '.9rem', fontWeight: 700, borderRadius: 8, cursor: 'pointer', fontFamily: 'Vazirmatn', marginBottom: 8 }}
          onClick={() => {
            const draft = useOrderDraft.getState();
            draft.setOrigin({
              label: order.originAddress,
              address: order.originAddress,
              lat: order.originLat,
              lng: order.originLng,
            });
            draft.setDestination({
              label: order.destinationAddress,
              address: order.destinationAddress,
              lat: order.destLat,
              lng: order.destLng,
            });
            if (order.tier) draft.setTier(order.tier);
            draft.setParcel(order.parcelDescription || '', order.declaredWeightKg || 1);
            draft.setRecipient(order.recipient?.name || order.recipientName || '', order.recipient?.phone || order.recipientPhone || '');
            if (order.walkingDistanceM) draft.setWalkingDistanceM(order.walkingDistanceM);
            router.push('/order');
          }}
        >
          سفارش مجدد
        </button>
        <OrderCancelButton
          orderId={id}
          status={order.status}
          hint={
            order.status === 'placed'
              ? 'سفارش لغو شود؟ دیگر سفیری برای آن پیدا نمی‌شود.'
              : 'سفارش لغو شود؟ سفیر از این سفر خارج می‌شود.'
          }
          onCancelled={() => router.replace('/customer/orders')}
        />
      </div>
    </div>
  );
}
