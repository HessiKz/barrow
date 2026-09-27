'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { GariIcon, HandCartIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';
import { formatToman, formatJalaliFull, toPersianDigits } from '@barrow/types';

type Filter = 'all' | 'active' | 'done' | 'cancelled';

const ACTIVE = ['placed', 'matched', 'picked_up', 'in_transit', 'weight_dispute_pending'];

function statusMeta(status: string) {
  if (ACTIVE.includes(status)) return { label: 'فعال', cls: 'bx-badge-live' };
  if (status === 'delivered' || status === 'paid' || status === 'closed') return { label: 'تمام‌شده', cls: 'bx-badge-ok' };
  if (status === 'cancelled') return { label: 'لغو', cls: 'bx-badge-bad' };
  return { label: status, cls: 'bx-badge' };
}

function TierGlyph({ tier }: { tier: string }) {
  if (tier === 'four_wheel') return <GariIcon size={22} />;
  if (tier === 'hand_cart') return <HandCartIcon size={22} />;
  if (tier === 'two_wheel') return <DollyIcon size={22} />;
  return <WalkIcon size={22} />;
}

export default function OrdersHistoryPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const { data: orders } = useQuery({
    queryKey: ['orders'],
    queryFn: async () => (await fetch('/api/orders')).json(),
  });
  const items = Array.isArray(orders) ? orders : [];

  const filtered = useMemo(() => {
    return items.filter((o: any) => {
      if (filter === 'active') return ACTIVE.includes(o.status);
      if (filter === 'done') return ['delivered', 'paid', 'closed'].includes(o.status);
      if (filter === 'cancelled') return o.status === 'cancelled';
      return true;
    });
  }, [items, filter]);

  const activeCount = items.filter((o: any) => ACTIVE.includes(o.status)).length;
  const doneCount = items.filter((o: any) => o.status === 'delivered').length;

  return (
    <>
      <AppHeader title="سفرها" brand={false} />
      <div className="bx-page">
        <div className="bx-stat-grid" style={{ marginBottom: 14 }}>
          <div className="bx-stat">
            <div className="bx-stat-val accent">{toPersianDigits(activeCount)}</div>
            <div className="bx-stat-label">فعال</div>
          </div>
          <div className="bx-stat">
            <div className="bx-stat-val">{toPersianDigits(doneCount)}</div>
            <div className="bx-stat-label">تمام‌شده</div>
          </div>
          <div className="bx-stat">
            <div className="bx-stat-val">{toPersianDigits(items.length)}</div>
            <div className="bx-stat-label">کل</div>
          </div>
        </div>

        <div className="bx-chip-row" style={{ marginBottom: 14 }}>
          {(
            [
              ['all', 'همه'],
              ['active', 'فعال'],
              ['done', 'تمام‌شده'],
              ['cancelled', 'لغو'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`bx-chip${filter === key ? ' is-active' : ''}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <AdBanner slot="orders_list" />

        {filtered.length === 0 ? (
          <div className="bx-empty">سفری در این بخش نیست</div>
        ) : (
          <div className="bx-list">
            {filtered.map((o: any) => {
              const badge = statusMeta(o.status);
              return (
                <Link key={o.id} href={`/customer/orders/${o.id}`} className="bx-row">
                  <div className="bx-row-icon">
                    <TierGlyph tier={o.tier} />
                  </div>
                  <div className="bx-row-body">
                    <div className="bx-row-title">
                      {o.originAddress} → {o.destinationAddress}
                    </div>
                    <div className="bx-row-sub">
                      {toPersianDigits(o.orderNumber)} · {o.createdAt ? formatJalaliFull(o.createdAt) : ''}
                    </div>
                  </div>
                  <div className="bx-row-meta">
                    <span className={`bx-badge ${badge.cls}`}>{badge.label}</span>
                    <div className="bx-price" style={{ marginTop: 6 }}>
                      {formatToman(o.quotedPrice)}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
