'use client';

import { use, useMemo } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppHeader } from '@/components/snapp/AppHeader';
import Map from '@/components/shared/Map';
import { NavAppButtons } from '@/components/courier/NavAppButtons';
import { formatToman } from '@barrow/types';
import {
  courierNavTarget,
  courierStatusLabel,
  isCourierActiveStatus,
} from '@/lib/courier/active-order';

function tierLabel(t: string) {
  if (t === 'four_wheel') return 'گاری';
  if (t === 'hand_cart') return 'چرخ‌دستی';
  if (t === 'two_wheel') return 'گاری دوچرخ';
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
  const primaryLabel =
    navTarget === 'origin' ? 'مسیریابی به مبدأ' : 'مسیریابی به مقصد';
  const active = isCourierActiveStatus(order.status);

  return (
    <div className="bx-track-shell">
      <div className="bx-track-map" style={{ height: '42dvh', minHeight: 220 }}>
        <Map
          center={[
            (order.originLat + order.destLat) / 2,
            (order.originLng + order.destLng) / 2,
          ]}
          markers={markers}
          polyline={polyline}
          distanceMeters={order.walkingDistanceM}
          fitPaddingBottom={80}
          interactive={false}
          zoom={13}
        />
      </div>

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

      <div
        className="bx-page"
        style={{
          position: 'relative',
          zIndex: 20,
          marginTop: '-28px',
          borderRadius: '18px 18px 0 0',
          background: 'var(--cream-50)',
          boxShadow: '0 -8px 28px rgba(28,25,21,.08)',
          paddingBottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="bx-panel" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
            <span className="bx-badge">{tierLabel(order.tier)}</span>
            <span className="bx-price">{formatToman(order.quotedPrice)}</span>
          </div>
          <div className="bx-row-sub" style={{ marginBottom: 8 }}>
            {order.walkingDistanceM
              ? `${(order.walkingDistanceM / 1000).toFixed(1)} ک.م · `
              : ''}
            {order.declaredWeightKg} کیلو
            {order.parcelDescription ? ` · ${order.parcelDescription}` : ''}
          </div>
        </div>

        <div className="bx-section-title" style={{ marginTop: 0 }}>
          <span>آدرس‌ها</span>
        </div>

        <div className="bx-panel" style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>مبدأ</div>
          <div className="bx-row-sub" style={{ marginBottom: 10 }}>{order.originAddress}</div>
          <NavAppButtons lat={order.originLat} lng={order.originLng} tier={order.tier} label="مسیریابی به مبدأ" />
        </div>

        <div className="bx-panel" style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>مقصد</div>
          <div className="bx-row-sub" style={{ marginBottom: 10 }}>{order.destinationAddress}</div>
          <NavAppButtons lat={order.destLat} lng={order.destLng} tier={order.tier} label="مسیریابی به مقصد" />
        </div>

        {active ? (
          <div className="bx-panel" style={{ marginBottom: 14, borderColor: 'color-mix(in srgb, var(--accent-600) 35%, var(--cream-200))' }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>{primaryLabel}</div>
            <div className="bx-row-sub" style={{ marginBottom: 10 }}>
              {navTarget === 'origin'
                ? 'الان باید به مبدأ بروی و بار را بگیری.'
                : 'بار را گرفته‌ای — به مقصد برو و تحویل بده.'}
            </div>
            <NavAppButtons lat={primaryLat} lng={primaryLng} tier={order.tier} />
          </div>
        ) : null}

        {order.status === 'matched' ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <button
              type="button"
              className="bx-btn"
              disabled={advance.isPending}
              onClick={() => advance.mutate('picked_up')}
            >
              تأیید دریافت بار
            </button>
            <Link href={`/courier/orders/${id}/dispute`} className="bx-btn" style={{ textAlign: 'center', textDecoration: 'none', background: 'var(--cream-50)', color: 'var(--ink-900)', border: '1px solid var(--accent-600)' }}>
              اعلام اختلاف وزن
            </Link>
          </div>
        ) : null}

        {order.status === 'picked_up' || order.status === 'weight_dispute_pending' ? (
          <button
            type="button"
            className="bx-btn"
            disabled={advance.isPending}
            onClick={() => advance.mutate('in_transit')}
            style={{ width: '100%' }}
          >
            حرکت به مقصد
          </button>
        ) : null}

        {order.status === 'in_transit' ? (
          <Link href={`/courier/orders/${id}/deliver`} className="bx-btn" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>
            ثبت تحویل بار
          </Link>
        ) : null}
      </div>
    </div>
  );
}
