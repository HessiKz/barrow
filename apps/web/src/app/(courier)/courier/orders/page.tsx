'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import {
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  LinkButton,
  PageHeader,
  SkeletonList,
  Surface,
} from '@/components/ui';
import { CheckIcon } from '@/components/icons/v2';
import { OfferDetails } from '@/components/courier/live/parts';
import s from '@/components/courier/live/live.module.css';
import { apiFetch, errorMessage } from '@/lib/http/api';
import {
  asOrderList,
  fareOf,
  useAcceptOrder,
  useCourierOrders,
  type CourierOrder,
} from '@/lib/courier/orders';
import { useCourierPresence } from '@/lib/courier/presence';

type SortKey = 'nearest' | 'newest' | 'price';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'nearest', label: 'نزدیک‌ترین' },
  { key: 'newest', label: 'جدیدترین' },
  { key: 'price', label: 'بیشترین کرایه' },
];

const COMPARE: Record<SortKey, (a: CourierOrder, b: CourierOrder) => number> = {
  nearest: (a, b) => (a.pickupDistanceM ?? Number.MAX_SAFE_INTEGER) - (b.pickupDistanceM ?? Number.MAX_SAFE_INTEGER),
  newest: (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  price: (a, b) => (fareOf(b) ?? 0) - (fareOf(a) ?? 0),
};

export default function AvailableOrders() {
  const router = useRouter();
  const { me, canGoOnline } = useCourierPresence();
  const orders = useCourierOrders();
  const active = orders.active;
  const [sort, setSort] = useState<SortKey>('nearest');

  const available = useQuery({
    queryKey: ['orders-available', 'list'],
    queryFn: async () => asOrderList(await apiFetch('/api/orders/available')),
    enabled: canGoOnline && orders.data !== undefined && !active,
    refetchInterval: 15_000,
  });
  const accept = useAcceptOrder((id) => router.push(`/courier/orders/${id}`));
  const list = (available.data ?? []).slice().sort(COMPARE[sort]);
  const error = orders.error && !orders.data ? orders : available.error && !available.data ? available : null;

  return (
    <div className={`${s.screen} ${s.screenDock}`}>
      <PageHeader title="سفارش‌های نزدیک" backHref="/courier" />
      <div className={s.body}>
        {me && !canGoOnline ? (
          <EmptyState
            title="هنوز نمی‌توانید سفارش بگیرید"
            description="بعد از تأیید احراز هویت، سفارش‌ها اینجا می‌آیند."
            action={<LinkButton href="/courier">وضعیت حساب</LinkButton>}
          />
        ) : error ? (
          <ErrorState error={error.error} onRetry={() => void error.refetch()} />
        ) : active ? (
          <EmptyState
            title="یک سفارش فعال دارید"
            description="تا تحویل آن، سفارش تازه‌ای نمی‌توانید بگیرید."
            action={<LinkButton href={`/courier/orders/${active.id}`}>ادامهٔ سفارش</LinkButton>}
          />
        ) : !available.data ? (
          <SkeletonList rows={4} />
        ) : list.length === 0 ? (
          <EmptyState
            title="فعلاً سفارشی در محدوده نیست"
            description="محدودهٔ جستجو را در سفارش‌یاب بزرگ‌تر کنید."
            action={<LinkButton href="/courier/radar">رفتن به سفارش‌یاب</LinkButton>}
          />
        ) : (
          <>
            <ChipRow label="ترتیب سفارش‌ها">
              {SORTS.map((item) => (
                <Chip key={item.key} selected={sort === item.key} onClick={() => setSort(item.key)}>
                  {item.label}
                </Chip>
              ))}
            </ChipRow>
            <div className={`${s.stack} ui-stagger`}>
              {list.map((o) => {
                const failed = accept.isError && accept.variables === o.id;
                return (
                  <Surface key={o.id} padded className={s.offer}>
                    <OfferDetails order={o} inCard />
                    <Button
                      block
                      icon={<CheckIcon size={20} />}
                      loading={accept.isPending && accept.variables === o.id}
                      disabled={accept.isPending}
                      onClick={() => accept.mutate(o.id)}
                    >
                      قبول سفارش
                    </Button>
                    {failed ? (
                      <p className={s.error} role="alert">
                        {errorMessage(accept.error)}
                      </p>
                    ) : null}
                  </Surface>
                );
              })}
            </div>
          </>
        )}
        {/* A refused offer usually leaves the list, so the reason is repeated here. */}
        {accept.isError && !list.some((o) => o.id === accept.variables) ? (
          <p className={s.error} role="alert">
            {errorMessage(accept.error)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
