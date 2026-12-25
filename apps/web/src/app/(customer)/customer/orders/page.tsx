'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { orderFareAmount, toPersianDigits } from '@barrow/types';
import {
  Badge,
  Button,
  Chip,
  ChipRow,
  DateText,
  EmptyState,
  ErrorState,
  LinkButton,
  ListRow,
  Money,
  PageHeader,
  Done,
  SectionHeading,
  SkeletonList,
  VehicleIcon,
} from '@/components/ui';
import { OrderProgress } from '@/components/order/OrderProgress';
import { apiFetch } from '@/lib/http/api';
import { shortAddress } from '@/lib/format/address';
import { formatOrderNumber } from '@/lib/orders/contact';
import { isActiveOrder, isCancelledOrder, matchesFilter, ORDER_FILTERS, parseOrderFilter, type OrderFilter } from '@/lib/orders/status';
import { statusOf } from '@/lib/status';
import type { OrderView } from '@/lib/orders/types';
import { useUrlState } from '@/lib/ui/use-url-state';
import styles from './orders.module.css';

const FILTER_LABEL: Record<OrderFilter, string> = {
  all: 'همه',
  active: 'فعال',
  done: 'تمام‌شده',
  cancelled: 'لغو شده',
};

/** A live order: a sky card with its own vehicle on the road. */
function ActiveCard({ order }: { order: OrderView }) {
  return (
    <Link href={`/order/track/${order.id}`} className={styles.active} aria-label={`پیگیری سفارش ${formatOrderNumber(order.orderNumber)}`}>
      <span className={styles.activeHead}>
        <b className={styles.activeTitle}>{statusOf('order', order.status).label}</b>
        <Badge tone="ink">پیگیری</Badge>
      </span>
      <OrderProgress
        status={order.status}
        tier={order.tier}
        onWhite={false}
        size={52}
        start={shortAddress(order.originAddress)}
        end={shortAddress(order.destinationAddress)}
      />
    </Link>
  );
}

/** A finished or cancelled order: vehicle, destination, date and origin, fare and the outcome. */
function OrderRow({ order }: { order: OrderView }) {
  const fare = orderFareAmount(order);
  return (
    <ListRow
      href={`/customer/orders/${order.id}`}
      chevron={false}
      wrap
      leading={<VehicleIcon tier={order.tier} size={44} />}
      title={shortAddress(order.destinationAddress)}
      subtitle={
        <>
          <DateText value={order.createdAt} />، از {shortAddress(order.originAddress)}
        </>
      }
      trailing={
        <span className={styles.end}>
          <Money amount={fare} size="sm" />
          {isCancelledOrder(order.status) ? <Badge tone="red">لغو شد</Badge> : <Done>تحویل شد</Done>}
        </span>
      }
    />
  );
}

export default function OrdersPage() {
  const [rawFilter, setFilter] = useUrlState('filter', 'all');
  const filter = parseOrderFilter(rawFilter);

  const query = useQuery({
    queryKey: ['orders'],
    queryFn: () => apiFetch<OrderView[]>('/api/orders'),
    // Only while something is still moving, and only while this tab is visible.
    refetchInterval: (q) => ((q.state.data ?? []).some((o) => isActiveOrder(o.status)) ? 15_000 : false),
  });

  const all = Array.isArray(query.data) ? query.data : [];
  const shown = all.filter((o) => matchesFilter(o.status, filter));
  const live = shown.filter((o) => isActiveOrder(o.status));
  const past = shown.filter((o) => !isActiveOrder(o.status));
  // The API returns the latest 50 only, so at the cap a count would not be a total.
  const capped = all.length >= 50;
  const counts: Record<OrderFilter, number> = {
    all: all.length,
    active: all.filter((o) => matchesFilter(o.status, 'active')).length,
    done: all.filter((o) => matchesFilter(o.status, 'done')).length,
    cancelled: all.filter((o) => matchesFilter(o.status, 'cancelled')).length,
  };

  return (
    <>
      <PageHeader title="سفارش‌ها" />
      <div className={styles.page}>
        <ChipRow label="فیلتر سفارش‌ها" className={styles.filters}>
          {ORDER_FILTERS.map((key) => (
            <Chip key={key} selected={filter === key} count={query.data && !capped ? counts[key] : undefined} onClick={() => setFilter(key)}>
              {FILTER_LABEL[key]}
            </Chip>
          ))}
        </ChipRow>

        {query.isPending ? (
          <SkeletonList rows={4} />
        ) : query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : all.length === 0 ? (
          <EmptyState
            title="هنوز سفارشی ندارید"
            description="اولین بار را بفرستید. سفیر را بر اساس نوع بار انتخاب می‌کنید."
            action={<LinkButton href="/order">ارسال بار</LinkButton>}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            compact
            title="سفارشی در این بخش نیست"
            description={`از ${toPersianDigits(all.length)} سفارش، هیچ‌کدام ${FILTER_LABEL[filter]} نیست.`}
            action={
              <Button variant="outline" onClick={() => setFilter('all')}>
                نمایش همه
              </Button>
            }
          />
        ) : (
          <>
            {live.length > 0 ? (
              <div className={styles.cards}>
                {live.map((order) => (
                  <ActiveCard key={order.id} order={order} />
                ))}
              </div>
            ) : null}
            {past.length > 0 ? (
              <section aria-label="فهرست سفارش‌ها">
                {live.length > 0 ? <SectionHeading title="قبلی‌ها" /> : null}
                <ul className={`${styles.list} ui-stagger`}>
                  {past.map((order) => (
                    <li key={order.id}>
                      <OrderRow order={order} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {capped ? <p className={styles.note}>۵۰ سفارش آخر نشان داده می‌شود.</p> : null}
          </>
        )}
      </div>
    </>
  );
}
