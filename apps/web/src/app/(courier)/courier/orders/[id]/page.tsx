'use client';

import { use, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import Map from '@/components/shared/Map';
import { LocationNavRow, NavAppButtons } from '@/components/courier/NavAppButtons';
import { formatToman } from '@barrow/types';
import {
  courierNavTarget,
  courierStatusLabel,
  isCourierActiveStatus,
} from '@/lib/courier/active-order';

function tierLabel(t: string) {
  if (t === 'four_wheel') return 'گاری';
  if (t === 'hand_cart') return 'چرخ‌دستی';
  if (t === 'two_wheel') return 'دوچرخه';
  return 'پیاده';
}

export default function CourierOrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();

  const { data: order, isLoading, error } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const r = await fetch(`/api/orders/${id}`);
      if (!r.ok) throw new Error('load failed');
      return r.json();
    },
    refetchInterval: 12_000,
  });

  const advance = useMutation({
    mutationFn: async (status: string) => {
      const r = await fetch(`/api/orders/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!r.ok) throw new Error('status failed');
      return r.json();
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['order', id] });
      void qc.invalidateQueries({ queryKey: ['courier-orders'] });
    },
  });

  const markers = useMemo(() => {
    if (!order) return [];
    return [
      { lat: order.originLat, lng: order.originLng, label: 'مبدأ', icon: 'start' as const },
      { lat: order.destLat, lng: order.destLng, label: 'مقصد', icon: 'end' as const },
    ];
  }, [order]);

  // Keep publishing GPS while the courier stays on the active order screen.
  useEffect(() => {
    if (!order?.id || !isCourierActiveStatus(order.status) || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        void fetch('/api/courier/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.id,
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            heading: typeof position.coords.heading === 'number' ? position.coords.heading : null,
            speed: typeof position.coords.speed === 'number' ? position.coords.speed : null,
            accuracy: position.coords.accuracy,
          }),
        });
      },
      () => {
        /* permission denied / unavailable — tracking page simply won't show a live pin */
      },
      { enableHighAccuracy: true, maximumAge: 8_000, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [order?.id, order?.status]);

  const polyline = useMemo((): [number, number][] => {
    if (!order) return [];
    return [
      [order.originLat, order.originLng],
      [order.destLat, order.destLng],
    ];
  }, [order]);

  if (isLoading) {
    return (
      <div className="bx-page" style={{ textAlign: 'center', color: 'var(--ink-500)', paddingTop: 48 }}>
        در حال بارگذاری سفارش…
      </div>
    );
  }

  if (error || !order?.id) {
    return (
      <>
        <AppHeader title="سفارش" brand={false} backHref="/courier" />
        <div className="bx-page">
          <div className="bx-empty">سفارش پیدا نشد</div>
        </div>
      </>
    );
  }

  const navTarget = courierNavTarget(order.status);
  const primaryLat = navTarget === 'origin' ? order.originLat : order.destLat;
  const primaryLng = navTarget === 'origin' ? order.originLng : order.destLng;
  const primaryLabel = navTarget === 'origin' ? 'مسیریابی به مبدأ' : 'مسیریابی به مقصد';
  const active = isCourierActiveStatus(order.status);

  return (
    <div className="bx-courier-order">
      <div className="bx-courier-order-map">
        <Map
          center={[
            (order.originLat + order.destLat) / 2,
            (order.originLng + order.destLng) / 2,
          ]}
          markers={markers}
          polyline={polyline}
          distanceMeters={order.walkingDistanceM}
          fitPaddingBottom={48}
          interactive={false}
          zoom={13}
        />
        <div style={{ position: 'absolute', top: 0, insetInline: 0, zIndex: 25 }}>
          <AppHeader
            title={order.orderNumber || 'سفارش'}
            brand={false}
            backHref="/courier"
            right={
              <span className="bx-badge bx-badge-live">{courierStatusLabel(order.status)}</span>
            }
          />
        </div>
      </div>

      <div className="bx-courier-order-sheet">
        <div className="bx-courier-order-meta">
          <span className="bx-badge">{tierLabel(order.tier)}</span>
          <span className="bx-price" style={{ fontSize: '0.95rem' }}>
            {formatToman(order.quotedPrice)}
          </span>
          <span className="bx-courier-order-meta-sub">
            {order.walkingDistanceM ? `${(order.walkingDistanceM / 1000).toFixed(1)} ک.م · ` : ''}
            {order.declaredWeightKg} کیلو
          </span>
        </div>

        <div className="bx-courier-order-stops">
          <LocationNavRow
            title="مبدأ"
            address={order.originAddress}
            lat={order.originLat}
            lng={order.originLng}
            tier={order.tier}
            emphasized={active && navTarget === 'origin'}
          />
          <LocationNavRow
            title="مقصد"
            address={order.destinationAddress}
            lat={order.destLat}
            lng={order.destLng}
            tier={order.tier}
            emphasized={active && navTarget === 'destination'}
          />
        </div>

        {active ? (
          <div className="bx-courier-order-nav">
            <div className="bx-courier-order-nav-title">{primaryLabel}</div>
            <NavAppButtons lat={primaryLat} lng={primaryLng} tier={order.tier} compact />
          </div>
        ) : null}

        <div className="bx-courier-order-actions">
          {order.status === 'matched' ? (
            <>
              <button
                type="button"
                className="bx-btn"
                disabled={advance.isPending}
                onClick={() => advance.mutate('picked_up')}
              >
                تأیید دریافت بار
              </button>
              <Link
                href={`/courier/orders/${id}/dispute`}
                className="bx-btn bx-btn-ghost"
                style={{ textAlign: 'center', textDecoration: 'none' }}
              >
                اعلام اختلاف وزن
              </Link>
            </>
          ) : null}

          {order.status === 'picked_up' || order.status === 'weight_dispute_pending' ? (
            <button
              type="button"
              className="bx-btn"
              disabled={advance.isPending}
              onClick={() => advance.mutate('in_transit')}
            >
              حرکت به مقصد
            </button>
          ) : null}

          {order.status === 'in_transit' ? (
            <Link
              href={`/courier/orders/${id}/deliver`}
              className="bx-btn"
              style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}
            >
              ثبت تحویل بار
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
