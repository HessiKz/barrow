'use client';

import { useQuery } from '@tanstack/react-query';
import { formatToman, formatJalaliFull } from '@barrow/types';
import { formatOrderNumber } from '@/lib/orders/contact';
import { AppHeader } from '@/components/snapp/AppHeader';

function tierLabel(t: string) {
  switch (t) {
    case 'four_wheel':
      return 'گاری';
    case 'hand_cart':
      return 'چرخ‌دستی';
    case 'two_wheel':
      return 'دوچرخه';
    default:
      return 'پیاده';
  }
}

export default function History() {
  const { data: orders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
  });
  const list = Array.isArray(orders) ? orders : [];
  const now = new Date();
  const thisMonth = list.filter(
    (o: { status: string; createdAt: string }) =>
      o.status === 'delivered' &&
      new Date(o.createdAt).getMonth() === now.getMonth() &&
      new Date(o.createdAt).getFullYear() === now.getFullYear(),
  ).length;

  return (
    <>
      <AppHeader title="تاریخچه سفارش‌ها" brand={false} backHref="/courier" />
      <div className="bx-page">
        <div className="bx-panel" style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1, textAlign: 'center' }}>
            <div className="bx-price" style={{ fontSize: '1.2rem' }}>{thisMonth}</div>
            <div className="bx-row-sub">تکمیل‌شده این ماه</div>
          </div>
          <div style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>—</div>
            <div className="bx-row-sub">میانگین امتیاز</div>
          </div>
        </div>

        {list.length === 0 ? (
          <div className="bx-empty">تاریخچه سفری وجود ندارد</div>
        ) : (
          list.map((o: {
            id: string;
            status: string;
            tier?: string;
            orderNumber?: string;
            originAddress?: string;
            destinationAddress?: string;
            declaredWeightKg?: number;
            createdAt: string;
            quotedPrice?: number;
            finalPrice?: number;
          }) => {
            const done = o.status === 'delivered';
            return (
              <div key={o.id} className="bx-panel" style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontWeight: 800 }}>{formatOrderNumber(o.orderNumber)}</span>
                  <span className={`bx-badge ${done ? 'bx-badge-ok' : o.status === 'cancelled' ? 'bx-badge-bad' : ''}`}>
                    {done ? 'تکمیل' : o.status === 'cancelled' ? 'لغو' : o.status}
                  </span>
                </div>
                <div className="bx-row-sub" style={{ marginBottom: 6 }}>
                  {o.originAddress} → {o.destinationAddress}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span className="bx-row-sub">
                    {tierLabel(o.tier || '')}
                    {o.declaredWeightKg != null ? ` · ${o.declaredWeightKg} کg` : ''}
                    {' · '}
                    {formatJalaliFull(o.createdAt)}
                  </span>
                  <span className="bx-price" style={{ fontSize: '0.88rem' }}>
                    {formatToman(o.quotedPrice || o.finalPrice || 0)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
