'use client';

import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapCenterPin } from '@/components/order/MapCenterPin';
import { BottomSheet } from '@/components/order/BottomSheet';
import { ServicePicker, tierInfo, TIERS, type TierPrices } from '@/components/order/ServicePicker';
import { PlaceSearchOverlay } from '@/components/shared/AddressSearch';
import Map, { type MapCameraCommand, type MapController } from '@/components/shared/MapView';
import { MapSkeleton } from '@/components/shared/MapSkeleton';
import { ArrowRightIcon, ClockIcon, LocateIcon, SearchIcon } from '@/components/icons/v2';
import { Button, Chip, ChipRow, IconButton, ListRow, PinMark, RingMark, RouteLoader, Skeleton } from '@/components/ui';
import { requestPosition, statusFromError } from '@/lib/geo/location';
import { useMe } from '@/lib/auth/me';
import { SESSION_EVENT } from '@/lib/auth/session-sync';
import {
  distanceMeters,
  loadRecentPlaces,
  reverseGeocodeKey,
  sameGeocodeCell,
  useReverseGeocode,
  type SearchResult,
} from '@/lib/maps/search';
import { useRouter } from '@/lib/motion/navigation';
import { useDraftOwner, useDraftReady, useOrderDraft } from '@/lib/store/order-draft';
import { faAddress } from '@/lib/format/address';
import { formatKm, inServiceArea, overLimitKm, priceFor, pricingQuery, routeErrorText, routeQuery } from './_lib/quote';
import styles from './order.module.css';

type Step = 'origin' | 'dest' | 'service';

const TEHRAN = { lat: 35.6892, lng: 51.389 };
/** Closer than this, the two ends are the same place. */
const SAME_PLACE_M = 30;
/** Wait briefly after the map stops before reverse-geocoding so chained drags stay quiet. */
const GEOCODE_DEBOUNCE_MS = 250;
/** Maximum wait for a reverse-geocode after tapping confirm before falling back to a neutral label. */
const CONFIRM_GEOCODE_TIMEOUT_MS = 1500;
/** The top bar, and the strip of map under the sheet's rounded corners. */
const MAP_INSETS = { top: 64, right: 0, bottom: 24, left: 0 };

export default function NewOrderPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Gate />
    </Suspense>
  );
}

function Loading() {
  return (
    <div className={styles.shell}>
      <MapSkeleton />
    </div>
  );
}

/** The draft lives in the browser, so nothing is decided before it is read. */
function Gate() {
  const ready = useDraftReady();
  return ready ? <OrderFlow /> : <Loading />;
}

function OrderFlow() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const { data: me, status: meStatus } = useMe();
  useDraftOwner(me?.id);
  const { origin, destination, tier, declaredWeightKg, setOrigin, setDestination, setTier, setWalkingDistanceM } =
    useOrderDraft();

  // A vehicle tapped on home arrives in the address, so it also works before home hydrates.
  const asked = params.get('tier');
  useEffect(() => {
    const t = TIERS.find((v) => v.tier === asked);
    if (!t) return;
    setTier(t.tier);
    window.history.replaceState(null, '', '/order');
  }, [asked, setTier]);

  const wanted = params.get('step') as Step | null;
  const backToDetails = params.get('next') === 'details';
  const step: Step = !origin
    ? 'origin'
    : wanted === 'origin'
      ? 'origin'
      : !destination || wanted === 'dest'
        ? 'dest'
        : 'service';
  const picking = step !== 'service';

  const goTo = useCallback(
    (next: Step) => {
      // Native history keeps the map mounted and makes the browser's back button step back.
      window.history.pushState(null, '', `/order?step=${next}${backToDetails ? '&next=details' : ''}`);
    },
    [backToDetails],
  );

  // Where the map starts: the point being edited, else the other one, else Tehran.
  const [live, setLive] = useState(
    () => (step === 'dest' ? (destination ?? origin) : (origin ?? destination)) ?? TEHRAN,
  );
  // Reverse-geocoding trails `live` by 250 ms after drags so chained drags stay quiet,
  // while `live` updates immediately for area/distance checks and confirm().
  const [geocodePoint, setGeocodePoint] = useState(live);
  const [initialCenter] = useState<[number, number]>(() => [live.lat, live.lng]);
  const [cameraCommand, setCameraCommand] = useState<MapCameraCommand | null>(null);
  const cmdSeq = useRef(0);

  const shellRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const mapControllerRef = useRef<MapController | null>(null);
  const movingRef = useRef(false);
  const suppressMoveEndRef = useRef(false);
  const geocodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPointRef = useRef<{ lat: number; lng: number } | null>(null);
  const flightTargetRef = useRef<{ lat: number; lng: number } | null>(null);

  type ConfirmWait = { point: { lat: number; lng: number }; step: 'origin' | 'dest' };
  const [confirming, setConfirming] = useState<ConfirmWait | null>(null);
  const confirmingRef = useRef<ConfirmWait | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearConfirming = useCallback(() => {
    if (confirmTimerRef.current) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    confirmingRef.current = null;
    setConfirming(null);
  }, []);

  const recenter = useCallback(
    (p: { lat: number; lng: number }, nextZoom?: number) => {
      clearConfirming();
      if (geocodeTimerRef.current) {
        clearTimeout(geocodeTimerRef.current);
        geocodeTimerRef.current = null;
      }
      pendingPointRef.current = null;
      flightTargetRef.current = { lat: p.lat, lng: p.lng };
      cmdSeq.current += 1;
      setCameraCommand({ id: cmdSeq.current, center: [p.lat, p.lng], zoom: nextZoom });
      const next = { lat: p.lat, lng: p.lng };
      setLive(next);
      setGeocodePoint(next);
    },
    [clearConfirming],
  );

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchPick, setSearchPick] = useState<SearchResult | null>(null);
  const [geo, setGeo] = useState<'idle' | 'busy' | 'denied' | 'unavailable'>('idle');
  const [recent, setRecent] = useState<SearchResult[]>([]);
  const reloadRecent = useCallback(() => setRecent(loadRecentPlaces().slice(0, 3)), []);
  useEffect(() => {
    reloadRecent();
  }, [reloadRecent, step, searchOpen, me?.id, meStatus]);
  useEffect(() => {
    window.addEventListener(SESSION_EVENT, reloadRecent);
    return () => window.removeEventListener(SESSION_EVENT, reloadRecent);
  }, [reloadRecent]);

  // Keep the last resolved address visible (dimmed) while moving or fetching the next one.
  const lastPreviewRef = useRef<SearchResult | null>(null);

  // Editing a step starts from the point already chosen for it.
  useEffect(() => {
    clearConfirming();
    setSearchPick(null);
    lastPreviewRef.current = null;
    const point = step === 'origin' ? origin : step === 'dest' ? destination : undefined;
    if (!point) return;
    const t = window.setTimeout(() => recenter(point), 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a change of step
  }, [step]);

  useEffect(
    () => () => {
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    },
    [],
  );

  const locate = useCallback(async () => {
    setGeo('busy');
    try {
      const here = await requestPosition();
      setSearchPick(null);
      recenter(here, 16.5);
      setGeo('idle');
    } catch (err) {
      setGeo(statusFromError(err));
    }
  }, [recenter]);

  // Start at the user's position only when permission was already given: no prompt on arrival.
  useEffect(() => {
    if (useOrderDraft.getState().origin) return;
    void navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') void locate();
      })
      .catch(() => undefined);
  }, [locate]);

  const setPinLifted = useCallback((lifted: boolean) => {
    movingRef.current = lifted;
    if (pinRef.current) pinRef.current.dataset.lifted = lifted ? 'true' : 'false';
    if (shellRef.current) shellRef.current.dataset.moving = lifted ? 'true' : 'false';
  }, []);

  const onMoveStart = useCallback(() => {
    if (geocodeTimerRef.current) {
      clearTimeout(geocodeTimerRef.current);
      geocodeTimerRef.current = null;
    }
    if (confirmingRef.current) clearConfirming();
    setPinLifted(true);
  }, [clearConfirming, setPinLifted]);

  const onMoveEnd = useCallback(
    (lat: number, lng: number) => {
      if (suppressMoveEndRef.current) return;
      setPinLifted(false);
      flightTargetRef.current = null;
      const pt = { lat, lng };
      pendingPointRef.current = pt;
      setLive((prev) => (Math.abs(prev.lat - pt.lat) < 1e-6 && Math.abs(prev.lng - pt.lng) < 1e-6 ? prev : pt));
      // Dragging away from a searched or recent place drops its name; the street name takes over.
      setSearchPick((prev) => (prev && distanceMeters(prev, pt) > 25 ? null : prev));
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
      geocodeTimerRef.current = setTimeout(() => {
        geocodeTimerRef.current = null;
        const settled = pendingPointRef.current;
        if (!settled || movingRef.current) return;
        pendingPointRef.current = null;
        setGeocodePoint((prev) =>
          Math.abs(prev.lat - settled.lat) < 1e-6 && Math.abs(prev.lng - settled.lng) < 1e-6 ? prev : settled,
        );
      }, GEOCODE_DEBOUNCE_MS);
    },
    [setPinLifted],
  );

  const outside = !inServiceArea(live);
  const geocodeOutside = !inServiceArea(geocodePoint);
  const reverse = useReverseGeocode(geocodePoint, picking && !searchPick && !geocodeOutside);
  const geocodeMatchesLive = sameGeocodeCell(geocodePoint, live);
  const preview: SearchResult | null =
    searchPick ??
    (geocodeMatchesLive && reverse.data?.label && !outside ? { ...reverse.data, lat: live.lat, lng: live.lng } : null);
  if (preview && !outside) lastPreviewRef.current = preview;

  const reverseFailedForLive = picking && !searchPick && !outside && geocodeMatchesLive && reverse.isError && !reverse.isFetching;
  const resolving =
    picking && !searchPick && !outside && (!geocodeMatchesLive || reverse.isFetching);
  const shownPreview = outside || reverseFailedForLive ? null : (preview ?? lastPreviewRef.current);
  const waitingFirst = picking && !shownPreview && !outside && !reverseFailedForLive;
  const tooClose = step === 'dest' && origin ? distanceMeters(origin, live) < SAME_PLACE_M : false;
  const noun = step === 'dest' ? 'مقصد' : 'مبدأ';
  const canConfirm = !outside && !tooClose;

  const commitPoint = useCallback(
    (pt: { lat: number; lng: number }, targetStep: 'origin' | 'dest', label?: string | null, address?: string | null) => {
      clearConfirming();
      const targetNoun = targetStep === 'dest' ? 'مقصد' : 'مبدأ';
      const cleanLabel = faAddress(label).trim();
      const cleanAddress = faAddress(address).trim();
      const point: SearchResult = {
        lat: pt.lat,
        lng: pt.lng,
        label: cleanLabel || `${targetNoun} روی نقشه`,
        address: cleanAddress,
      };
      setSearchPick(null);
      const other = targetStep === 'origin' ? destination : origin;
      if (targetStep === 'origin') setOrigin(point);
      else setDestination(point);
      if (backToDetails && other && tier) router.push('/order/details');
      else goTo(other ? 'service' : 'dest');
    },
    [backToDetails, clearConfirming, destination, goTo, origin, router, setDestination, setOrigin, tier],
  );

  // Auto-continue once the reverse geocode for the confirmed point arrives or errors.
  useEffect(() => {
    if (!confirming) return;
    if (confirming.step !== step) {
      clearConfirming();
      return;
    }
    if (!sameGeocodeCell(geocodePoint, confirming.point)) return;
    if (reverse.isSuccess) {
      commitPoint(confirming.point, confirming.step, reverse.data?.label, reverse.data?.address);
    } else if (reverse.isError && !reverse.isFetching) {
      commitPoint(confirming.point, confirming.step, null, '');
    }
  }, [
    confirming,
    step,
    geocodePoint,
    reverse.isSuccess,
    reverse.isError,
    reverse.isFetching,
    reverse.data,
    commitPoint,
    clearConfirming,
  ]);

  const confirm = () => {
    if (!picking || confirmingRef.current) return;
    if (geocodeTimerRef.current) {
      clearTimeout(geocodeTimerRef.current);
      geocodeTimerRef.current = null;
    }

    let pt: { lat: number; lng: number };
    if (pendingPointRef.current) {
      pt = pendingPointRef.current;
      pendingPointRef.current = null;
    } else if (movingRef.current) {
      if (flightTargetRef.current && searchPick) {
        pt = flightTargetRef.current;
      } else {
        pt = mapControllerRef.current?.center() ?? live;
        suppressMoveEndRef.current = true;
        try {
          mapControllerRef.current?.stop();
        } finally {
          suppressMoveEndRef.current = false;
        }
        setPinLifted(false);
      }
    } else {
      pt = live;
    }
    flightTargetRef.current = null;

    const matchedPick = searchPick && distanceMeters(searchPick, pt) <= 25 ? searchPick : null;
    if (!matchedPick && searchPick) setSearchPick(null);

    setLive(pt);
    setGeocodePoint(pt);

    const ptOutside = !inServiceArea(pt);
    const ptTooClose = step === 'dest' && origin ? distanceMeters(origin, pt) < SAME_PLACE_M : false;
    if (ptOutside || ptTooClose) return;

    if (matchedPick) {
      commitPoint(pt, step, matchedPick.label, matchedPick.address);
      return;
    }

    const cached = qc.getQueryState<SearchResult>(reverseGeocodeKey(pt));
    if (cached?.status === 'success' && cached.data) {
      commitPoint(pt, step, cached.data.label, cached.data.address);
      return;
    }
    if (cached?.status === 'error' && cached.fetchStatus !== 'fetching') {
      commitPoint(pt, step, null, '');
      return;
    }

    const targetStep = step;
    const wait: ConfirmWait = { point: pt, step: targetStep };
    confirmingRef.current = wait;
    setConfirming(wait);
    confirmTimerRef.current = setTimeout(() => {
      if (confirmingRef.current !== wait) return;
      commitPoint(pt, targetStep, null, '');
    }, CONFIRM_GEOCODE_TIMEOUT_MS);
  };

  const pick = (r: SearchResult) => {
    const normalized: SearchResult = { ...r, label: faAddress(r.label), address: faAddress(r.address) };
    setSearchPick(normalized);
    lastPreviewRef.current = normalized;
    recenter(normalized, 16.5);
  };

  // ---------- Route and prices ----------
  const route = useQuery(routeQuery(origin, destination));
  const rules = useQueries({ queries: TIERS.map((t) => ({ ...pricingQuery(t.tier), enabled: !picking })) });
  const prices: TierPrices = {};
  TIERS.forEach((t, i) => {
    if (rules[i].data && route.data) prices[t.tier] = priceFor(rules[i].data, route.data, declaredWeightKg || 1);
    else if (rules[i].isError) prices[t.tier] = null;
  });

  const distance = route.data?.distanceMeters;
  useEffect(() => {
    if (distance !== undefined) setWalkingDistanceM(distance);
  }, [distance, setWalkingDistanceM]);

  const tierIndex = TIERS.findIndex((t) => t.tier === tier);
  const rule = rules[tierIndex]?.data ?? rules.find((r) => r.data)?.data;
  const tooFar = overLimitKm(rule, route.data);
  const price = tier ? prices[tier] : undefined;
  const rulesFailed = rules.some((r) => r.isError);

  const goBack = () => {
    if (backToDetails && origin && destination && tier) router.push('/order/details');
    else if (step === 'service') goTo('dest');
    else if (step === 'dest') goTo('origin');
    else router.push('/dashboard');
  };

  const markers = useMemo(
    () => [
      ...(origin && step !== 'origin'
        ? [{ lat: origin.lat, lng: origin.lng, label: faAddress(origin.label), icon: 'start' as const }]
        : []),
      ...(destination && step !== 'dest'
        ? [{ lat: destination.lat, lng: destination.lng, label: faAddress(destination.label), icon: 'end' as const }]
        : []),
    ],
    [origin, destination, step],
  );

  const polyline = picking ? undefined : route.data?.coords;

  return (
    <div ref={shellRef} className={styles.shell} data-step={step} data-picking={picking ? 'true' : 'false'} data-moving="false">
      <div className={styles.plane}>
        <Map
          center={initialCenter}
          cameraCommand={cameraCommand}
          controllerRef={mapControllerRef}
          zoom={15}
          markers={markers}
          polyline={polyline}
          onMoveStart={onMoveStart}
          onMoveEnd={onMoveEnd}
          picking={picking}
          showLocate={false}
          showTraffic
          maxFitZoom={16}
          insets={MAP_INSETS}
        />
        {picking ? (
          <div className={styles.pin}>
            <MapCenterPin
              key={step}
              pinRef={pinRef}
              label={tooClose ? 'نقشه را جابه‌جا کنید' : `نشانگر انتخاب ${noun}`}
              kind={step === 'dest' ? 'dest' : 'origin'}
            />
          </div>
        ) : null}
      </div>

      <header className={styles.top}>
        <IconButton label="بازگشت" variant="float" onClick={goBack}>
          <ArrowRightIcon size={24} />
        </IconButton>
        {picking ? (
          <button type="button" className={styles.search} onClick={() => setSearchOpen(true)} aria-label={`جستجوی ${noun}`}>
            <SearchIcon size={22} />
            <span>خیابان، میدان یا محله</span>
          </button>
        ) : null}
      </header>

      {picking ? (
        <IconButton
          label="موقعیت من"
          variant="float"
          className={styles.locate}
          onClick={() => void locate()}
          disabled={geo === 'busy'}
        >
          <LocateIcon size={24} />
        </IconButton>
      ) : null}

      <BottomSheet
        size={picking ? 'medium' : 'tall'}
        restHeight={picking ? 'var(--pick-sheet-h)' : undefined}
        title={step === 'origin' ? 'بار را از کجا برداریم؟' : step === 'dest' ? 'بار را کجا ببریم؟' : 'با چه وسیله‌ای؟'}
        footer={
          picking ? (
            <Button size="lg" block onClick={confirm} disabled={!canConfirm} loading={Boolean(confirming)}>
              تأیید {noun}
            </Button>
          ) : (
            <Button
              size="lg"
              block
              disabled={!tier || price == null || tooFar != null}
              onClick={() => router.push('/order/details')}
            >
              {!tier ? 'یک وسیله انتخاب کنید' : price == null || tooFar != null ? 'ادامه' : `ادامه با ${tierInfo(tier)?.label}`}
            </Button>
          )
        }
      >
        {picking ? (
          <div className={styles.stack} key={step}>
            {step === 'dest' && origin ? (
              <ListRow
                icon={<RingMark size={22} />}
                iconTone="tint"
                title={faAddress(origin.label)}
                subtitle="مبدأ"
                trailing={
                  <button type="button" className={styles.change} onClick={() => goTo('origin')}>
                    تغییر
                  </button>
                }
                chevron={false}
              />
            ) : null}
            <div className={styles.addrRow} data-dim={resolving && shownPreview ? 'true' : 'false'}>
              <ListRow
                icon={step === 'dest' ? <PinMark size={22} /> : <RingMark size={22} />}
                iconTone="sky"
                title={
                  <span className={styles.addrTitle}>
                    {waitingFirst ? (
                      <Skeleton width="66%" height={16} radius={6} />
                    ) : (
                      <span key={shownPreview?.label} className={styles.addrText}>{faAddress(shownPreview?.label) || `${noun} روی نقشه`}</span>
                    )}
                  </span>
                }
                subtitle={
                  <span className={styles.addrSub}>
                    {waitingFirst ? (
                      <Skeleton width="44%" height={13} radius={5} />
                    ) : (
                      <span key={shownPreview?.address} className={styles.addrLines}>{faAddress(shownPreview?.address) || '\u00A0'}</span>
                    )}
                  </span>
                }
                chevron={false}
              />
            </div>
            {outside ? (
              <p className={styles.error} role="alert">
                این نقطه خارج از محدودهٔ خدمت است.
              </p>
            ) : geo === 'denied' ? (
              <p className={styles.warn} role="alert">
                دسترسی موقعیت بسته است. از جستجو یا نقشه استفاده کنید، یا از نشان قفل کنار نشانی صفحه آن را مجاز کنید.
              </p>
            ) : geo === 'unavailable' ? (
              <p className={styles.warn} role="alert">
                موقعیت شما پیدا نشد. GPS را روشن کنید یا نقطه را جستجو کنید.
              </p>
            ) : reverseFailedForLive ? (
              <p className={styles.hint}>نام این نقطه پیدا نشد؛ می‌توانید همین نقطه را تأیید کنید.</p>
            ) : (
              <p className={styles.hint}>
                {tooClose ? 'مقصد باید جایی غیر از مبدأ باشد.' : 'نقشه را بکشید تا پین روی نقطهٔ دقیق بنشیند.'}
              </p>
            )}
            {recent.length > 0 ? (
              <ChipRow label="اخیراً">
                {recent.map((r) => (
                  <Chip key={`${r.lat},${r.lng}`} onClick={() => pick(r)} icon={<ClockIcon size={16} />}>
                    <span className={styles.chipText}>{faAddress(r.label)}</span>
                  </Chip>
                ))}
              </ChipRow>
            ) : null}
          </div>
        ) : (
          <div className={styles.stack}>
            {route.isError ? (
              <div className={styles.error} role="alert">
                <span>{routeErrorText(route.error)}</span>
                <Button size="sm" variant="outline" onClick={() => void route.refetch()} loading={route.isFetching}>
                  تلاش دوباره
                </Button>
              </div>
            ) : !route.data ? (
              <RouteLoader label="در حال محاسبهٔ مسیر…" />
            ) : tooFar != null ? (
              <p className={styles.error} role="alert">
                مسیر {formatKm(route.data.distanceMeters)} است و حداکثر مجاز {tooFar.toLocaleString('fa-IR')} کیلومتر. مقصد
                نزدیک‌تری انتخاب کنید.
              </p>
            ) : (
              <p className={styles.hint}>{formatKm(route.data.distanceMeters)}، قیمت‌ها به تومان</p>
            )}
            <ServicePicker value={tier} onChange={setTier} prices={prices} />
            {rulesFailed ? (
              <div className={styles.error} role="alert">
                <span>قیمت بعضی وسیله‌ها دریافت نشد.</span>
                <Button size="sm" variant="outline" onClick={() => rules.forEach((r) => r.isError && void r.refetch())}>
                  تلاش دوباره
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </BottomSheet>

      <PlaceSearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onPick={pick}
        bias={live}
        kind={step === 'dest' ? 'dest' : 'origin'}
        placeholder={step === 'dest' ? 'مقصد کجاست؟' : 'مبدأ کجاست؟'}
      />
    </div>
  );
}
