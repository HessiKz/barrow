'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { SearchIcon } from '@/components/icons/v2';
import Map, { type MapCameraCommand, type MapController } from '@/components/shared/MapView';
import { MapCenterPin } from '@/components/order/MapCenterPin';
import { PlaceSearchOverlay } from '@/components/shared/AddressSearch';
import { Button, PageHeader } from '@/components/ui';
import { faAddress } from '@/lib/format/address';
import {
  distanceMeters,
  rememberPlace,
  reverseGeocodeKey,
  sameGeocodeCell,
  useReverseGeocode,
  type SearchResult,
} from '@/lib/maps/search';
import { useModal } from '@/lib/ui/use-modal';
import type { RadarPlace } from '@/lib/courier/radar';
import s from './live/live.module.css';

const FALLBACK = { lat: 35.6892, lng: 51.389 };
const GEOCODE_DEBOUNCE_MS = 250;
const CONFIRM_GEOCODE_TIMEOUT_MS = 1500;

/**
 * Full-screen map for a courier's preferred origin or destination.
 * Search only moves the pin; the point is saved when the courier confirms.
 */
export function PlaceMapPicker({
  kind,
  initial,
  bias,
  onClose,
  onConfirm,
}: {
  kind: 'origin' | 'dest';
  initial: RadarPlace | null;
  bias: { lat: number; lng: number } | null;
  onClose: () => void;
  onConfirm: (place: RadarPlace) => void;
}) {
  const qc = useQueryClient();
  const start = initial ?? bias ?? FALLBACK;
  const [initialCenter] = useState<[number, number]>(() => [start.lat, start.lng]);
  const [cameraCommand, setCameraCommand] = useState<MapCameraCommand | null>(null);
  const cmdSeq = useRef(0);
  const [live, setLive] = useState({ lat: start.lat, lng: start.lng });
  const [geocodePoint, setGeocodePoint] = useState({ lat: start.lat, lng: start.lng });
  const [searchPick, setSearchPick] = useState<SearchResult | null>(
    initial ? { label: faAddress(initial.label), address: '', lat: initial.lat, lng: initial.lng } : null,
  );
  const [searchOpen, setSearchOpen] = useState(false);

  const ref = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const mapControllerRef = useRef<MapController | null>(null);
  const movingRef = useRef(false);
  const suppressMoveEndRef = useRef(false);
  const geocodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPointRef = useRef<{ lat: number; lng: number } | null>(null);
  const flightTargetRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastPreviewRef = useRef<SearchResult | null>(searchPick);

  const [confirming, setConfirming] = useState<{ lat: number; lng: number } | null>(null);
  const confirmingRef = useRef<{ lat: number; lng: number } | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useModal(ref, true, onClose);

  const clearConfirming = useCallback(() => {
    if (confirmTimerRef.current) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    confirmingRef.current = null;
    setConfirming(null);
  }, []);

  useEffect(
    () => () => {
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    },
    [],
  );

  const setPinLifted = useCallback((lifted: boolean) => {
    movingRef.current = lifted;
    if (pinRef.current) pinRef.current.dataset.lifted = lifted ? 'true' : 'false';
    if (ref.current) ref.current.dataset.moving = lifted ? 'true' : 'false';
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

  const onLocate = useCallback(
    (lat: number, lng: number) => {
      clearConfirming();
      if (geocodeTimerRef.current) {
        clearTimeout(geocodeTimerRef.current);
        geocodeTimerRef.current = null;
      }
      pendingPointRef.current = null;
      flightTargetRef.current = { lat, lng };
      const next = { lat, lng };
      setLive(next);
      setGeocodePoint(next);
      setSearchPick(null);
    },
    [clearConfirming],
  );

  const reverse = useReverseGeocode(geocodePoint, !searchPick);
  const geocodeMatchesLive = sameGeocodeCell(geocodePoint, live);
  const preview: SearchResult | null = searchPick
    ? searchPick
    : geocodeMatchesLive && reverse.data?.label
      ? { ...reverse.data, lat: live.lat, lng: live.lng }
      : null;
  if (preview) lastPreviewRef.current = preview;

  const reverseFailedForLive = !searchPick && geocodeMatchesLive && reverse.isError && !reverse.isFetching;
  const resolving = !searchPick && (!geocodeMatchesLive || reverse.isFetching);
  const shownPreview = reverseFailedForLive ? null : (preview ?? lastPreviewRef.current);
  const noun = kind === 'dest' ? 'مقصد' : 'مبدأ';

  const commitPlace = useCallback(
    (pt: { lat: number; lng: number }, label?: string | null, address?: string | null) => {
      clearConfirming();
      const cleanLabel = faAddress(label).trim();
      const cleanAddress = faAddress(address).trim();
      const place: RadarPlace = { lat: pt.lat, lng: pt.lng, label: cleanLabel || `${noun} روی نقشه` };
      if (cleanLabel) {
        rememberPlace({ label: cleanLabel, address: cleanAddress, lat: place.lat, lng: place.lng });
      }
      onConfirm(place);
    },
    [clearConfirming, noun, onConfirm],
  );

  useEffect(() => {
    if (!confirming) return;
    if (!sameGeocodeCell(geocodePoint, confirming)) return;
    if (reverse.isSuccess) {
      commitPlace(confirming, reverse.data?.label, reverse.data?.address);
    } else if (reverse.isError && !reverse.isFetching) {
      commitPlace(confirming, null, '');
    }
  }, [confirming, geocodePoint, reverse.isSuccess, reverse.isError, reverse.isFetching, reverse.data, commitPlace]);

  const confirm = () => {
    if (confirmingRef.current) return;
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

    if (matchedPick) {
      commitPlace(pt, matchedPick.label, matchedPick.address);
      return;
    }

    const cached = qc.getQueryState<SearchResult>(reverseGeocodeKey(pt));
    if (cached?.status === 'success' && cached.data) {
      commitPlace(pt, cached.data.label, cached.data.address);
      return;
    }
    if (cached?.status === 'error' && cached.fetchStatus !== 'fetching') {
      commitPlace(pt, null, '');
      return;
    }

    confirmingRef.current = pt;
    setConfirming(pt);
    confirmTimerRef.current = setTimeout(() => {
      if (confirmingRef.current !== pt) return;
      commitPlace(pt, null, '');
    }, CONFIRM_GEOCODE_TIMEOUT_MS);
  };

  return createPortal(
    <div
      ref={ref}
      tabIndex={-1}
      className={s.picker}
      data-moving="false"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`${noun} منتخب`}
    >
      <PageHeader title={`${noun} منتخب`} onBack={onClose} />
      <div className={s.pickerMap}>
        <Map
          center={initialCenter}
          cameraCommand={cameraCommand}
          controllerRef={mapControllerRef}
          zoom={16}
          picking
          showTraffic
          onMoveStart={onMoveStart}
          onMoveEnd={onMoveEnd}
          onLocate={onLocate}
        />
        <MapCenterPin pinRef={pinRef} label={`${noun} اینجاست`} kind={kind} />
      </div>
      <div className={s.pickerFoot}>
        <button type="button" className={s.search} onClick={() => setSearchOpen(true)}>
          <SearchIcon size={18} />
          <span
            className={s.pickAddr}
            style={resolving && shownPreview ? { opacity: 0.45, transition: 'opacity 140ms ease-out' } : undefined}
          >
            <b>{faAddress(shownPreview?.label) || (resolving ? 'در حال یافتن آدرس…' : 'جستجوی مکان، خیابان یا محله')}</b>
            <small>{faAddress(shownPreview?.address) || '\u00A0'}</small>
          </span>
        </button>
        <p className={s.note}>نقشه را بکشید تا نشانگر روی نقطهٔ دلخواه بنشیند.</p>
        <Button size="lg" block loading={Boolean(confirming)} onClick={confirm}>
          {`ثبت ${noun} منتخب`}
        </Button>
      </div>
      <PlaceSearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        bias={live}
        kind={kind}
        placeholder={`${noun} منتخب کجاست؟`}
        onPick={(r) => {
          clearConfirming();
          if (geocodeTimerRef.current) {
            clearTimeout(geocodeTimerRef.current);
            geocodeTimerRef.current = null;
          }
          pendingPointRef.current = null;
          const normalized: SearchResult = { ...r, label: faAddress(r.label), address: faAddress(r.address) };
          setSearchPick(normalized);
          lastPreviewRef.current = normalized;
          flightTargetRef.current = { lat: normalized.lat, lng: normalized.lng };
          cmdSeq.current += 1;
          setCameraCommand({ id: cmdSeq.current, center: [normalized.lat, normalized.lng], zoom: 16.5 });
          const next = { lat: normalized.lat, lng: normalized.lng };
          setLive(next);
          setGeocodePoint(next);
        }}
      />
    </div>,
    document.body,
  );
}
