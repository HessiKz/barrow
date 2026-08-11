'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQuery } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import { AdBanner } from '@/components/ads/AdBanner';
import { formatToman } from '@barrow/types';
import { courierPostLoginPath } from '@/lib/courier/kyc-draft';

export default function CourierDashboard() {
  const router = useRouter();
  const [online, setOnline] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const { data: profile, isLoading } = useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => (await fetch('/api/auth/me')).json(),
  });
  const { data: stats } = useQuery({
    queryKey: ['courier-stats'],
    queryFn: async () => (await fetch('/api/courier/stats')).json(),
    enabled: Boolean(profile) && profile?.courier?.kycStatus !== 'rejected',
  });
  const { data: available } = useQuery({
    queryKey: ['orders-available'],
    queryFn: async () => (await fetch('/api/orders/available')).json(),
    enabled: online && Boolean(profile) && profile?.courier?.kycStatus !== 'rejected',
  });
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    enabled: online && Boolean(profile) && profile?.courier?.kycStatus !== 'rejected',
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (isLoading || !profile) return;
    // Only gate when the API returns courier KYC metadata.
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

  const activeOrder = Array.isArray(courierOrders)
    ? courierOrders.find((order: any) => ['matched', 'picked_up', 'in_transit'].includes(order.status))
    : null;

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
    const response = await fetch('/api/courier/availability', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ online: nextOnline }),
    });
    if (response.ok) {
      setOnline(nextOnline);
      setLocationStatus(nextOnline ? 'برای ارسال موقعیت، اجازهٔ GPS را تأیید کنید' : '');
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
              {online ? 'آنلاین · آماده دریافت سفارش' : 'آفلاین'}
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
          <Link href="/courier/orders">همه</Link>
        </div>

        {!online ? (
          <div className="bx-empty">برای دیدن سفارش‌ها، وضعیت را آنلاین کنید</div>
        ) : list.length === 0 ? (
          <div className="bx-empty">سفارشی نزدیک شما نیست</div>
        ) : (
          <div className="bx-list">
            {list.map((o: any) => (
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

        <Link href="/courier/orders" className="bx-btn" style={{ marginTop: 16 }}>
          مشاهده سفارش‌های در دسترس
        </Link>
      </div>
    </>
  );
}
