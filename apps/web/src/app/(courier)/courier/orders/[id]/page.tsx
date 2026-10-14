'use client';

import { use, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { AppHeader } from '@/components/snapp/AppHeader';
import Map from '@/components/shared/MapView';
import { LocationNavRow, NavAppButtons } from '@/components/courier/NavAppButtons';
import { HoldConfirmButton } from '@/components/courier/HoldConfirmButton';
import { formatOrderFare } from '@barrow/types';
import { OrderContactBar } from '@/components/order/OrderChat';
import { PackageCard, PartyCard } from '@/components/order/PartyCard';
import { formatOrderNumber } from '@/lib/orders/contact';
import { OrderCancelButton } from '@/components/order/OrderCancelButton';
import { useRouter } from '@/lib/motion/navigation';
import { courierPaymentLabel } from '@/lib/payments/labels';
import {
  canCourierReportWeight,
  courierNavTarget,
  courierStatusLabel,
  isCourierActiveStatus,
} from '@/lib/courier/active-order';

gsap.registerPlugin(useGSAP);

function tierLabel(t: string) {
  if (t === 'four_wheel') return 'گاری';
  if (t === 'hand_cart') return 'چرخ‌دستی';
  if (t === 'two_wheel') return 'دوچرخه';
  return 'پیاده';
}

export default function CourierOrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);

  const { data: order, isLoading, error } = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const r = await fetch(`/api/orders/${id}`);
      if (!r.ok) throw new Error('load failed');
      return r.json();
    },
    refetchInterval: 12_000,
  });

  const { data: route } = useQuery({
    queryKey: ['courier-route', id, order?.originLat, order?.destLat],
    enabled: Boolean(order?.originLat && order?.destLat),
    staleTime: 60_000,
    queryFn: async () => {
      const r = await fetch(
        `/api/maps/direction?originLat=${order.originLat}&originLng=${order.originLng}&destLat=${order.destLat}&destLng=${order.destLng}`,
      );
      if (!r.ok) throw new Error('route failed');
      return r.json();
    },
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
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
    },
  });

  const markers = useMemo(() => {
    if (!order) return [];
    return [
      { lat: order.originLat, lng: order.originLng, label: 'مبدأ', icon: 'start' as const },
      { lat: order.destLat, lng: order.destLng, label: 'مقصد', icon: 'end' as const },
    ];
  }, [order?.originLat, order?.originLng, order?.destLat, order?.destLng]);

  const mapCenter = useMemo((): [number, number] | undefined => {
    if (!order) return undefined;
    return [
      (order.originLat + order.destLat) / 2,
      (order.originLng + order.destLng) / 2,
    ];
  }, [order?.originLat, order?.originLng, order?.destLat, order?.destLng]);

  const polyline = useMemo((): [number, number][] => {
    const coords = route?.coords as [number, number][] | undefined;
    if (coords && coords.length >= 2) return coords;
    if (!order) return [];
    return [
      [order.originLat, order.originLng],
      [order.destLat, order.destLng],
    ];
  }, [order?.originLat, order?.originLng, order?.destLat, order?.destLng, route?.coords]);

  const distanceMeters = route?.distanceMeters ?? order?.walkingDistanceM ?? 0;

  useGSAP(
    () => {
      if (!order?.id) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
        // Never scale/transform the map shell — Leaflet tiles flicker under CSS transforms.
        tl.from('.bx-courier-order-sheet', { y: 28, opacity: 0, duration: 0.45 }, 0)
          .from('.bx-courier-order-meta, .bx-stop-card, .bx-courier-order-nav', {
            y: 12,
            opacity: 0,
            duration: 0.34,
            stagger: 0.05,
          }, 0.12);
      });
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [order?.id] },
  );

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
  const primaryHint =
    navTarget === 'origin'
      ? 'الان به مبدأ برو و بار را بگیر'
      : 'بار را گرفته‌ای — به مقصد برو';
  const active = isCourierActiveStatus(order.status);
  const km = distanceMeters ? (distanceMeters / 1000).toFixed(1) : null;
  const mins =
    typeof route?.durationSec === 'number' && Number.isFinite(route.durationSec)
      ? Math.max(1, Math.round(route.durationSec / 60))
      : null;

  return (
    <div ref={rootRef} className="bx-courier-order">
      <div className="bx-courier-order-map is-locked">
        <Map
          center={mapCenter}
          markers={markers}
          polyline={polyline}
          distanceMeters={distanceMeters || undefined}
          durationSec={route?.durationSec}
          fitPaddingBottom={64}
          interactive={false}
          fitTight
          orientRouteHorizontal
          maxFitZoom={17}
          showRouteChip={false}
          zoom={15}
        />
        <div className="bx-courier-order-map-veil" aria-hidden="true" />
        <div className="bx-courier-order-map-fade" aria-hidden="true" />
        <div className="bx-courier-order-header">
          <AppHeader
            title={formatOrderNumber(order.orderNumber) || 'سفارش'}
            brand={false}
            backHref="/courier"
            right={<span className="bx-badge bx-badge-live">{courierStatusLabel(order.status)}</span>}
          />
        </div>
      </div>

      <div className="bx-courier-order-sheet">
        <div className="order-sheet-handle" />

        <div className="bx-courier-order-meta">
          <div className="bx-courier-order-meta-top">
            <span className="bx-badge">{tierLabel(order.tier)}</span>
            <span className="bx-price">{formatOrderFare(order)}</span>
          </div>
          <div className="bx-courier-order-meta-sub">
            {km ? `${km} ک.م` : null}
            {mins ? ` · حدود ${mins} دقیقه` : null}
            {order.declaredWeightKg != null ? ` · ${order.declaredWeightKg} کیلو` : null}
          </div>
          <div className="bx-row-sub" style={{ marginTop: 8, fontWeight: 800, color: 'var(--accent-600)' }}>
            {courierPaymentLabel({
              paymentMethod: order.paymentMethod,
              paymentStatus: order.paymentStatus,
              paidBy: order.paidBy,
            })}
          </div>
        </div>

        <div className="bx-party-grid">
          <PackageCard description={order.parcelDescription} weightKg={order.declaredWeightKg} />
          <PartyCard title="فرستنده" party={order.sender} />
          <PartyCard title="گیرنده" party={order.recipient} />
        </div>

        {order.status !== 'cancelled' && order.status !== 'placed' ? (
          <OrderContactBar
            callLabel="تماس با فرستنده"
            chatLabel="گفتگو"
            chatTitle="گفتگو با فرستنده"
            chatPeer={order.sender?.name || 'فرستنده'}
            chatPhoto={order.sender?.photo}
            phone={order.sender?.phone}
            orderId={id}
          />
        ) : null}

        <div className="bx-courier-order-stops">
          <div className="bx-courier-order-rail" aria-hidden="true" />
          <LocationNavRow
            title="مبدأ"
            address={order.originAddress}
            lat={order.originLat}
            lng={order.originLng}
            tier={order.tier}
            emphasized={active && navTarget === 'origin'}
            index={0}
          />
          <LocationNavRow
            title="مقصد"
            address={order.destinationAddress}
            lat={order.destLat}
            lng={order.destLng}
            tier={order.tier}
            emphasized={active && navTarget === 'destination'}
            index={1}
          />
        </div>

        {active ? (
          <div className="bx-courier-order-nav">
            <div className="bx-courier-order-nav-copy">
              <div className="bx-courier-order-nav-title">{primaryLabel}</div>
              <div className="bx-courier-order-nav-hint">{primaryHint}</div>
            </div>
            <NavAppButtons lat={primaryLat} lng={primaryLng} tier={order.tier} compact />
          </div>
        ) : null}
      </div>

      <div className="bx-courier-order-footer">
        {order.status === 'matched' ? (
          <HoldConfirmButton
            label="بسته را تحویل گرفتم — ۲ ثانیه نگه دار"
            holdingLabel="همان‌طور نگه دار…"
            doneLabel="ثبت شد"
            holdMs={2000}
            disabled={advance.isPending}
            onConfirm={() => advance.mutate('picked_up')}
          />
        ) : null}

        {canCourierReportWeight(order.status) ? (
          <Link
            href={`/courier/orders/${id}/dispute`}
            className="bx-btn bx-btn-ghost"
            style={{ textAlign: 'center', textDecoration: 'none' }}
          >
            اعلام اختلاف وزن
          </Link>
        ) : null}

        {order.status === 'weight_dispute_pending' ? (
          <div className="bx-panel" style={{ marginBottom: 10 }}>
            <strong>در انتظار تأیید فرستنده</strong>
            <p className="bx-row-sub" style={{ marginTop: 6 }}>
              اختلاف وزن ثبت شد. تا تأیید یا رد قیمت جدید نمی‌توانی حرکت به مقصد را بزنی.
            </p>
          </div>
        ) : null}

        {order.status === 'picked_up' ? (
          <HoldConfirmButton
            label="حرکت به مقصد — ۲ ثانیه نگه دار"
            holdingLabel="همان‌طور نگه دار…"
            doneLabel="ثبت شد"
            holdMs={2000}
            disabled={advance.isPending}
            onConfirm={() => advance.mutate('in_transit')}
          />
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

        <OrderCancelButton
          orderId={id}
          status={order.status}
          hint="این سفارش را لغو می‌کنی؟ دیگر به تو اختصاص ندارد و فرستنده باید سفیر دیگری پیدا کند."
          onCancelled={() => router.replace('/courier')}
        />
      </div>
    </div>
  );
}
