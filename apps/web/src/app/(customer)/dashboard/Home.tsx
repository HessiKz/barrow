'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toPersianDigits } from '@barrow/types';
import { useLoginModal } from '@/components/auth/LoginModal';
import { AdminPanelButton } from '@/components/layouts/AdminPanelButton';
import { NotificationBell } from '@/components/layouts/NotificationBell';
import { ChevronLeftIcon, PlusIcon, PhoneIcon, MessageIcon } from '@/components/icons/v2';
import { OrderProgress } from '@/components/order/OrderProgress';
import { ServicePicker } from '@/components/order/ServicePicker';
import { InstallRow } from '@/components/pwa/InstallRow';
import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LinkButton,
  ListRow,
  Money,
  RouteLine,
  SectionHeading,
  SkeletonList,
  SkyField,
  Surface,
  VehicleIcon,
} from '@/components/ui';
import { fetchMe, ME_QUERY_KEY } from '@/lib/auth/me';
import { apiFetch } from '@/lib/http/api';
import { shortAddress } from '@/lib/format/address';
import { preloadMapAssets } from '@/lib/maps/preload';
import { statusOf } from '@/lib/status';
import { telHref } from '@/lib/orders/contact';
import { missingStepHref, useDraftOwner, useDraftReady, useOrderDraft } from '@/lib/store/order-draft';
import type { OrderRecord } from '../order/_lib/order';
import styles from './dashboard.module.css';

/** Statuses that are under way: the order is on the road and shown in the sky. */
const PROGRESS: Record<string, number> = {
  placed: 0.08,
  matched: 0.3,
  picked_up: 0.55,
  weight_dispute_pending: 0.55,
  in_transit: 0.8,
};

/** The sky's title for the live order; other statuses use the status label. */
const LIVE_TITLE: Record<string, string> = {
  in_transit: 'سفیر با بار شما در راه است',
};

function clock(value?: string | null) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return toPersianDigits(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }).format(d));
}

export default function CustomerHome({ maybeSignedIn }: { maybeSignedIn: boolean }) {
  const ready = useDraftReady();
  const { openLogin } = useLoginModal();
  const { origin, destination, tier, setTier, reset } = useOrderDraft();

  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe, staleTime: 15_000, retry: false });
  const userId = me.data?.id ?? null;
  useDraftOwner(me.isPending ? undefined : userId);

  const orders = useQuery({
    queryKey: ['orders'],
    enabled: Boolean(userId),
    queryFn: ({ signal }) => apiFetch<OrderRecord[] | null>('/api/orders', { signal }),
    select: (data) => data ?? [],
    refetchOnMount: 'always',
    // Only while something is under way, and only while the tab is visible.
    refetchInterval: (q) => (q.state.data?.some((o) => o.status in PROGRESS) ? 10_000 : false),
  });
  const list = userId ? orders.data : undefined;
  const live = list?.filter((o) => o.status in PROGRESS) ?? [];
  const active = live[0];
  const recent = list?.filter((o) => !(o.status in PROGRESS)).slice(0, 3);

  // The courier's phone is only in the order detail.
  const detail = useQuery({
    queryKey: ['order', active?.id],
    enabled: Boolean(active),
    queryFn: ({ signal }) => apiFetch<OrderRecord>(`/api/orders/${active!.id}`, { signal }),
    refetchInterval: 10_000,
  });
  const courier = detail.data?.courier;
  const tel = telHref(courier?.phone);

  // The map is not shown on home; its assets load once the page is idle.
  useEffect(() => {
    const start = () => void preloadMapAssets();
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(start, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(start, 400);
    return () => window.clearTimeout(t);
  }, []);

  const draft = ready ? { origin, destination, tier } : {};
  const started = Boolean(draft.origin);
  // With a vehicle chosen too, only the parcel details are left. Before hydration
  // there is no draft to read and /order works out the step itself.
  const nextHref = missingStepHref(draft) ? '/order' : '/order/details';

  const pickedAt = clock(active?.pickedUpAt);
  const bell = userId ? <NotificationBell href="/customer/notifications" /> : null;

  // Until the session and, for a signed-in person, the orders are known, the page keeps the
  // same space: the sky at its guest height and placeholders for what follows. Otherwise the
  // guest, live and empty layouts would replace each other on screen (layout shift).
  // The session query can keep retrying a 401 for seconds; a guest must not wait for that.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), 1200);
    return () => window.clearTimeout(t);
  }, []);
  // Only a visitor with a session cookie waits for the session. A guest gets the complete home at once.
  // Once the session query has answered, its result decides (the prop may be stale after a sign-in or out).
  const booting = maybeSignedIn && !waited && (me.isPending || (Boolean(userId) && orders.isPending));
  if (booting) {
    return (
      <>
        <SkyField brand="بارو" height={276} />
        <div className={styles.page} aria-busy="true">
          <div className={styles.reserve} />
          <SkeletonList rows={3} />
        </div>
      </>
    );
  }

  return (
    <>
      {active ? (
        <SkyField
          brand="بارو"
          actions={bell}
          title={LIVE_TITLE[active.status] ?? statusOf('order', active.status).label}
          lead={pickedAt ? `بار را ساعت ${pickedAt} از ${shortAddress(active.originAddress)} برداشت.` : undefined}
          height={322}
        >
          <div className={styles.road}>
            <OrderProgress
              status={active.status}
              tier={active.tier}
              onWhite={false}
              size={84}
              start={<span className={styles.end}>{shortAddress(active.originAddress)}</span>}
              end={<span className={styles.end}>{shortAddress(active.destinationAddress)}</span>}
            />
          </div>
        </SkyField>
      ) : (
        <SkyField
          brand="بارو"
          actions={
            userId ? (
              bell
            ) : me.isFetched || !maybeSignedIn ? (
              <Button variant="white" size="sm" className={styles.login} onClick={openLogin}>
                ورود
              </Button>
            ) : null
          }
          title="بار را کجا ببریم؟"
          lead="سفیر پیاده، دوچرخه، چرخ‌دستی یا گاری، همین نزدیکی."
          height={276}
          scene={<VehicleIcon tier="four_wheel" tone="sky" size={98} rollIn />}
        />
      )}

      <div className={styles.page}>
        {active ? (
          <>
            {courier ? (
              <div className={styles.contact}>
                <LinkButton href={`/order/track/${active.id}?chat=1`} variant="secondary" icon={<MessageIcon size={21} />}>
                  گفتگو
                </LinkButton>
                {tel ? (
                  <LinkButton href={tel} variant="secondary" icon={<PhoneIcon size={21} />}>
                    تماس
                  </LinkButton>
                ) : (
                  <Button variant="secondary" disabled title="شماره‌ای برای تماس نیست">
                    <PhoneIcon size={21} />
                    تماس
                  </Button>
                )}
              </div>
            ) : (
              <LinkButton href={`/order/track/${active.id}`} variant="secondary" block data-live>
                پیگیری سفارش
              </LinkButton>
            )}
            {live.length > 1 ? (
              <Link href="/customer/orders?filter=active" className={styles.more}>
                {toPersianDigits(String(live.length - 1))} سفارش فعال دیگر هم دارید
                <ChevronLeftIcon size={20} />
              </Link>
            ) : null}
            <Link href={nextHref} className={styles.again}>
              <span className={styles.againIcon}>
                <PlusIcon size={24} />
              </span>
              <span className={styles.grow}>
                <strong>بار دیگری هم دارید؟</strong>
                <small>سفارش تازه ثبت کنید</small>
              </span>
              <ChevronLeftIcon size={22} />
            </Link>
          </>
        ) : (
          <>
            <section aria-label="بار را کجا ببریم؟" className={styles.ask}>
            <Surface padded>
              <RouteLine
                divided
                origin={{
                  label: draft.origin?.label ?? 'از کجا؟',
                  href: '/order?step=origin',
                  trailing: <ChevronLeftIcon size={22} />,
                }}
                destination={{
                  label: draft.destination?.label ?? 'به کجا؟',
                  href: '/order?step=dest',
                  trailing: <ChevronLeftIcon size={22} />,
                }}
              />
            </Surface>
            <LinkButton href={nextHref} size="lg" block onPointerEnter={() => void preloadMapAssets()}>
              {started ? 'ادامهٔ سفارش' : 'ارسال بار'}
            </LinkButton>
            {started ? (
              <Button variant="ghost" block onClick={reset}>
                پاک کردن و شروع دوباره
              </Button>
            ) : null}
            </section>
            <section aria-labelledby="home-vehicles">
              <SectionHeading title={<span id="home-vehicles">با چه وسیله‌ای؟</span>} />
              <ServicePicker value={draft.tier} onChange={setTier} href={(t) => `/order?tier=${t}`} />
            </section>
          </>
        )}

        {userId ? (
          <section aria-labelledby="home-recent">
            <SectionHeading
              title={<span id="home-recent">سفارش‌های اخیر</span>}
              action={
                recent?.length ? (
                  <Link href="/customer/orders" className={styles.all}>
                    همه
                  </Link>
                ) : undefined
              }
            />
            {orders.isError && !orders.data ? (
              <ErrorState compact error={orders.error} onRetry={() => void orders.refetch()} />
            ) : !recent ? (
              <SkeletonList rows={3} />
            ) : recent.length === 0 ? (
              <EmptyState
                compact
                title="هنوز باری نفرستاده‌اید"
                description="اولین سفارش که ثبت شد، اینجا می‌آید."
              />
            ) : (
              <ul className="ui-stagger">
                {recent.map((o) => (
                  <li key={o.id}>
                    <ListRow
                      chevron={false}
                      href={`/customer/orders/${o.id}`}
                      leading={<VehicleIcon tier={o.tier} size={44} />}
                      title={shortAddress(o.destinationAddress)}
                      subtitle={
                        <>
                          <DateText value={o.createdAt} /> · از {shortAddress(o.originAddress)}
                        </>
                      }
                      trailing={<Money amount={o.quotedPrice} />}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        <section className={styles.courierRow} aria-labelledby="home-courier">
          <h2 id="home-courier">سفیر هستید؟</h2>
          <LinkButton href="/courier-login" variant="ghost" prefetch={false} data-no-transition="true">
            ورود سفیران
          </LinkButton>
        </section>

        <AdminPanelButton variant="row" />
        <InstallRow />
      </div>
    </>
  );
}
