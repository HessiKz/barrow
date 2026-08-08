'use client';

import { use, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Map from '@/components/shared/Map';
import { AppHeader } from '@/components/snapp/AppHeader';

const STEPS = ['ثبت', 'تخصیص', 'دریافت', 'مسیر', 'تحویل'];

function statusBadgeText(s: string) {
  const map: Record<string, string> = {
    placed: 'در انتظار سفیر',
    matched: 'سفیر یافت شد',
    picked_up: 'دریافت بار',
    in_transit: 'در مسیر',
    delivered: 'تحویل شد',
  };
  return map[s] || s;
}

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [courierLocation, setCourierLocation] = useState<{ lat: number; lng: number } | null>(null);
  const { data: order } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => (await fetch(`/api/orders/${id}`)).json(),
  });
  const { data: route } = useQuery({
    queryKey: ['route', id],
    enabled: !!order,
    queryFn: async () =>
      (
        await fetch(
          `/api/maps/direction?originLat=${order.originLat}&originLng=${order.originLng}&destLat=${order.destLat}&destLng=${order.destLng}`,
        )
      ).json(),
  });

  useEffect(() => {
    const stream = new EventSource(`/api/sse/orders/${id}/location`);
    stream.onmessage = (event) => {
      try {
        const location = JSON.parse(event.data);
        if (typeof location.lat === 'number' && typeof location.lng === 'number') {
          setCourierLocation({ lat: location.lat, lng: location.lng });
        }
      } catch {
        /* Ignore the initial connection event and malformed messages. */
      }
    };
    return () => stream.close();
  }, [id]);

  if (!order) {
    return <div className="bx-page" style={{ textAlign: 'center', color: 'var(--ink-500)' }}>در حال بارگذاری…</div>;
  }

  const stepIdx = ['placed', 'matched', 'picked_up', 'in_transit', 'delivered'].indexOf(order.status);
  const polyline: [number, number][] = route?.coords ?? [];

  return (
    <div className="bx-track-shell">
      <div className="bx-track-map">
        <Map
          center={[order.originLat, order.originLng]}
          markers={[
            { lat: order.originLat, lng: order.originLng, icon: 'start' },
            { lat: order.destLat, lng: order.destLng, icon: 'end' },
            ...(courierLocation ? [{ lat: courierLocation.lat, lng: courierLocation.lng, icon: 'courier' as const }] : []),
          ]}
          polyline={polyline}
          distanceMeters={order.walkingDistanceM}
          fitPaddingBottom={360}
        />
      </div>

      <div style={{ position: 'absolute', top: 0, insetInline: 0, zIndex: 25 }}>
        <AppHeader
          title={order.orderNumber}
          onBack={() => window.history.back()}
          brand={false}
          right={<span className="bx-badge bx-badge-live">{statusBadgeText(order.status)}</span>}
        />
      </div>

      <div className="bx-track-sheet">
        <div className="order-sheet-handle" />
        <div style={{ padding: '4px 16px 16px', overflow: 'auto' }}>
          <div className="bx-row-title" style={{ marginBottom: 4 }}>
            {order.originAddress} → {order.destinationAddress}
          </div>
          <div className="bx-row-sub" style={{ marginBottom: 14 }}>
            {order.status === 'placed' ? 'در حال پیدا کردن نزدیک‌ترین سفیر…' : 'وضعیت سفارش را لحظه‌ای دنبال کنید'}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 16 }}>
            {STEPS.map((label, i) => {
              const done = stepIdx >= i;
              const current = stepIdx === i;
              return (
                <div key={label} style={{ flex: 1, textAlign: 'center' }}>
                  <div
                    style={{
                      width: 18,
                      height: 18,
                      margin: '0 auto 6px',
                      borderRadius: 6,
                      background: done || current ? 'var(--accent-600)' : 'var(--cream-200)',
                      color: 'var(--cream-50)',
                      fontSize: '0.6rem',
                      fontWeight: 800,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    {done ? '✓' : ''}
                  </div>
                  <div style={{ fontSize: '0.62rem', fontWeight: current ? 800 : 600, color: current ? 'var(--accent-600)' : 'var(--ink-500)' }}>
                    {label}
                  </div>
                </div>
              );
            })}
          </div>

          {order.status !== 'placed' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bx-btn" style={{ flex: 1 }}>تماس با سفیر</button>
              <button type="button" className="bx-btn bx-btn-ghost" style={{ flex: 1 }}>پیام</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
