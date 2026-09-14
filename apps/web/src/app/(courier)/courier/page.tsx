'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { formatToman } from '@barrow/types';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';
import {
  courierStatusLabel,
  findCourierActiveOrder,
} from '@/lib/courier/active-order';
import { useLocation } from '@/components/geo/LocationProvider';

export default function CourierDashboard() {
  const router = useRouter();
  const qc = useQueryClient();
  const { request: requestLocation } = useLocation();
  const [online, setOnline] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const hadActiveOrder = useRef(false);
  const { data: profile, isLoading } = useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });
  const { data: stats } = useQuery({
    queryKey: ['courier-stats'],
    queryFn: async () => (await fetch('/api/courier/stats')).json(),
    enabled: Boolean(profile) && profile?.courier?.kycStatus !== 'rejected',
  });
  const kycOk = Boolean(profile) && profile?.courier?.kycStatus !== 'rejected';
  const { data: available } = useQuery({
    queryKey: ['orders-available'],
    queryFn: async () => (await fetch('/api/orders/available')).json(),
    enabled: online && kycOk,
    // Keep pool fresh while online so orders placed during a trip appear after free.
    staleTime: 0,
    refetchInterval: online && kycOk ? 10_000 : false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    enabled: kycOk,
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (isLoading || !profile) return;
    if (profile.courier === undefined) return;
    const dest = courierPostLoginPath(profile.courier);
    if (dest !== '/courier') {
      router.replace(dest);
    }
  }, [profile, isLoading, router]);

  useEffect(() => {
    if (profile?.courier?.isOnline !== undefined) {
      setOnline(Boolean(profile.courier.isOnline));
    }
  }, [profile?.courier?.isOnline]);

  const activeOrder = findCourierActiveOrder(courierOrders);

  // When a trip ends, immediately reload the open `placed` pool (not after 30s cache).
  useEffect(() => {
    if (activeOrder) {
      hadActiveOrder.current = true;
      return;
    }
    if (hadActiveOrder.current && online && kycOk) {
      hadActiveOrder.current = false;
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
    }
  }, [activeOrder, online, kycOk, qc]);

  useEffect(() => {
    if (!online || !activeOrder || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        void fetch('/api/courier/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: activeOrder.id,
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            heading: typeof position.coords.heading === 'number' ? position.coords.heading : null,
            speed: typeof position.coords.speed === 'number' ? position.coords.speed : null,
            accuracy: position.coords.accuracy,
          }),
        })
          .then((response) => {
            setLocationStatus(response.ok ? 'موقعیت زنده فعال است' : 'ارسال موقعیت ناموفق بود');
          })
          .catch(() => setLocationStatus('ارسال موقعیت ناموفق بود'));
      },
      () => setLocationStatus('اجازهٔ موقعیت مکانی داده نشده است'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [online, activeOrder?.id]);

  const toggleOnline = async () => {
    const nextOnline = !online;
    if (nextOnline) {
      const coords = await requestLocation();
      if (!coords) {
        setLocationStatus('برای آنلاین شدن باید موقعیت مکانی فعال باشد');
        return;
      }
    }
    const response = await fetch('/api/courier/availability', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ online: nextOnline }),
    });
    if (response.ok) {
      setOnline(nextOnline);
      setLocationStatus(nextOnline ? 'موقعیت زنده فعال است' : '');
      if (nextOnline) {
        void qc.invalidateQueries({ queryKey: ['orders-available'] });
      }
    } else {
      setLocationStatus('تغییر وضعیت ناموفق بود');
    }
  };

  const name = profile?.fullName || 'سفیر';
  const list = Array.isArray(available) ? available.slice(0, 3) : [];
  const kycReady = profile?.courier === undefined || profile?.courier?.kycStatus !== 'rejected';

  if (isLoading || !kycReady) {
    return (
      <div className="bx-page" style={{ paddingTop: 48, textAlign: 'center', color: 'var(--ink-500)' }}>
        در حال بررسی وضعیت سفیر…
      </div>
    );
  }

  return (
    <>
      <AppHeader title={`سفیر · ${name}`} brand />
      <div className="bx-page">
        <div className="bx-panel" style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div className="bx-row-icon" style={{ borderRadius: '50%' }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: online ? 'var(--success)' : 'var(--cream-300)' }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800 }}>وضعیت فعالیت</div>
            <div style={{ fontSize: '0.74rem', color: 'var(--ink-500)', marginTop: 2 }}>
              {activeOrder
                ? 'سفارش فعال داری — تا پایان، سفارش جدید نمی‌گیری'
                : online
                  ? 'آنلاین · آماده دریافت سفارش'
                  : 'آفلاین'}
            </div>
          </div>
          <button
            type="button"
            aria-label="تغییر وضعیت"
            onClick={() => void toggleOnline()}
            style={{
              width: 48,
              height: 28,
              borderRadius: 999,
              border: 'none',
              background: online ? 'var(--accent-600)' : 'var(--cream-300)',
              position: 'relative',
              cursor: 'pointer',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: 3,
                left: online ? 3 : undefined,
                right: online ? undefined : 3,
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: 'var(--cream-50)',
                transition: 'inset 0.15s ease',
              }}
            />
          </button>
        </div>
        {locationStatus ? <div className="bx-row-sub" style={{ margin: '-8px 0 14px', color: locationStatus.includes('موفق') || locationStatus.includes('فعال') ? 'var(--success)' : 'var(--danger)' }}>{locationStatus}</div> : null}

        {activeOrder ? (
          <>
            <div className="bx-section-title" style={{ marginTop: 0 }}>
              <span>سفارش فعال داری</span>
              <Link href={`/courier/orders/${activeOrder.id}`}>جزئیات</Link>
            </div>
            <Link
              href={`/courier/orders/${activeOrder.id}`}
              className="bx-row"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent-600) 30%, var(--cream-200))',
                marginBottom: 14,
              }}
            >
              <div
                className="bx-row-icon"
                style={{
                  background: 'color-mix(in srgb, var(--accent-600) 12%, var(--cream-100))',
                  color: 'var(--accent-600)',
                  fontWeight: 900,
                }}
              >
                !
              </div>
              <div className="bx-row-body">
                <div className="bx-row-title">
                  {activeOrder.originAddress} → {activeOrder.destinationAddress}
                </div>
                <div className="bx-row-sub">
                  {activeOrder.orderNumber} · برای نقشه و نشان/بلد بزن
                </div>
              </div>
              <div className="bx-row-meta">
                <span className="bx-badge bx-badge-live">{courierStatusLabel(activeOrder.status)}</span>
              </div>
            </Link>
          </>
        ) : null}

        <AdBanner slot="courier_home" />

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

        <div className="bx-section-title">
          <span>سفارش‌های نزدیک</span>
          {!activeOrder ? <Link href="/courier/orders">همه</Link> : null}
        </div>

        {activeOrder ? (
          <div className="bx-empty">
            تا وقتی سفارش فعال تمام نشده، نمی‌توانی سفارش جدید بگیری.
            <div style={{ marginTop: 12 }}>
              <Link href={`/courier/orders/${activeOrder.id}`} className="bx-btn" style={{ display: 'inline-block', textDecoration: 'none' }}>
                مشاهده سفارش فعال
              </Link>
            </div>
          </div>
        ) : !online ? (
          <div className="bx-empty">برای دیدن سفارش‌ها، وضعیت را آنلاین کنید</div>
        ) : list.length === 0 ? (
          <div className="bx-empty">سفارشی نزدیک شما نیست</div>
        ) : (
          <div className="bx-list">
            {list.map((o: { id: string; originAddress: string; destinationAddress: string; walkingDistanceM?: number; declaredWeightKg: number; quotedPrice?: number }) => (
              <Link key={o.id} href="/courier/orders" className="bx-row">
                <div className="bx-row-body">
                  <div className="bx-row-title">
                    {o.originAddress} → {o.destinationAddress}
                  </div>
                  <div className="bx-row-sub">
                    {o.walkingDistanceM ? `${Math.round(o.walkingDistanceM / 100) / 10} ک.م · ` : ''}
                    {o.declaredWeightKg} کیلو
                  </div>
                </div>
                <div className="bx-price">{o.quotedPrice ? formatToman(o.quotedPrice) : '—'}</div>
              </Link>
            ))}
          </div>
        )}

        {!activeOrder ? (
          <Link href="/courier/orders" className="bx-btn" style={{ marginTop: 16 }}>
            مشاهده سفارش‌های در دسترس
          </Link>
        ) : null}
      </div>
    </>
  );
}
