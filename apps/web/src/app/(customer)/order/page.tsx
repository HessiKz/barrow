'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from '@/lib/motion/navigation';
import { useQueries } from '@tanstack/react-query';
import { Logo } from '@/components/brand/Logo';
import { PlaceSearchOverlay } from '@/components/shared/AddressSearch';
import Map from '@/components/shared/MapView';
import { BottomSheet } from '@/components/order/BottomSheet';
import { MapCenterPin } from '@/components/order/MapCenterPin';
import { ServicePicker } from '@/components/order/ServicePicker';
import { useOrderDraft, type Tier } from '@/lib/store/order-draft';
import { useOptionalLocation } from '@/components/geo/LocationProvider';
import { distanceMeters as metersBetween, useReverseGeocode, type SearchResult } from '@/lib/maps/search';
import { formatToman, roundToman } from '@barrow/types';

type Step = 'origin' | 'dest' | 'service';

function quoteFromRule(
  rule: { baseFee?: number; perKmRate?: number; minFee?: number | null } | null | undefined,
  distanceM: number,
) {
  if (!rule?.baseFee && rule?.baseFee !== 0) return null;
  const km = distanceM / 1000;
  let p = (rule.baseFee ?? 0) + Math.round(km * (rule.perKmRate ?? 0));
  if (rule.minFee != null && p < rule.minFee) p = rule.minFee;
  return roundToman(p);
}

export default function NewOrderPage() {
  const router = useRouter();
  const {
    origin,
    destination,
    tier,
    setOrigin,
    setDestination,
    setTier,
    setWalkingDistanceM,
  } = useOrderDraft();
  const myCoords = useOptionalLocation()?.coords ?? null;

  const [step, setStep] = useState<Step>(() => {
    if (origin && destination) return 'service';
    if (origin) return 'dest';
    return 'origin';
  });
  const [mapCenter, setMapCenter] = useState<[number, number]>([35.6892, 51.3890]);
  const [liveCenter, setLiveCenter] = useState<{ lat: number; lng: number }>({
    lat: 35.6892,
    lng: 51.3890,
  });
  const [mapZoom, setMapZoom] = useState(15);
  const [moving, setMoving] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  /** Search result the pin was moved to; previewed, not yet confirmed. */
  const [searchPick, setSearchPick] = useState<SearchResult | null>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [routeDurationSec, setRouteDurationSec] = useState<number | undefined>();

  const picking = step === 'origin' || step === 'dest';

  useEffect(() => {
    if (!myCoords) return;
    if (step === 'origin' && !origin) {
      setMapCenter([myCoords.lat, myCoords.lng]);
      setLiveCenter(myCoords);
    }
  }, [myCoords, step, origin]);

  useEffect(() => {
    if (step !== 'service' || !origin || !destination) return;
    // وقتی مسیر هنوز نیامده، حداقل بین مبدأ و مقصد فیت کن تا نقشه خالی نماند
    if (routeCoords.length >= 2) return;
    setMapCenter([
      (origin.lat + destination.lat) / 2,
      (origin.lng + destination.lng) / 2,
    ]);
  }, [step, origin, destination, routeCoords.length]);

  useEffect(() => {
    if (!origin || !destination) {
      setRouteCoords([]);
      setDistanceMeters(0);
      setRouteDurationSec(undefined);
      setWalkingDistanceM(0);
      return;
    }
    let cancelled = false;
    fetch(
      `/api/maps/direction?originLat=${origin.lat}&originLng=${origin.lng}&destLat=${destination.lat}&destLng=${destination.lng}`,
    )
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.coords?.length) {
          setRouteCoords(data.coords.map((c: number[]) => [c[0], c[1]] as [number, number]));
          const d = data.distanceMeters || 0;
          setDistanceMeters(d);
          setRouteDurationSec(
            typeof data.durationSec === 'number' && Number.isFinite(data.durationSec)
              ? data.durationSec
              : undefined,
          );
          setWalkingDistanceM(d);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [origin, destination, setWalkingDistanceM]);

  const pricingQueries = useQueries({
    queries: (['four_wheel', 'hand_cart', 'two_wheel', 'on_foot'] as Tier[]).map((t) => ({
      queryKey: ['pricing', t],
      queryFn: async () => {
        const r = await fetch(`/api/orders/pricing?tier=${t}`);
        if (!r.ok) return null;
        return r.json();
      },
      enabled: step === 'service',
      staleTime: 60_000,
    })),
  });

  const prices = useMemo(() => {
    const out: Partial<Record<Tier, number | null>> = {};
    (['four_wheel', 'hand_cart', 'two_wheel', 'on_foot'] as Tier[]).forEach((t, i) => {
      out[t] = quoteFromRule(pricingQueries[i]?.data, distanceMeters);
    });
    return out;
  }, [pricingQueries, distanceMeters]);

  const markers = useMemo(() => {
    const list: Array<{ lat: number; lng: number; label?: string; icon: 'start' | 'end' }> = [];
    // The point being picked is shown by the center pin, not a fixed marker.
    if (origin && step !== 'origin') list.push({ lat: origin.lat, lng: origin.lng, label: 'مبدأ', icon: 'start' });
    if (destination && step !== 'dest') list.push({ lat: destination.lat, lng: destination.lng, label: 'مقصد', icon: 'end' });
    return list;
  }, [origin, destination, step]);

  const onMoveStart = useCallback(() => setMoving(true), []);
  const onMoveEnd = useCallback((lat: number, lng: number) => {
    setMoving(false);
    setLiveCenter({ lat, lng });
    // Dragging away from a search result drops its label; the street name takes over.
    setSearchPick((prev) => (prev && metersBetween(prev, { lat, lng }) > 25 ? null : prev));
  }, []);

  const reverse = useReverseGeocode(liveCenter, picking && !moving && !searchPick);
  const preview: SearchResult | null = searchPick
    ? searchPick
    : reverse.data?.label
      ? { ...reverse.data, lat: liveCenter.lat, lng: liveCenter.lng }
      : null;
  const resolving = picking && (moving || (!searchPick && reverse.isFetching));

  const goToStep = (next: Step) => {
    setSearchPick(null);
    if (next === 'origin' && origin) setMapCenter([origin.lat, origin.lng]);
    if (next === 'dest' && destination) setMapCenter([destination.lat, destination.lng]);
    setStep(next);
  };

  const confirmMapPoint = () => {
    if (step !== 'origin' && step !== 'dest') return;
    if (moving) return;
    const pick: SearchResult = {
      lat: liveCenter.lat,
      lng: liveCenter.lng,
      label: preview?.label || (step === 'origin' ? 'مبدأ روی نقشه' : 'مقصد روی نقشه'),
      address: preview?.address ?? '',
    };
    setSearchPick(null);
    if (step === 'origin') {
      setOrigin(pick);
      if (destination) {
        setStep('service');
      } else {
        setStep('dest');
      }
    } else {
      setDestination(pick);
      setStep('service');
    }
  };

  const onSearchPick = (r: SearchResult) => {
    setSearchPick(r);
    setMapZoom(16.5);
    setMapCenter([r.lat, r.lng]);
    setLiveCenter({ lat: r.lat, lng: r.lng });
  };

  const goBack = () => {
    if (step === 'dest') goToStep('origin');
    else if (step === 'service') goToStep('dest');
    else router.push('/dashboard');
  };

  const selectedPrice = tier ? prices[tier] : null;
  const canContinue = !!origin && !!destination && !!tier;

  const sheetTitle =
    step === 'origin' ? 'مبدأ را مشخص کنید' : step === 'dest' ? 'مقصد را مشخص کنید' : 'انتخاب سرویس';

  const pinLabel = step === 'origin' ? 'تأیید مبدأ' : step === 'dest' ? 'تأیید مقصد' : '';

  return (
    <div className={`order-map-shell is-sheet-${step === 'service' ? 'tall' : 'compact'}`}>
      <div className="order-map-plane">
        <Map
          center={mapCenter}
          markers={markers}
          polyline={step === 'service' ? routeCoords : []}
          distanceMeters={step === 'service' ? distanceMeters : undefined}
          durationSec={step === 'service' ? routeDurationSec : undefined}
          onMoveEnd={onMoveEnd}
          onMoveStart={onMoveStart}
          picking={picking}
          fitPaddingBottom={step === 'service' ? 300 : 200}
          zoom={mapZoom}
          onLocate={(lat, lng) => {
            setMapCenter([lat, lng]);
            setLiveCenter({ lat, lng });
          }}
        />
        {picking ? (
          <MapCenterPin
            label={moving ? 'در حال جابه‌جایی…' : pinLabel}
            kind={step === 'dest' ? 'dest' : 'origin'}
            moving={moving}
            onConfirm={confirmMapPoint}
          />
        ) : null}
      </div>

      <header className="order-topbar">
        <button type="button" className="order-topbar-back" onClick={goBack} aria-label="بازگشت">
          ‹
        </button>
        <div className="order-topbar-brand">
          <Logo size={56} />
          <span>بارو</span>
        </div>
        <span className="order-topbar-step">
          {step === 'origin' ? '۱ از ۳' : step === 'dest' ? '۲ از ۳' : '۳ از ۳'}
        </span>
      </header>

      <BottomSheet
        size={step === 'service' ? 'tall' : 'compact'}
        title={sheetTitle}
        footer={
          step === 'service' ? (
            <button
              type="button"
              className="order-cta"
              disabled={!canContinue}
              onClick={() => router.push('/order/details')}
            >
              <span>تأیید و ادامه</span>
              <span className="order-cta-price">
                {selectedPrice != null ? formatToman(selectedPrice) : 'انتخاب سرویس'}
              </span>
            </button>
          ) : (
            <button type="button" className="order-cta" onClick={confirmMapPoint} disabled={moving}>
              {step === 'origin' ? 'تأیید مبدأ' : 'تأیید مقصد'}
            </button>
          )
        }
      >
        {picking && (
          <div className="order-sheet-stack animate-sheet-in" key={step}>
            {step === 'dest' ? (
              <button type="button" className="addr-row is-filled" onClick={() => goToStep('origin')}>
                <span className="addr-dot addr-dot-origin" />
                <span className="addr-row-text">{origin?.label || 'مبدأ'}</span>
                <span className="addr-row-edit">ویرایش</span>
              </button>
            ) : null}
            <button
              type="button"
              className={`addr-row addr-search-trigger${resolving ? ' is-resolving' : ''}`}
              onClick={() => setSearchOpen(true)}
              aria-label={step === 'origin' ? 'جستجوی مبدأ' : 'جستجوی مقصد'}
            >
              <span className={`addr-dot ${step === 'origin' ? 'addr-dot-origin' : 'addr-dot-dest'}`} />
              <span className="addr-row-stack">
                <span className="addr-row-text">
                  {resolving && !searchPick
                    ? 'در حال یافتن آدرس…'
                    : preview?.label || (step === 'origin' ? 'مبدأ را جستجو کنید' : 'مقصد را جستجو کنید')}
                </span>
                {preview?.address && !resolving ? <span className="addr-row-sub">{preview.address}</span> : null}
              </span>
              <span className="addr-row-search" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4 4" />
                </svg>
              </span>
            </button>
            <p className="order-hint">
              {searchPick
                ? 'پین روی مکان انتخابی رفت. برای ثبت، روی پین یا دکمهٔ تأیید بزنید.'
                : 'نقشه را بکشید تا پین روی نقطهٔ دقیق بنشیند؛ برای ثبت روی پین بزنید.'}
            </p>
          </div>
        )}

        {step === 'service' && (
          <div className="order-sheet-stack animate-sheet-in">
            <div className="addr-summary">
              <button type="button" className="addr-row is-filled" onClick={() => goToStep('origin')}>
                <span className="addr-dot addr-dot-origin" />
                <span className="addr-row-text">{origin?.label}</span>
              </button>
              <button type="button" className="addr-row is-filled" onClick={() => goToStep('dest')}>
                <span className="addr-dot addr-dot-dest" />
                <span className="addr-row-text">{destination?.label}</span>
              </button>
            </div>
            <ServicePicker value={tier} onChange={setTier} prices={prices} />
            {distanceMeters > 0 && (
              <p className="order-hint">
                مسافت پیاده حدود {(distanceMeters / 1000).toFixed(1)} کیلومتر
              </p>
            )}
          </div>
        )}
      </BottomSheet>

      <PlaceSearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onPick={onSearchPick}
        bias={liveCenter}
        kind={step === 'dest' ? 'dest' : 'origin'}
        placeholder={step === 'dest' ? 'مقصد کجاست؟' : 'مبدأ کجاست؟'}
      />
    </div>
  );
}
