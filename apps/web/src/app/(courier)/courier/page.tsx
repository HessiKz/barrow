'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { AdminPanelButton } from '@/components/layouts/AdminPanelButton';
import { NotificationBell } from '@/components/layouts/NotificationBell';
import { InstallRow } from '@/components/pwa/InstallRow';
import {
  Button,
  ErrorState,
  LinkButton,
  ListRow,
  Money,
  Road,
  SectionHeading,
  SkeletonList,
  SkeletonPage,
  SkeletonStats,
  SkyField,
  StatGrid,
  StatTile,
  StatusBadge,
  VehicleIcon,
} from '@/components/ui';
import { RadarIcon, WalletIcon } from '@/components/icons/v2';
import { LocationNotice, OrderRow } from '@/components/courier/live/parts';
import { shortAddress } from '@/lib/format/address';
import s from '@/components/courier/live/live.module.css';
import { apiFetch } from '@/lib/http/api';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';
import { asOrderList, byNewest, fareOf, useCourierOrders } from '@/lib/courier/orders';
import { useCourierPresence } from '@/lib/courier/presence';
import { kycLabel } from '@/lib/auth/me';
import { formatPersianNumber, toPersianDigits } from '@barrow/types';

type Stats = { todayEarnings: number; todayTrips: number; weekTrips: number; walletBalance: number };

const PROGRESS: Record<string, number> = { matched: 0.12, picked_up: 0.42, weight_dispute_pending: 0.42, in_transit: 0.75 };

const ACTIVE_TITLE: Record<string, string> = {
  matched: 'به مبدأ بروید',
  picked_up: 'بار دست شماست',
  weight_dispute_pending: 'منتظر تصمیم فرستنده',
  in_transit: 'به مقصد بروید',
};

export default function CourierHome() {
  const router = useRouter();
  const { online, canGoOnline, busy, message, setOnline, me, meQuery, locationStatus } = useCourierPresence();
  const isAdmin = Boolean(me?.isAdmin);
  const approved = canGoOnline;
  const orders = useCourierOrders({ enabled: Boolean(me) });
  const active = orders.active;

  const stats = useQuery({
    queryKey: ['courier-stats'],
    queryFn: () => apiFetch<Stats>('/api/courier/stats'),
    enabled: Boolean(me),
  });
  const nearby = useQuery({
    queryKey: ['orders-available', 'home'],
    queryFn: async () => asOrderList(await apiFetch('/api/orders/available')),
    enabled: online && approved && orders.data !== undefined && !active,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!me || isAdmin || me.courier === undefined) return;
    const dest = courierPostLoginPath(me.courier);
    if (dest !== '/courier') router.replace(dest);
  }, [me, isAdmin, router]);

  if (meQuery.error && !me) return <ErrorState error={meQuery.error} onRetry={() => void meQuery.refetch()} />;
  if (!me) return <SkeletonPage />;

  const tier = me.courier?.tier ?? 'on_foot';
  const recent = byNewest(orders.data ?? []).filter((o) => o.id !== active?.id).slice(0, 3);
  const balance = stats.data?.walletBalance ?? 0;
  const on = approved && (online || Boolean(active));
  const locationBlocked = locationStatus === 'denied' || locationStatus === 'unavailable';

  const title = !approved
    ? `احراز هویت: ${kycLabel(me.courier?.kycStatus)}`
    : active
      ? (ACTIVE_TITLE[active.status] ?? 'سفارش فعال')
      : online
        ? 'آنلاین هستید'
        : 'آفلاین هستید';

  const lead = !approved
    ? me.courier
      ? 'مدارک شما در حال بررسی است. بعد از تأیید می‌توانید آنلاین شوید و سفارش بگیرید.'
      : 'برای گرفتن سفارش، ثبت‌نام سفیر را کامل کنید.'
    : active
      ? shortAddress(active.status === 'matched' ? active.originAddress : active.destinationAddress)
      : online
        ? nearby.data === undefined
          ? 'در حال جستجوی سفارش نزدیک شما…'
          : nearby.data.length > 0
            ? `${toPersianDigits(nearby.data.length)} سفارش نزدیک شماست.`
            : 'فعلاً سفارشی نزدیک شما نیست.'
        : 'آنلاین شوید تا سفارش‌های نزدیک را ببینید. تا آن موقع جای شما برای کسی فرستاده نمی‌شود.';

  return (
    <div className={`${s.screen} ${s.screenDock}`}>
      <SkyField
        tone={on ? 'day' : 'night'}
        brand="بارو سفیر"
        actions={
          <>
            <AdminPanelButton />
            <NotificationBell href="/courier/notifications" />
          </>
        }
        title={title}
        titleSize={approved ? 32 : 23}
        lead={lead}
        rings={online && approved && !active ? 'online' : undefined}
        className={s.homeField}
        scene={
          active ? undefined : (
            <VehicleIcon tier={tier} size={online ? 128 : 118} tone={on ? 'sky' : 'night'} state={on ? 'selected' : 'idle'} rollIn />
          )
        }
      >
        {approved && active ? (
          <div className={s.road}>
            <Road
              progress={PROGRESS[active.status] ?? 0}
              tier={active.tier}
              size={84}
              moving={active.status !== 'weight_dispute_pending'}
              start="مبدأ"
              end="مقصد"
            />
          </div>
        ) : null}
      </SkyField>

      <div className={s.body}>
        {!approved ? (
          me.courier ? null : (
            <LinkButton href="/courier/register/kyc" size="lg" block>
              تکمیل ثبت‌نام
            </LinkButton>
          )
        ) : orders.error && !orders.data ? (
          <ErrorState compact error={orders.error} onRetry={() => void orders.refetch()} />
        ) : !orders.data ? (
          <SkeletonList rows={1} />
        ) : active ? (
          <>
            <LinkButton href={`/courier/orders/${active.id}`} size="lg" block>
              ادامهٔ سفارش
            </LinkButton>
            <div className={s.between}>
              <StatusBadge status={active.status} />
              <Money amount={fareOf(active)} size="lg" />
            </div>
          </>
        ) : online ? (
          <>
            <LinkButton href="/courier/radar" size="lg" block icon={<RadarIcon size={24} />}>
              دیدن سفارش‌ها
            </LinkButton>
            <Button variant="ghost" block loading={busy} onClick={() => void setOnline(false)}>
              آفلاین شوم
            </Button>
            <p className={`${s.note} ${s.hint}`}>موقعیت شما فرستاده می‌شود. برنامه را باز نگه دارید.</p>
          </>
        ) : (
          <>
            {locationBlocked ? <LocationNotice status={locationStatus} onRetry={() => void setOnline(true)} /> : null}
            <Button size="lg" block loading={busy} icon={<RadarIcon size={24} />} onClick={() => void setOnline(true)}>
              آنلاین شوم
            </Button>
          </>
        )}

        {/* The notice above already says why; after a grant the old reason is stale. */}
        {message && !message.startsWith('موقعیت دریافت نشد') ? (
          <p className={s.error} role="alert">
            {message}
          </p>
        ) : null}

        {balance < 0 ? (
          <ListRow
            href="/courier/earnings"
            icon={<WalletIcon size={23} />}
            iconTone="red"
            title="به بارو بدهکارید"
            subtitle="کارمزد سفرهای نقدی"
            trailing={<Money amount={-balance} size="sm" />}
          />
        ) : null}

        {stats.error && !stats.data ? (
          <ErrorState compact error={stats.error} onRetry={() => void stats.refetch()} />
        ) : !stats.data ? (
          <SkeletonStats />
        ) : (
          <StatGrid>
            <StatTile href="/courier/earnings" label="سفر امروز" value={toPersianDigits(stats.data.todayTrips)} />
            <StatTile href="/courier/earnings" label="تومان امروز" value={formatPersianNumber(stats.data.todayEarnings)} />
            <StatTile href="/courier/earnings" label="سفر این هفته" value={toPersianDigits(stats.data.weekTrips)} />
          </StatGrid>
        )}

        {recent.length > 0 ? (
          <div>
            <SectionHeading title="سفارش‌های اخیر" action={<LinkButton href="/courier/history" variant="ghost" size="sm">همه</LinkButton>} />
            <ul className="ui-stagger">
              {recent.map((o) => (
                <li key={o.id}>
                  <OrderRow order={o} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <InstallRow />
      </div>
    </div>
  );
}
