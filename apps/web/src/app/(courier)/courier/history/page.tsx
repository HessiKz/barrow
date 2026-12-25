'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Badge,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  LinkButton,
  PageHeader,
  Road,
  SectionHeading,
  SkeletonList,
} from '@/components/ui';
import { OrderRow } from '@/components/courier/live/parts';
import s from '@/components/courier/live/live.module.css';
import { isCourierActiveStatus } from '@/lib/courier/active-order';
import { byNewest, useCourierOrders } from '@/lib/courier/orders';
import { statusOf } from '@/lib/status';
import { shortAddress } from '@/lib/format/address';

type Filter = 'all' | 'done' | 'cancelled';

const PROGRESS: Record<string, number> = { matched: 0.12, picked_up: 0.42, weight_dispute_pending: 0.42, in_transit: 0.75 };
const DONE = new Set(['delivered', 'paid', 'closed']);
const FILTERS: { key: Filter; label: string; match: (status: string) => boolean }[] = [
  { key: 'all', label: 'همه', match: () => true },
  { key: 'done', label: 'تحویل‌شده', match: (status) => DONE.has(status) },
  { key: 'cancelled', label: 'لغوشده', match: (status) => status === 'cancelled' },
];

export default function History() {
  const orders = useCourierOrders();
  const active = orders.active;
  const [filter, setFilter] = useState<Filter>('all');
  const all = orders.data ?? [];
  // The API returns the latest 50 only, so at the cap a count would not be a total.
  const capped = all.length >= 50;
  // A live order has its own card on top, so it is not repeated in the list.
  const past = byNewest(all.filter((o) => !isCourierActiveStatus(o.status)));
  const match = FILTERS.find((f) => f.key === filter)!.match;
  const list = past.filter((o) => match(o.status));

  return (
    <div className={`${s.screen} ${s.screenDock}`}>
      <PageHeader title="سفارش‌ها" />
      <div className={s.body}>
        {orders.error && !orders.data ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : !orders.data ? (
          <SkeletonList rows={6} />
        ) : all.length === 0 ? (
          <EmptyState
            title="هنوز سفارشی نگرفته‌اید"
            description="اولین سفارش را از سفارش‌یاب بگیرید."
            action={<LinkButton href="/courier/radar">رفتن به سفارش‌یاب</LinkButton>}
          />
        ) : (
          <>
            {active ? (
              <Link href={`/courier/orders/${active.id}`} className={s.activeCard}>
                <span className={s.between}>
                  <b>{statusOf('order', active.status).label}</b>
                  <Badge tone="ink">ادامهٔ سفارش</Badge>
                </span>
                <Road
                  progress={PROGRESS[active.status] ?? 0}
                  tier={all.find((o) => o.id === active.id)?.tier}
                  moving={active.status !== 'weight_dispute_pending'}
                  start={shortAddress(active.originAddress)}
                  end={shortAddress(active.destinationAddress)}
                />
              </Link>
            ) : null}
            {past.length > 0 ? (
              <>
                {active ? <SectionHeading title="قبلی‌ها" /> : null}
                <ChipRow label="وضعیت سفارش">
                  {FILTERS.map((f) => (
                    <Chip
                      key={f.key}
                      selected={filter === f.key}
                      count={capped ? undefined : past.filter((o) => f.match(o.status)).length}
                      onClick={() => setFilter(f.key)}
                    >
                      {f.label}
                    </Chip>
                  ))}
                </ChipRow>
                {list.length === 0 ? (
                  <EmptyState compact title="سفارشی در این دسته نیست" />
                ) : (
                  <ul key={filter} className="ui-stagger">
                    {list.map((o) => (
                      <li key={o.id}>
                        <OrderRow order={o} />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}
            {capped ? <p className={s.note}>۵۰ سفارش آخر نشان داده می‌شود.</p> : null}
          </>
        )}
      </div>
    </div>
  );
}
