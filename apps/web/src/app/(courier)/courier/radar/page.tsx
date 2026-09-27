'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import Map from '@/components/shared/MapView';
import { Sheet } from '@/components/shared/Sheet';
import { PlaceSearchOverlay } from '@/components/shared/AddressSearch';
import { TierIcon, type TierVisual } from '@/components/icons/TierIcon';
import { useOptionalLocation } from '@/components/geo/LocationProvider';
import { formatToman } from '@barrow/types';
import { courierPaymentLabel } from '@/lib/payments/labels';
import { findCourierActiveOrder, courierStatusLabel } from '@/lib/courier/active-order';
import { acceptOrder, asOrderList, formatKm, relativeTimeFa, type CourierOrder } from '@/lib/courier/orders';
import { useCourierPresence } from '@/lib/courier/presence';
import { tierLabel } from '@/lib/courier/vehicles';
import {
  DEST_MATCH_M,
  MAX_RADIUS_M,
  MIN_RADIUS_M,
  RADIUS_PRESETS_M,
  fetchPreferences,
  radiusLabel,
  savePreferences,
  type CourierPreferences,
  type RadarPlace,
} from '@/lib/courier/radar';

const TEHRAN: [number, number] = [35.6892, 51.389];

export default function CourierRadar() {
  const router = useRouter();
  const qc = useQueryClient();
  const myCoords = useOptionalLocation()?.coords ?? null;
  const { online, canGoOnline, busy, message, setOnline } = useCourierPresence();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const touchX = useRef<number | null>(null);

  const { data: prefs } = useQuery({ queryKey: ['courier-preferences'], queryFn: fetchPreferences });
  const { data: courierOrders } = useQuery({
    queryKey: ['courier-orders'],
    queryFn: async () => (await fetch('/api/courier/orders')).json(),
    refetchInterval: 15_000,
  });
  const activeOrder = findCourierActiveOrder(courierOrders);

  const coordKey = myCoords ? `${myCoords.lat.toFixed(3)},${myCoords.lng.toFixed(3)}` : 'none';
  const { data: available, isFetching } = useQuery({
    queryKey: ['orders-available', 'radar', coordKey, prefs?.radiusM, prefs?.prefOrigin?.lat, prefs?.prefDest?.lat],
    enabled: online && !activeOrder && Boolean(prefs),
    refetchInterval: 12_000,
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (myCoords) {
        qs.set('lat', myCoords.lat.toFixed(6));
        qs.set('lng', myCoords.lng.toFixed(6));
      }
      const res = await fetch(`/api/orders/available?${qs.toString()}`);
      return asOrderList(await res.json());
    },
  });
  const orders = useMemo(() => available ?? [], [available]);
  const current: CourierOrder | undefined = orders[Math.min(index, Math.max(0, orders.length - 1))];

  useEffect(() => {
    if (index > 0 && index >= orders.length) setIndex(Math.max(0, orders.length - 1));
  }, [orders.length, index]);

  const accept = useMutation({
    mutationFn: (id: string) => acceptOrder(id),
    onSuccess: ({ id }) => {
      void qc.invalidateQueries({ queryKey: ['orders-available'] });
      void qc.invalidateQueries({ queryKey: ['courier-orders'] });
      router.push(`/courier/orders/${id}`);
    },
    onError: () => void qc.invalidateQueries({ queryKey: ['orders-available'] }),
  });

  const go = (delta: 1 | -1) => {
    if (orders.length < 2) return;
    accept.reset();
    setDir(delta);
    setIndex((i) => (i + delta + orders.length) % orders.length);
  };

  const center: RadarPlace | null = prefs?.prefOrigin
    ? prefs.prefOrigin
    : myCoords
      ? { label: 'موقعیت من', lat: myCoords.lat, lng: myCoords.lng }
      : null;

  const markers = useMemo(() => {
    const list: Array<{ lat: number; lng: number; label?: string; icon: 'start' | 'end' | 'courier' }> = [];
    if (myCoords) list.push({ lat: myCoords.lat, lng: myCoords.lng, label: 'شما', icon: 'courier' });
    if (current) {
      list.push({ lat: current.originLat, lng: current.originLng, label: 'مبدأ', icon: 'start' });
      list.push({ lat: current.destLat, lng: current.destLng, label: 'مقصد', icon: 'end' });
    }
    return list;
  }, [myCoords, current]);

  const fitPoints = useMemo<[number, number][]>(() => {
    if (current) {
      const pts: [number, number][] = [
        [current.originLat, current.originLng],
        [current.destLat, current.destLng],
      ];
      if (myCoords && (current.pickupDistanceM ?? 0) < 4000) pts.push([myCoords.lat, myCoords.lng]);
      return pts;
    }
    return center ? [[center.lat, center.lng]] : [];
  }, [current, center, myCoords]);

  const circle = center && prefs ? { lat: center.lat, lng: center.lng, radiusM: prefs.radiusM } : null;
  const destMatch = current?.destMatchM !== null && current?.destMatchM !== undefined && current.destMatchM <= DEST_MATCH_M;

  return (
    <div className="bx-radar">
      <div className="bx-radar-map">
        <Map
          center={center ? [center.lat, center.lng] : TEHRAN}
          zoom={13}
          markers={markers}
          circle={circle}
          fitPoints={fitPoints}
          fitPaddingBottom={320}
          maxFitZoom={16}
          showLocate
        />
      </div>

      <header className="bx-radar-top">
        <Link href="/courier" className="bx-radar-btn" aria-label="بازگشت">
          ›
        </Link>
        <button
          type="button"
          className={`bx-radar-status${online ? ' is-online' : ''}`}
          onClick={() => void setOnline(!online)}
          disabled={busy || (!online && !canGoOnline)}
          aria-pressed={online}
        >
          <span className="bx-radar-status-dot" aria-hidden="true" />
          {busy ? 'لطفاً صبر کن…' : online ? 'آنلاین' : 'آفلاین'}
        </button>
        <button type="button" className="bx-radar-btn" onClick={() => setSettingsOpen(true)} aria-label="تنظیمات سفارش‌یاب">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="10" cy="17" r="2" />
          </svg>
        </button>
      </header>

      <div className="bx-radar-chips">
        <button type="button" className="bx-radar-chip" onClick={() => setSettingsOpen(true)}>
          شعاع {radiusLabel(prefs?.radiusM ?? 3000)}
        </button>
        {prefs?.prefOrigin ? (
          <button type="button" className="bx-radar-chip is-origin" onClick={() => setSettingsOpen(true)}>
            از: {prefs.prefOrigin.label}
          </button>
        ) : null}
        {prefs?.prefDest ? (
          <button type="button" className="bx-radar-chip is-dest" onClick={() => setSettingsOpen(true)}>
            به: {prefs.prefDest.label}
          </button>
        ) : null}
      </div>

      <section className="bx-radar-deck" aria-live="polite">
        {message ? <div className="bx-radar-msg">{message}</div> : null}

        {activeOrder ? (
          <Link href={`/courier/orders/${activeOrder.id}`} className="bx-radar-card is-state">
            <div className="bx-radar-state-title">سفارش فعال داری</div>
            <div className="bx-radar-state-sub">
              {courierStatusLabel(activeOrder.status)} · {activeOrder.originAddress} ← {activeOrder.destinationAddress}
            </div>
            <span className="bx-btn">ادامهٔ سفارش فعال</span>
          </Link>
        ) : !online ? (
          <div className="bx-radar-card is-state">
            <div className="bx-radar-orbit" aria-hidden="true" />
            <div className="bx-radar-state-title">آفلاین هستی</div>
            <div className="bx-radar-state-sub">
              {canGoOnline ? 'آنلاین شو تا سفارش‌های اطرافت را یکی‌یکی ببینی.' : 'بعد از تأیید احراز هویت می‌توانی آنلاین شوی.'}
            </div>
            <button type="button" className="bx-btn" disabled={busy || !canGoOnline} onClick={() => void setOnline(true)}>
              آنلاین شو
            </button>
          </div>
        ) : !current ? (
          <div className="bx-radar-card is-state">
            <div className={`bx-radar-orbit${isFetching ? ' is-scanning' : ''}`} aria-hidden="true" />
            <div className="bx-radar-state-title">{isFetching && !available ? 'در حال جستجو…' : 'فعلاً سفارشی در محدوده نیست'}</div>
            <div className="bx-radar-state-sub">
              سفارش‌های جدید خودکار اینجا ظاهر می‌شوند. می‌توانی محدوده را بزرگ‌تر کنی.
            </div>
            <button type="button" className="bx-btn bx-btn-ghost" onClick={() => setSettingsOpen(true)}>
              تغییر محدوده
            </button>
          </div>
        ) : (
          <div
            className="bx-radar-card"
            onTouchStart={(e) => {
              touchX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const start = touchX.current;
              touchX.current = null;
              const end = e.changedTouches[0]?.clientX;
              if (start === null || end === undefined) return;
              const dx = end - start;
              // RTL: swiping right-to-left moves to the next card.
              if (Math.abs(dx) > 48) go(dx < 0 ? -1 : 1);
            }}
          >
            <div className="bx-radar-nav">
              <button type="button" className="bx-radar-arrow" onClick={() => go(-1)} disabled={orders.length < 2} aria-label="سفارش قبلی">
                ›
              </button>
              <div className="bx-radar-count">
                <strong>{(index + 1).toLocaleString('fa-IR')}</strong> از {orders.length.toLocaleString('fa-IR')} سفارش
                <span className="bx-radar-dots" aria-hidden="true">
                  {orders.slice(0, 8).map((o, i) => (
                    <span key={o.id} className={i === index ? 'is-active' : ''} />
                  ))}
                </span>
              </div>
              <button type="button" className="bx-radar-arrow" onClick={() => go(1)} disabled={orders.length < 2} aria-label="سفارش بعدی">
                ‹
              </button>
            </div>

            <div key={current.id} className={`bx-radar-order ${dir === 1 ? 'is-next' : 'is-prev'}`}>
              <div className="bx-radar-order-head">
                <span className="bx-radar-tier">
                  <TierIcon tier={current.tier as TierVisual} size={40} />
                </span>
                <div className="bx-radar-order-price">
                  <strong>{formatToman(current.quotedPrice ?? 0)}</strong>
                  <small>
                    {tierLabel(current.tier)} · {current.declaredWeightKg.toLocaleString('fa-IR')} کیلو · {relativeTimeFa(current.createdAt)}
                  </small>
                </div>
                {destMatch ? <span className="bx-badge bx-badge-ok">هم‌مسیر مقصد تو</span> : null}
              </div>

              <ol className="bx-radar-route">
                <li className="is-origin">
                  <span className="bx-radar-route-label">مبدأ · {formatKm(current.pickupDistanceM)} تا تو</span>
                  <span className="bx-radar-route-addr">{current.originAddress}</span>
                </li>
                <li className="is-dest">
                  <span className="bx-radar-route-label">
                    مقصد{current.walkingDistanceM ? ` · مسیر ${formatKm(current.walkingDistanceM)}` : ''}
                  </span>
                  <span className="bx-radar-route-addr">{current.destinationAddress}</span>
                </li>
              </ol>

              <div className="bx-radar-pay">{courierPaymentLabel(current)}</div>
              {accept.isError ? <div className="bx-inline-error">{(accept.error as Error).message}</div> : null}
              <button
                type="button"
                className="bx-btn bx-radar-accept"
                disabled={accept.isPending || !canGoOnline}
                onClick={() => accept.mutate(current.id)}
              >
                {accept.isPending ? 'در حال پذیرش…' : 'قبول سفارش'}
              </button>
            </div>
          </div>
        )}
      </section>

      <RadarSettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        bias={myCoords}
        onSaved={(p) => {
          qc.setQueryData(['courier-preferences'], p);
          void qc.invalidateQueries({ queryKey: ['orders-available'] });
          setIndex(0);
          setSettingsOpen(false);
        }}
      />
    </div>
  );
}

function RadarSettings({
  open,
  onClose,
  prefs,
  bias,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  prefs?: CourierPreferences;
  bias: { lat: number; lng: number } | null;
  onSaved: (p: CourierPreferences) => void;
}) {
  const [draft, setDraft] = useState<CourierPreferences>({ radiusM: 3000, prefOrigin: null, prefDest: null });
  const [searching, setSearching] = useState<'origin' | 'dest' | null>(null);

  useEffect(() => {
    if (open && prefs) setDraft(prefs);
  }, [open, prefs]);

  const save = useMutation({ mutationFn: savePreferences, onSuccess: onSaved });

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title="تنظیمات سفارش‌یاب"
        footer={
          <button type="button" className="bx-btn" disabled={save.isPending} onClick={() => save.mutate(draft)}>
            {save.isPending ? 'در حال ذخیره…' : 'ذخیره و جستجو'}
          </button>
        }
      >
        <div className="bx-rset">
          <div className="bx-rset-block">
            <div className="bx-rset-head">
              <strong>محدودهٔ دریافت سفارش</strong>
              <span>{radiusLabel(draft.radiusM)}</span>
            </div>
            <input
              type="range"
              className="bx-range"
              min={MIN_RADIUS_M}
              max={MAX_RADIUS_M}
              step={500}
              value={draft.radiusM}
              onChange={(e) => setDraft((d) => ({ ...d, radiusM: Number(e.target.value) }))}
              aria-label="شعاع دریافت سفارش"
            />
            <div className="bx-chip-row">
              {RADIUS_PRESETS_M.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`bx-chip${draft.radiusM === m ? ' is-active' : ''}`}
                  onClick={() => setDraft((d) => ({ ...d, radiusM: m }))}
                >
                  {radiusLabel(m)}
                </button>
              ))}
            </div>
          </div>

          <PlacePref
            title="مبدأ منتخب"
            hint="مرکز جستجو؛ خالی بماند یعنی موقعیت فعلی خودت."
            empty="موقعیت فعلی من"
            kind="origin"
            place={draft.prefOrigin}
            onEdit={() => setSearching('origin')}
            onClear={() => setDraft((d) => ({ ...d, prefOrigin: null }))}
          />
          <PlacePref
            title="مقصد منتخب"
            hint="سفارش‌هایی که به این حوالی می‌روند اول نمایش داده می‌شوند."
            empty="بدون مقصد منتخب"
            kind="dest"
            place={draft.prefDest}
            onEdit={() => setSearching('dest')}
            onClear={() => setDraft((d) => ({ ...d, prefDest: null }))}
          />
          {save.isError ? <div className="bx-inline-error">{(save.error as Error).message}</div> : null}
        </div>
      </Sheet>
      <PlaceSearchOverlay
        open={searching !== null}
        onClose={() => setSearching(null)}
        bias={bias}
        kind={searching ?? 'origin'}
        placeholder={searching === 'dest' ? 'مقصد منتخب کجاست؟' : 'مبدأ منتخب کجاست؟'}
        onPick={(r) => {
          const place = { label: r.label, lat: r.lat, lng: r.lng };
          setDraft((d) => (searching === 'dest' ? { ...d, prefDest: place } : { ...d, prefOrigin: place }));
        }}
      />
    </>
  );
}

function PlacePref({
  title,
  hint,
  empty,
  kind,
  place,
  onEdit,
  onClear,
}: {
  title: string;
  hint: string;
  empty: string;
  kind: 'origin' | 'dest';
  place: RadarPlace | null;
  onEdit: () => void;
  onClear: () => void;
}) {
  return (
    <div className="bx-rset-block">
      <div className="bx-rset-head">
        <strong>{title}</strong>
      </div>
      <p className="bx-rset-hint">{hint}</p>
      <div className="bx-rset-place">
        <button type="button" className="addr-row" onClick={onEdit}>
          <span className={`addr-dot ${kind === 'origin' ? 'addr-dot-origin' : 'addr-dot-dest'}`} />
          <span className="addr-row-text">{place?.label || empty}</span>
          <span className="addr-row-edit">{place ? 'تغییر' : 'انتخاب'}</span>
        </button>
        {place ? (
          <button type="button" className="bx-rset-clear" onClick={onClear} aria-label={`حذف ${title}`}>
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}
