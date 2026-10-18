'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { AdminPanelButton } from '@/components/layouts/AdminPanelButton';
import { RadarIcon } from '@/components/icons/NavIcons';
import { TierIcon, type TierVisual } from '@/components/icons/TierIcon';
import { formatOrderFare, formatToman } from '@barrow/types';
import { formatOrderNumber } from '@/lib/orders/contact';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';
import { courierStatusLabel, findCourierActiveOrder } from '@/lib/courier/active-order';
import { asOrderList, relativeTimeFa } from '@/lib/courier/orders';
import { useCourierPresence } from '@/lib/courier/presence';
import { kycLabel } from '@/lib/auth/me';

function statusTone(status: string): 'ok' | 'bad' | 'live' {
  if (status === 'delivered') return 'ok';
  if (status === 'cancelled') return 'bad';
  return 'live';
}

export default function CourierDashboard() {
  const router = useRouter();
  const { online, canGoOnline, busy, message, setOnline, me } = useCourierPresence();
  const isAdmin = Boolean(me?.isAdmin);
  const kycStatus = me?.courier?.kycStatus;
  const blocked = me?.courier?.kycStatus === 'rejected' && !isAdmin;

  const { data: stats } = useQuery({
    queryKey: ['courier-stats'],
    queryFn: async () => {
      const res = await fetch('/api/courier/stats');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'stats failed');
      return json;
    },
    enabled: Boolean(me) && !blocked,
  });
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    enabled: Boolean(me) && !blocked,
    refetchInterval: 15_000,
  });
  const { data: available } = useQuery({
    queryKey: ['orders-available'],
    queryFn: async () => (await fetch('/api/orders/available')).json(),
    enabled: online && canGoOnline,
    refetchInterval: online ? 15_000 : false,
  });

  useEffect(() => {
    if (!me || isAdmin || me.courier === undefined) return;
    const dest = courierPostLoginPath(me.courier);
    if (dest !== '/courier') router.replace(dest);
  }, [me, isAdmin, router]);

  if (!me || blocked) {
    return (
      <div className="bx-page bx-courier-loading">
        <span className="bx-spinner" aria-hidden="true" />
        در حال بررسی وضعیت سفیر…
      </div>
    );
  }

  const activeOrder = findCourierActiveOrder(courierOrders);
  const latest = asOrderList(courierOrders)
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 4);
  const nearbyCount = asOrderList(available).length;
  const name = me.fullName || 'سفیر';

  return (
    <>
      <AppHeader title={`سلام، ${name.split(' ')[0]}`} brand right={<AdminPanelButton />} />
      <div className="bx-page bx-stagger">
        {!canGoOnline ? (
          <div className="bx-kyc-banner" role="status">
            <span className="bx-kyc-banner-dot" aria-hidden="true" />
            <div>
              <strong>احراز هویت: {kycLabel(kycStatus)}</strong>
              <p>
                {me.courier
                  ? 'مدارک شما در صف بررسی است. بعد از تأیید، آنلاین شدن و پذیرش سفارش فعال می‌شود.'
                  : 'برای دریافت سفارش، ثبت‌نام سفیر را کامل کن.'}
              </p>
            </div>
            {!me.courier ? (
              <Link href="/courier/register/kyc" className="bx-kyc-banner-cta">
                تکمیل
              </Link>
            ) : null}
          </div>
        ) : null}

        <section className={`bx-presence${online ? ' is-online' : ''}`} aria-live="polite">
          <div className="bx-presence-orb" aria-hidden="true">
            <span />
          </div>
          <div className="bx-presence-text">
            <div className="bx-presence-title">{online ? 'آنلاین هستی' : 'آفلاین هستی'}</div>
            <div className="bx-presence-sub">
              {activeOrder
                ? 'سفارش فعال داری؛ تا پایان آن سفارش جدید نمی‌گیری'
                : online
                  ? 'موقعیتت زنده ارسال می‌شود و سفارش‌ها به تو پیشنهاد می‌شوند'
                  : canGoOnline
                    ? 'برای دریافت سفارش آنلاین شو'
                    : 'بعد از تأیید احراز هویت فعال می‌شود'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={online}
            aria-label={online ? 'آفلاین شو' : 'آنلاین شو'}
            className={`bx-switch${online ? ' is-on' : ''}${busy ? ' is-busy' : ''}`}
            disabled={busy || (!online && !canGoOnline)}
            onClick={() => void setOnline(!online)}
          >
            <span className="bx-switch-thumb" />
          </button>
        </section>
        {message ? <div className="bx-inline-error">{message}</div> : null}

        {activeOrder ? (
          <Link href={`/courier/orders/${activeOrder.id}`} className="bx-active-trip">
            <span className="bx-active-trip-pulse" aria-hidden="true" />
            <div className="bx-active-trip-body">
              <div className="bx-active-trip-kicker">{courierStatusLabel(activeOrder.status)}</div>
              <div className="bx-active-trip-route">
                {activeOrder.originAddress} ← {activeOrder.destinationAddress}
              </div>
              <div className="bx-active-trip-sub">{formatOrderNumber(activeOrder.orderNumber)} · برای نقشه و مسیریابی بزن</div>
            </div>
            <span className="bx-active-trip-chev" aria-hidden="true">‹</span>
          </Link>
        ) : (
          <Link href="/courier/radar" className={`bx-radar-cta${online ? ' is-live' : ''}`}>
            <span className="bx-radar-cta-icon" aria-hidden="true">
              <RadarIcon size={28} />
            </span>
            <span className="bx-radar-cta-text">
              <strong>سفارش‌یاب</strong>
              <small>
                {online
                  ? nearbyCount > 0
                    ? `${nearbyCount.toLocaleString('fa-IR')} سفارش در محدوده‌ات`
                    : 'فعلاً سفارشی در محدوده نیست'
                  : 'نقشه سفارش‌ها، محدوده و مقصد دلخواه'}
              </small>
            </span>
            <span className="bx-radar-cta-chev" aria-hidden="true">‹</span>
          </Link>
        )}

        <div className="bx-section-title">خلاصه درآمد</div>
        <div className="bx-stat-grid">
          <div className="bx-stat">
            <div className="bx-stat-val accent">{stats ? formatToman(stats.todayEarnings ?? 0) : '—'}</div>
            <div className="bx-stat-label">امروز</div>
          </div>
          <div className="bx-stat">
            <div className="bx-stat-val">{stats ? formatToman(stats.weekEarnings ?? stats.totalEarnings ?? 0) : '—'}</div>
            <div className="bx-stat-label">هفته</div>
          </div>
          <div className="bx-stat">
            <div className="bx-stat-val">{stats?.completedTrips ?? '—'}</div>
            <div className="bx-stat-label">سفرها</div>
          </div>
        </div>

        <AdBanner slot="courier_home" />

        <div className="bx-section-title">
          <span>آخرین سفارش‌ها</span>
          {latest.length > 0 ? <Link href="/courier/history">همه</Link> : null}
        </div>
        {latest.length === 0 ? (
          <div className="bx-empty">
            هنوز سفارشی نگرفته‌ای.
            <div className="bx-empty-sub">از «سفارش‌یاب» اولین سفارش را پیدا کن.</div>
          </div>
        ) : (
          <div className="bx-list">
            {latest.map((o) => (
              <Link key={o.id} href={`/courier/orders/${o.id}`} className="bx-row bx-row-order">
                <span className="bx-row-tier" aria-hidden="true">
                  <TierIcon tier={o.tier as TierVisual} size={34} />
                </span>
                <div className="bx-row-body">
                  <div className="bx-row-title">{o.destinationAddress}</div>
                  <div className="bx-row-sub">
                    از {o.originAddress} · {relativeTimeFa(o.createdAt)}
                  </div>
                </div>
                <div className="bx-row-meta">
                  <div className="bx-price">{formatOrderFare(o)}</div>
                  <span className={`bx-badge bx-badge-${statusTone(o.status)}`}>{courierStatusLabel(o.status)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
