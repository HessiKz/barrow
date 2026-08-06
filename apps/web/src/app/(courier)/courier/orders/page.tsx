'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatToman } from '@barrow/types';

function tierLabel(t: string) {
  if (t === 'four_wheel') return 'گاری';
  if (t === 'hand_cart') return 'چرخ‌دستی';
  if (t === 'two_wheel') return 'دوچرخه';
  return 'پیاده';
}

export default function AvailableOrders() {
  const qc = useQueryClient();
  const { data: orders, isLoading } = useQuery({
    queryKey: ['orders-available'],
    queryFn: async () => (await fetch('/api/orders/available')).json(),
  });
  const accept = useMutation({
    mutationFn: async (id: string) => {
      const r = await fetch(`/api/orders/${id}/accept`, { method: 'POST' });
      if (!r.ok) throw new Error('accept failed');
      return r.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders-available'] }),
  });

  const list = Array.isArray(orders) ? orders : [];

  return (
    <>
      <AppHeader title="سفارش‌های در دسترس" brand={false} backHref="/courier" />
      <div className="bx-page">
        <div className="bx-chip-row" style={{ marginBottom: 14 }}>
          <button type="button" className="bx-chip is-active">نزدیک‌ترین</button>
          <button type="button" className="bx-chip">جدیدترین</button>
          <button type="button" className="bx-chip">بیشترین درآمد</button>
        </div>

        {isLoading && <div className="bx-empty">در حال بارگذاری…</div>}
        {!isLoading && list.length === 0 && <div className="bx-empty">سفارشی در دسترس نیست</div>}

        <div className="bx-list">
          {list.map((o: any) => (
            <div key={o.id} className="bx-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span className="bx-price">{o.orderNumber || o.id}</span>
                <span className="bx-badge">{tierLabel(o.tierCategory || o.tier)}</span>
              </div>
              <div className="bx-row-title" style={{ marginBottom: 4 }}>
                {o.originAddress} → {o.destinationAddress}
              </div>
              <div className="bx-row-sub" style={{ marginBottom: 12 }}>
                {o.walkingDistanceM ? `${Math.round(o.walkingDistanceM / 100) / 10} ک.م · ` : ''}
                {o.declaredWeightKg} کیلو · {o.quotedPrice ? formatToman(o.quotedPrice) : '—'}
              </div>
              <button
                type="button"
                className="bx-btn"
                disabled={accept.isPending}
                onClick={() => accept.mutate(o.id)}
              >
                پذیرفتن سفارش
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
