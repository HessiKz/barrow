'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { formatToman } from '@barrow/types';
import { formatOrderNumber } from '@/lib/orders/contact';
import { courierPaymentLabel } from '@/lib/payments/labels';
import {
  courierStatusLabel,
  findCourierActiveOrder,
} from '@/lib/courier/active-order';
import { acceptOrder, asOrderList, formatKm, type CourierOrder } from '@/lib/courier/orders';

type SortKey = 'nearest' | 'newest' | 'price';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'nearest', label: 'نزدیک‌ترین' },
  { key: 'newest', label: 'جدیدترین' },
  { key: 'price', label: 'بیشترین درآمد' },
];

function sortOrders(list: CourierOrder[], key: SortKey): CourierOrder[] {
  const out = list.slice();
  if (key === 'nearest') {
    out.sort((a, b) => (a.pickupDistanceM ?? Number.MAX_SAFE_INTEGER) - (b.pickupDistanceM ?? Number.MAX_SAFE_INTEGER));
  } else if (key === 'newest') {
    out.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else {
    out.sort((a, b) => (b.quotedPrice ?? 0) - (a.quotedPrice ?? 0));
  }
  return out;
}

function tierLabel(t: string) {
  if (t === 'four_wheel') return 'گاری';
  if (t === 'hand_cart') return 'چرخ‌دستی';
  if (t === 'two_wheel') return 'دوچرخه';
  return 'پیاده';
}

export default function AvailableOrders() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: orders, isLoading } = useQuery({
    queryKey: ['orders-available'],
    queryFn: async () => (await fetch('/api/orders/available')).json(),
    staleTime: 0,
    refetchInterval: 10_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    refetchInterval: 15_000,
  });

  const activeOrder = findCourierActiveOrder(courierOrders);
  const hadActiveOrder = useRef(false);

  useEffect(() => {
    if (activeOrder) {
      hadActiveOrder.current = true;
      return;
    }
    if (hadActiveOrder.current) {
      hadActiveOrder.current = false;
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
    }
  }, [activeOrder, qc]);

  const [sort, setSort] = useState<SortKey>('nearest');
  const accept = useMutation({
    mutationFn: acceptOrder,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
      void qc.invalidateQueries({ queryKey: ['courier-orders'] });
      router.push(`/courier/orders/${data.id}`);
    },
  });

  const list = sortOrders(asOrderList(orders), sort);

  return (
    <>
      <AppHeader title="سفارش‌های در دسترس" brand={false} backHref="/courier" />
      <div className="bx-page">
        {activeOrder ? (
          <Link
            href={`/courier/orders/${activeOrder.id}`}
            className="bx-row"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent-600) 30%, var(--cream-200))',
              marginBottom: 14,
            }}
          >
            <div className="bx-row-body">
              <div className="bx-row-title">سفارش فعال داری</div>
              <div className="bx-row-sub">
                {activeOrder.originAddress} → {activeOrder.destinationAddress}
              </div>
            </div>
            <span className="bx-badge bx-badge-live">{courierStatusLabel(activeOrder.status)}</span>
          </Link>
        ) : null}

        {activeOrder ? (
          <div className="bx-empty" style={{ marginBottom: 14 }}>
            تا پایان سفارش فعال نمی‌توانی سفارش جدید بگیری. روی کارت بالا بزن تا آدرس و نقشه را ببینی.
          </div>
        ) : (
          <div className="bx-chip-row" style={{ marginBottom: 14 }}>
            {SORTS.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`bx-chip${sort === s.key ? ' is-active' : ''}`}
                onClick={() => setSort(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {accept.isError ? (
          <div className="bx-row-sub" style={{ color: 'var(--danger)', marginBottom: 12 }}>
            {(accept.error as Error).message}
          </div>
        ) : null}

        {isLoading && <div className="bx-empty">در حال بارگذاری…</div>}
        {!isLoading && !activeOrder && list.length === 0 && (
          <div className="bx-empty">سفارشی در دسترس نیست</div>
        )}

        {!activeOrder ? (
          <div className="bx-list">
            {list.map((o) => (
              <div key={o.id} className="bx-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span className="bx-price">{formatOrderNumber(o.orderNumber)}</span>
                  <span className="bx-badge">{tierLabel(o.tier)}</span>
                </div>
                <div className="bx-row-title" style={{ marginBottom: 4 }}>
                  {o.originAddress} → {o.destinationAddress}
                </div>
                <div className="bx-row-sub" style={{ marginBottom: 8 }}>
                  {o.pickupDistanceM != null ? `${formatKm(o.pickupDistanceM)} تا مبدأ · ` : ''}
                  {o.walkingDistanceM ? `${Math.round(o.walkingDistanceM / 100) / 10} ک.م · ` : ''}
                  {o.declaredWeightKg} کیلو · {o.quotedPrice ? formatToman(o.quotedPrice) : '—'}
                </div>
                <div className="bx-row-sub" style={{ marginBottom: 12, fontWeight: 800, color: 'var(--accent-600)' }}>
                  {courierPaymentLabel(o)}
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
        ) : null}
      </div>
    </>
  );
}
