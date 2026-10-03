'use client';

import { use, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Map from '@/components/shared/MapView';
import { AppHeader } from '@/components/snapp/AppHeader';
import { OrderProgress } from '@/components/order/OrderProgress';
import { SenderPayment } from '@/components/order/SenderPayment';
import { OrderContactBar } from '@/components/order/OrderChat';
import { PackageCard, PartyCard } from '@/components/order/PartyCard';
import { formatOrderNumber } from '@/lib/orders/contact';
import { OrderCancelButton } from '@/components/order/OrderCancelButton';
import { useRouter } from '@/lib/motion/navigation';
import Link from 'next/link';

function statusBadgeText(s: string) {
  const map: Record<string, string> = {
    placed: 'در انتظار سفیر',
    matched: 'سفیر یافت شد',
    picked_up: 'دریافت بار',
    weight_dispute_pending: 'اختلاف وزن',
    in_transit: 'در مسیر',
    delivered: 'تحویل شد',
    cancelled: 'لغو شد',
  };
  return map[s] || s;
}

function statusHint(s: string) {
  if (s === 'placed') return 'در حال پیدا کردن نزدیک‌ترین سفیر…';
  if (s === 'matched') return 'سفیر به سمت مبدأ حرکت می‌کند';
  if (s === 'picked_up' || s === 'weight_dispute_pending') return 'بار دریافت شد — آماده حرکت به مقصد';
  if (s === 'in_transit') return 'سفیر در مسیر مقصد است';
  if (s === 'delivered') return 'مرسوله تحویل داده شد';
  if (s === 'cancelled') return 'این سفارش لغو شده است';
  return 'وضعیت سفارش را لحظه‌ای دنبال کنید';
}

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [courierLocation, setCourierLocation] = useState<{ lat: number; lng: number } | null>(null);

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
          title={formatOrderNumber(order.orderNumber)}
          onBack={() => window.history.back()}
          brand={false}
          right={
            <span className={`bx-badge${order.status === 'cancelled' ? ' bx-badge-bad' : order.status === 'delivered' ? ' bx-badge-ok' : ' bx-badge-live'}`}>
              {statusBadgeText(order.status)}
            </span>
          }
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

          <SenderPayment order={order} />

          {order.status === 'weight_dispute_pending' ? (
            <Link href={`/order/dispute/${id}`} className="bx-btn" style={{ display: 'block', textAlign: 'center', marginBottom: 12 }}>
              بررسی اختلاف وزن
            </Link>
          ) : null}

          {order.status !== 'placed' ? (
            <div className="bx-party-grid">
              {order.courier ? <PartyCard title="سفیر" party={order.courier} /> : null}
              <PackageCard description={order.parcelDescription} weightKg={order.declaredWeightKg} />
              {order.recipient ? <PartyCard title="گیرنده" party={order.recipient} /> : null}
            </div>
          ) : (
            <div className="bx-party-grid">
              <PackageCard description={order.parcelDescription} weightKg={order.declaredWeightKg} />
              {order.recipient ? <PartyCard title="گیرنده" party={order.recipient} /> : null}
            </div>
          )}

          {order.courier && order.status !== 'cancelled' ? (
            <OrderContactBar
              callLabel="تماس با سفیر"
              chatLabel="گفتگو"
              chatTitle="گفتگو با سفیر"
              chatPeer={order.courier.name || 'سفیر'}
              chatPhoto={order.courier.photo}
              phone={order.courier?.phone}
              orderId={id}
            />
          ) : null}

          <OrderCancelButton
            orderId={id}
            status={order.status}
            hint={
              order.status === 'placed'
                ? 'سفارش لغو شود؟ دیگر سفیری برای آن پیدا نمی‌شود.'
                : 'سفارش لغو شود؟ سفیر از این سفر خارج می‌شود.'
            }
            onCancelled={() => router.replace('/dashboard')}
          />
        </div>
      </div>
    </div>
  );
}
