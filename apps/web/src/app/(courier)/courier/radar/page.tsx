'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import Map, { type MapMarker } from '@/components/shared/MapView';
import { PlaceMapPicker } from '@/components/courier/PlaceMapPicker';
import {
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  IconButton,
  LinkButton,
  ListRow,
  Money,
  RouteLine,
  RouteLoader,
  Sheet,
  SkeletonList,
  StatusBadge,
  toast,
} from '@/components/ui';
import { ArrowRightIcon, CheckIcon, CloseIcon, RadarIcon, SlidersIcon } from '@/components/icons/v2';
import { LocationNotice, OfferDetails, pickupText, weightFa } from '@/components/courier/live/parts';
import { useLocation } from '@/components/geo/LocationProvider';
import { faAddress, shortAddress } from '@/lib/format/address';
import s from '@/components/courier/live/live.module.css';
import { apiFetch, errorMessage } from '@/lib/http/api';
import {
  asOrderList,
  fareOf,
  useAcceptOrder,
  useCourierOrders,
  type CourierOrder,
} from '@/lib/courier/orders';
import { useCourierPresence } from '@/lib/courier/presence';
import {
  MAX_RADIUS_M,
  MIN_RADIUS_M,
  RADIUS_PRESETS_M,
  fetchPreferences,
  radiusLabel,
  savePreferences,
  type CourierPreferences,
  type RadarPlace,
} from '@/lib/courier/radar';
import { useCourierPosition } from '@/lib/courier/position';
import { useVerticalDrag } from '@/lib/ui/use-drag';

const TEHRAN: [number, number] = [35.6892, 51.389];
type Snap = 'peek' | 'rest' | 'full';
const SNAPS: Snap[] = ['peek', 'rest', 'full'];

export default function CourierRadar() {
  const router = useRouter();
  const qc = useQueryClient();
  const myCoords = useCourierPosition();
  const { online, canGoOnline, busy, message, setOnline, me } = useCourierPresence();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [snap, setSnap] = useState<Snap>('rest');
  const [sheetH, setSheetH] = useState(320);
  const sheetRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const prefsQuery = useQuery({ queryKey: ['courier-preferences'], queryFn: fetchPreferences });
  const prefs = prefsQuery.data;
  const orders = useCourierOrders();
  const active = orders.active;
  const { status: locationStatus, request: requestLocation } = useLocation();
  // The position is asked for only while online.
  useEffect(() => {
    if (online) void requestLocation();
  }, [online, requestLocation]);
  const locationBlocked = locationStatus === 'denied' || locationStatus === 'unavailable';

  // About 100 m: a new search only when the courier has really moved.
  const coordKey = myCoords ? `${myCoords.lat.toFixed(3)},${myCoords.lng.toFixed(3)}` : 'none';
  const searching = online && !active && Boolean(prefs) && orders.data !== undefined;
  const available = useQuery({
    queryKey: ['orders-available', 'radar', coordKey, prefs?.radiusM, prefs?.prefOrigin?.lat, prefs?.prefDest?.lat],
    enabled: searching,
    refetchInterval: 12_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (myCoords) {
        qs.set('lat', myCoords.lat.toFixed(6));
        qs.set('lng', myCoords.lng.toFixed(6));
      }
      return asOrderList(await apiFetch(`/api/orders/available?${qs}`));
    },
  });
  const offers = useMemo(() => (searching ? (available.data ?? []) : []), [searching, available.data]);
  const current: CourierOrder | undefined = offers.find((o) => o.id === selectedId) ?? offers[0];
  const currentId = current?.id ?? null;

  const route = useQuery({
    queryKey: ['route', current?.originLat, current?.originLng, current?.destLat, current?.destLng],
    enabled: Boolean(current),
    staleTime: Infinity,
    queryFn: () =>
      apiFetch<{ coords?: [number, number][] }>(
        `/api/maps/direction?originLat=${current!.originLat}&originLng=${current!.originLng}&destLat=${current!.destLat}&destLng=${current!.destLng}`,
      ),
  });

  const accept = useAcceptOrder((id) => router.push(`/courier/orders/${id}`));

  // Keep showing the same offer while the list reorders; say so if it goes away.
  useEffect(() => {
    // Our own accept removes the offer too.
    if (!available.data || available.isPlaceholderData || accept.isPending || accept.isSuccess) return;
    if (selectedId && !available.data.some((o) => o.id === selectedId)) {
      toast('آن سفارش دیگر در دسترس نیست');
    }
    if (currentId !== selectedId) setSelectedId(currentId);
  }, [available.data, available.isPlaceholderData, accept.isPending, accept.isSuccess, currentId, selectedId]);

  const select = (id: string) => {
    accept.reset();
    setSelectedId(id);
    setSnap('rest');
    bodyRef.current?.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    // Rounded so that small content changes do not move the camera.
    const observer = new ResizeObserver(() => setSheetH(Math.round(el.offsetHeight / 40) * 40));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const drag = useVerticalDrag({
    onMove: () => undefined,
    onEnd: (dy) => {
      if (Math.abs(dy) < 30) return;
      setSnap((v) => SNAPS[Math.min(2, Math.max(0, SNAPS.indexOf(v) + (dy < 0 ? 1 : -1)))]);
    },
  });

  const center: RadarPlace | null =
    prefs?.prefOrigin ?? (myCoords ? { label: 'موقعیت من', lat: myCoords.lat, lng: myCoords.lng } : null);

  const tier = me?.courier?.tier;
  // Pickup pins carry the fare and select the offer when tapped.
  const markers = useMemo<MapMarker[]>(() => {
    // The selected pickup is the pin; the others are dots (see .radarMap), named by address.
    const pins: MapMarker[] = offers.map((o) =>
      o.id === currentId
        ? { id: o.id, lat: o.originLat, lng: o.originLng, icon: 'start', selected: true, label: 'مبدأ' }
        : { id: o.id, lat: o.originLat, lng: o.originLng, icon: 'end', label: `مبدأ سفارش، ${shortAddress(o.originAddress)}` },
    );
    const chosen = offers.find((o) => o.id === currentId);
    if (chosen) pins.push({ lat: chosen.destLat, lng: chosen.destLng, label: 'مقصد', icon: 'end' });
    if (myCoords) pins.push({ id: 'me', ...myCoords, icon: 'courier', tier, label: 'شما' });
    return pins;
  }, [offers, currentId, myCoords, tier]);

  const fitPoints = useMemo<[number, number][]>(() => {
    if (current) {
      const pts: [number, number][] = [
        [current.originLat, current.originLng],
        [current.destLat, current.destLng],
      ];
      if (myCoords && (current.pickupDistanceM ?? Infinity) < 4000) pts.push([myCoords.lat, myCoords.lng]);
      return pts;
    }
    return center ? [[center.lat, center.lng]] : [];
  }, [current?.id, center?.lat, center?.lng]);

  const circle = center && prefs ? { lat: center.lat, lng: center.lng, radiusM: prefs.radiusM } : null;

  let body: React.ReactNode;
  let footer: React.ReactNode = null;
  if (me && !canGoOnline) {
    body = (
      <EmptyState compact title="هنوز نمی‌توانید سفارش بگیرید" description="بعد از تأیید احراز هویت، سفارش‌ها اینجا می‌آیند." />
    );
    footer = (
      <LinkButton href="/courier" size="lg" block>
        دیدن وضعیت حساب
      </LinkButton>
    );
  } else if (orders.error && !orders.data) {
    body = <ErrorState compact error={orders.error} onRetry={() => void orders.refetch()} />;
  } else if (active) {
    body = (
      <div className={s.offer}>
        <div className={s.between}>
          <h2>یک سفارش فعال دارید</h2>
          <StatusBadge status={active.status} />
        </div>
        <RouteLine origin={{ label: faAddress(active.originAddress) }} destination={{ label: faAddress(active.destinationAddress) }} />
        <p className={s.note}>تا تحویل آن، سفارش تازه‌ای پیشنهاد نمی‌شود.</p>
      </div>
    );
    footer = (
      <LinkButton href={`/courier/orders/${active.id}`} size="lg" block>
        ادامهٔ سفارش
      </LinkButton>
    );
  } else if (!me || !orders.data) {
    body = <SkeletonList rows={2} />;
  } else if (!online) {
    body = (
      <div className={s.stack}>
        <h2>آفلاین هستید</h2>
        <p>برای دیدن سفارش‌های نزدیک، موقعیت مکانی شما لازم است. با آنلاین شدن خوانده و فرستاده می‌شود.</p>
      </div>
    );
    footer = (
      <Button size="lg" block loading={busy} onClick={() => void setOnline(true)}>
        آنلاین شوم
      </Button>
    );
  } else if (prefsQuery.error && !prefs) {
    body = <ErrorState compact error={prefsQuery.error} onRetry={() => void prefsQuery.refetch()} />;
  } else if (available.error && !available.data) {
    body = <ErrorState compact error={available.error} onRetry={() => void available.refetch()} />;
  } else if (!available.data) {
    body = (
      <div className={s.center}>
        <RouteLoader label="در حال جستجوی سفارش…" />
      </div>
    );
  } else if (!current) {
    body = (
      <div className={s.center} aria-live="polite">
        <RouteLoader label="فعلاً سفارشی در این محدوده نیست" />
        <p className={s.note}>
          تا {radiusLabel(prefs?.radiusM ?? 3000)} جستجو می‌شود. سفارش تازه خودش اینجا می‌آید.
        </p>
      </div>
    );
    footer = (
      <Button variant="outline" size="lg" block onClick={() => setSettingsOpen(true)}>
        تغییر محدوده
      </Button>
    );
  } else {
    body = (
      <>
        <div key={current.id} className={s.offerIn}>
          <OfferDetails order={current} inCard />
        </div>
        {offers.length > 1 ? (
          <div className={s.list}>
            <h2>{offers.length.toLocaleString('fa-IR')} سفارش در محدوده</h2>
            {offers.map((o) => (
              <ListRow
                key={o.id}
                className={o.id === current.id ? s.selected : undefined}
                onClick={() => select(o.id)}
                title={shortAddress(o.originAddress)}
                subtitle={`${pickupText(o.pickupDistanceM)} · ${weightFa(o.declaredWeightKg)}`}
                trailing={<Money amount={fareOf(o)} size="sm" />}
              />
            ))}
          </div>
        ) : null}
      </>
    );
    footer = (
      <>
        {accept.isError ? (
          <p className={s.error} role="alert">
            {errorMessage(accept.error)}
          </p>
        ) : null}
        <Button size="lg" block loading={accept.isPending} icon={<CheckIcon size={24} />} onClick={() => accept.mutate(current.id)}>
          قبول سفارش
        </Button>
      </>
    );
  }

  return (
    <div className={s.radar}>
      <div className={s.radarMap}>
        <Map
          center={center ? [center.lat, center.lng] : TEHRAN}
          zoom={13}
          markers={markers}
          circle={circle}
          polyline={current ? route.data?.coords : undefined}
          fitPoints={fitPoints}
          insets={{ top: 72, bottom: sheetH }}
          onMarkerClick={(id) => offers.some((o) => o.id === id) && select(id)}
          maxFitZoom={16}
          showRouteChip={false}
          showLocate
          showTraffic
        />
      </div>

      <header className={s.radarTop}>
        <IconButton label="بازگشت" variant="float" onClick={() => router.push('/courier')}>
          <ArrowRightIcon size={24} />
        </IconButton>
        <button
          type="button"
          role="switch"
          aria-checked={online}
          className={`${s.pill} ${online ? s.on : ''}`}
          onClick={() => void setOnline(!online)}
          disabled={busy || (!online && !canGoOnline)}
        >
          <RadarIcon size={22} />
          {busy ? 'کمی صبر کنید…' : online ? 'آنلاین' : 'آفلاین'}
        </button>
        <IconButton label="محدوده و مسیر دلخواه" variant="float" onClick={() => setSettingsOpen(true)}>
          <SlidersIcon size={23} />
        </IconButton>
      </header>

      <section
        ref={sheetRef}
        className={`${s.sheet} ${snap === 'full' ? s.sheetFull : snap === 'peek' ? s.sheetPeek : ''}`}
        aria-label="سفارش‌های نزدیک"
      >
        <button
          type="button"
          className={s.grab}
          aria-label={snap === 'full' ? 'کوچک کردن' : 'بزرگ کردن'}
          aria-expanded={snap === 'full'}
          {...drag}
          onClick={() => setSnap((v) => (v === 'full' ? 'rest' : 'full'))}
        >
          <span aria-hidden="true" />
        </button>
        <div ref={bodyRef} className={s.sheetBody}>
          {locationBlocked && !active ? (
            <LocationNotice status={locationStatus} onRetry={() => void (online ? requestLocation() : setOnline(true))} />
          ) : null}
          {message && !message.startsWith('موقعیت دریافت نشد') ? (
            <p className={s.error} role="alert">
              {message}
            </p>
          ) : null}
          {body}
        </div>
        {footer ? <div className={s.sheetFoot}>{footer}</div> : null}
      </section>

      <RadarSettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        bias={myCoords}
        onSaved={(p) => {
          qc.setQueryData(['courier-preferences'], p);
          void qc.invalidateQueries({ queryKey: ['orders-available'] });
          setSelectedId(null);
          setSettingsOpen(false);
          toast.success('تنظیمات ذخیره شد');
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
  const [draft, setDraft] = useState<CourierPreferences | null>(null);
  const [picking, setPicking] = useState<'origin' | 'dest' | null>(null);
  const save = useMutation({ mutationFn: savePreferences, onSuccess: onSaved });

  useEffect(() => {
    if (open) return;
    setDraft(null);
    save.reset();
  }, [open]);

  const value = draft ?? prefs;
  const set = (patch: Partial<CourierPreferences>) => value && setDraft({ ...value, ...patch });

  return (
    <>
      <Sheet
        open={open && !picking}
        onClose={onClose}
        title="محدوده و مسیر دلخواه"
        footer={
          <Button size="lg" block disabled={!value} loading={save.isPending} onClick={() => value && save.mutate(value)}>
            ذخیره
          </Button>
        }
      >
        {!value ? (
          <SkeletonList rows={3} />
        ) : (
          <div className={s.settings}>
            <div>
              <div className={s.settingHead}>
                <span>شعاع دریافت سفارش</span>
                <span>{radiusLabel(value.radiusM)}</span>
              </div>
              <input
                type="range"
                className={s.range}
                min={MIN_RADIUS_M}
                max={MAX_RADIUS_M}
                step={500}
                value={value.radiusM}
                onChange={(e) => set({ radiusM: Number(e.target.value) })}
                aria-label="شعاع دریافت سفارش"
              />
              <ChipRow label="شعاع‌های آماده">
                {RADIUS_PRESETS_M.map((m) => (
                  <Chip key={m} selected={value.radiusM === m} onClick={() => set({ radiusM: m })}>
                    {radiusLabel(m)}
                  </Chip>
                ))}
              </ChipRow>
            </div>
            <PlacePref
              title="مبدأ منتخب"
              hint="خالی بماند یعنی دور موقعیت خودتان جستجو می‌شود."
              empty="موقعیت فعلی من"
              place={value.prefOrigin}
              onEdit={() => setPicking('origin')}
              onClear={() => set({ prefOrigin: null })}
            />
            <PlacePref
              title="مقصد منتخب"
              hint="سفارش‌هایی که به این حوالی می‌روند اول می‌آیند."
              empty="بدون مقصد منتخب"
              place={value.prefDest}
              onEdit={() => setPicking('dest')}
              onClear={() => set({ prefDest: null })}
            />
            {save.isError ? (
              <p className={s.error} role="alert">
                {errorMessage(save.error)}
              </p>
            ) : null}
          </div>
        )}
      </Sheet>
      {picking && value ? (
        <PlaceMapPicker
          key={picking}
          kind={picking}
          initial={picking === 'dest' ? value.prefDest : value.prefOrigin}
          bias={bias}
          onClose={() => setPicking(null)}
          onConfirm={(place) => {
            set(picking === 'dest' ? { prefDest: place } : { prefOrigin: place });
            setPicking(null);
          }}
        />
      ) : null}
    </>
  );
}

function PlacePref({
  title,
  hint,
  empty,
  place,
  onEdit,
  onClear,
}: {
  title: string;
  hint: string;
  empty: string;
  place: RadarPlace | null;
  onEdit: () => void;
  onClear: () => void;
}) {
  return (
    <div>
      <div className={s.settingHead}>{title}</div>
      <p className={s.note}>{hint}</p>
      <div className={s.place}>
        <Button variant="outline" block onClick={onEdit}>
          <span className={s.clip}>{faAddress(place?.label) || empty}</span>
        </Button>
        {place ? (
          <IconButton label={`حذف ${title}`} onClick={onClear}>
            <CloseIcon size={20} />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
