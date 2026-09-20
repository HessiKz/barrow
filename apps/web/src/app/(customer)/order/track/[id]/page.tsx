'use client';

import { use, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Map from '@/components/shared/MapView';
import { AppHeader } from '@/components/snapp/AppHeader';
import { OrderProgress } from '@/components/order/OrderProgress';
import { formatToman } from '@barrow/types';
import { courierPaymentLabel, needsOnlinePayAfterAccept } from '@/lib/payments/labels';

function statusBadgeText(s: string) {
  const map: Record<string, string> = {
    placed: 'در انتظار سفیر',
    matched: 'سفیر یافت شد',
    picked_up: 'دریافت بار',
    weight_dispute_pending: 'اختلاف وزن',
    in_transit: 'در مسیر',
    delivered: 'تحویل شد',
  };
  return map[s] || s;
}

function statusHint(s: string) {
  if (s === 'placed') return 'در حال پیدا کردن نزدیک‌ترین سفیر…';
  if (s === 'matched') return 'سفیر به سمت مبدأ حرکت می‌کند';
  if (s === 'picked_up' || s === 'weight_dispute_pending') return 'بار دریافت شد — آماده حرکت به مقصد';
  if (s === 'in_transit') return 'سفیر در مسیر مقصد است';
  if (s === 'delivered') return 'مرسوله تحویل داده شد';
  return 'وضعیت سفارش را لحظه‌ای دنبال کنید';
}

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [courierLocation, setCourierLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);

  const { data: order } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => (await fetch(`/api/orders/${id}`)).json(),
    refetchInterval: 12_000,
  });

  const { data: route } = useQuery({
    queryKey: ['route', id],
    enabled: !!order?.originLat,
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

  const markers = useMemo(() => {
    if (!order) return [];
    return [
      { lat: order.originLat, lng: order.originLng, label: 'مبدأ', icon: 'start' as const },
      { lat: order.destLat, lng: order.destLng, label: 'مقصد', icon: 'end' as const },
      ...(courierLocation
        ? [{ lat: courierLocation.lat, lng: courierLocation.lng, label: 'سفیر', icon: 'courier' as const }]
        : []),
    ];
  }, [
    order?.originLat,
    order?.originLng,
    order?.destLat,
    order?.destLng,
    courierLocation?.lat,
    courierLocation?.lng,
  ]);

  const polyline = useMemo((): [number, number][] => {
    const coords = route?.coords as [number, number][] | undefined;
    return coords && coords.length >= 2 ? coords : [];
  }, [route?.coords]);

  const mapCenter = useMemo((): [number, number] | undefined => {
    if (courierLocation) return [courierLocation.lat, courierLocation.lng];
    if (!order) return undefined;
    return [order.originLat, order.originLng];
  }, [courierLocation?.lat, courierLocation?.lng, order?.originLat, order?.originLng]);

  if (!order) {
    return <div className="bx-page" style={{ textAlign: 'center', color: 'var(--ink-500)' }}>در حال بارگذاری…</div>;
  }

  return (
    <div className="bx-track-shell">
      <div className="bx-track-map">
        <Map
          center={mapCenter}
          markers={markers}
          polyline={polyline}
          distanceMeters={route?.distanceMeters ?? order.walkingDistanceM}
          durationSec={route?.durationSec}
          fitPaddingBottom={360}
          followCourier={Boolean(courierLocation)}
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
          <div className="bx-row-sub" style={{ marginBottom: 16 }}>
            {statusHint(order.status)}
            {courierLocation ? ' · موقعیت سفیر روی نقشه زنده است' : ''}
          </div>

          <OrderProgress status={order.status} />

          <div className="bx-row-sub" style={{ marginTop: 12, fontWeight: 800, color: 'var(--accent-600)' }}>
            {courierPaymentLabel({
              paymentMethod: order.paymentMethod,
              paymentStatus: order.paymentStatus,
              paidBy: order.paidBy,
            })}
            {order.quotedPrice != null ? ` · ${formatToman(order.quotedPrice)}` : ''}
          </div>

          {needsOnlinePayAfterAccept(order) ? (
            <button
              type="button"
              className="bx-btn"
              style={{ width: '100%', marginTop: 14, minHeight: 48 }}
              disabled={paying}
              onClick={async () => {
                setPayError('');
                setPaying(true);
                try {
                  const r = await fetch('/api/payments/zarinpal/request', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orderId: order.id }),
                  });
                  const data = await r.json();
                  if (!r.ok || !data.paymentUrl) {
                    throw new Error(data.error ?? 'اتصال به درگاه ناموفق بود');
                  }
                  window.location.href = data.paymentUrl;
                } catch (err) {
                  setPayError(err instanceof Error ? err.message : 'پرداخت ناموفق بود');
                  setPaying(false);
                }
              }}
            >
              {paying ? 'در حال اتصال به درگاه…' : 'پرداخت آنلاین'}
            </button>
          ) : null}
          {payError ? <div className="bx-row-sub" style={{ color: 'var(--danger)', marginTop: 8 }}>{payError}</div> : null}

          {order.status !== 'placed' && order.status !== 'delivered' ? (
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button type="button" className="bx-btn" style={{ flex: 1, minHeight: 46, fontSize: '0.88rem' }}>
                تماس با سفیر
              </button>
              <button type="button" className="bx-btn bx-btn-ghost" style={{ flex: 1, minHeight: 46, fontSize: '0.88rem' }}>
                پیام
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
