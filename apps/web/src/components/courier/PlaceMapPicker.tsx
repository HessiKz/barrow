'use client';

import { useState } from 'react';
import Map from '@/components/shared/MapView';
import { MapCenterPin } from '@/components/order/MapCenterPin';
import { PlaceSearchOverlay } from '@/components/shared/AddressSearch';
import { distanceMeters, rememberPlace, useReverseGeocode, type SearchResult } from '@/lib/maps/search';
import type { RadarPlace } from '@/lib/courier/radar';

const FALLBACK = { lat: 35.6892, lng: 51.389 };

/**
 * Full-screen map for a courier's preferred origin or destination.
 * Search only moves the pin; the point is saved when the pin is tapped.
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
  const start = initial ?? bias ?? FALLBACK;
  const [mapCenter, setMapCenter] = useState<[number, number]>([start.lat, start.lng]);
  const [zoom, setZoom] = useState(16);
  const [live, setLive] = useState({ lat: start.lat, lng: start.lng });
  const [moving, setMoving] = useState(false);
  const [searchPick, setSearchPick] = useState<SearchResult | null>(
    initial ? { label: initial.label, address: '', lat: initial.lat, lng: initial.lng } : null,
  );
  const [searchOpen, setSearchOpen] = useState(false);

  const reverse = useReverseGeocode(live, !moving && !searchPick);
  const preview: SearchResult | null = searchPick
    ? searchPick
    : reverse.data?.label
      ? { ...reverse.data, lat: live.lat, lng: live.lng }
      : null;
  const resolving = moving || (!searchPick && reverse.isFetching);
  const noun = kind === 'dest' ? 'مقصد' : 'مبدأ';

  const confirm = () => {
    if (moving) return;
    const place: RadarPlace = {
      lat: live.lat,
      lng: live.lng,
      label: preview?.label || `${noun} روی نقشه`,
    };
    if (preview?.label) {
      rememberPlace({ label: preview.label, address: preview.address ?? '', lat: place.lat, lng: place.lng });
    }
    onConfirm(place);
  };

  return (
    <div className="bx-mpick" role="dialog" aria-modal="true" aria-label={`${noun} منتخب`}>
      <div className="bx-mpick-map">
        <Map
          center={mapCenter}
          zoom={zoom}
          picking
          onMoveStart={() => setMoving(true)}
          onMoveEnd={(lat, lng) => {
            setMoving(false);
            setLive({ lat, lng });
            setSearchPick((prev) => (prev && distanceMeters(prev, { lat, lng }) > 25 ? null : prev));
          }}
          onLocate={(lat, lng) => {
            setMapCenter([lat, lng]);
            setLive({ lat, lng });
            setSearchPick(null);
          }}
        />
        <MapCenterPin
          label={moving ? 'در حال جابه‌جایی…' : `تأیید ${noun}`}
          kind={kind}
          moving={moving}
          onConfirm={confirm}
        />
      </div>

      <header className="bx-mpick-top">
        <button type="button" className="bx-mpick-back" onClick={onClose} aria-label="بازگشت">
          ‹
        </button>
        <strong>{noun} منتخب را روی نقشه مشخص کنید</strong>
      </header>

      <div className="bx-mpick-sheet">
        <button
          type="button"
          className={`addr-row addr-search-trigger${resolving ? ' is-resolving' : ''}`}
          onClick={() => setSearchOpen(true)}
          aria-label={`جستجوی ${noun}`}
        >
          <span className={`addr-dot ${kind === 'origin' ? 'addr-dot-origin' : 'addr-dot-dest'}`} />
          <span className="addr-row-text">
            {resolving && !searchPick ? 'در حال یافتن آدرس…' : preview?.label || 'جستجوی مکان، خیابان یا محله'}
          </span>
        </button>
        <p className="bx-rset-hint">
          {searchPick
            ? 'پین روی مکان انتخابی رفت. برای ثبت، روی پین بزنید.'
            : 'نقشه را بکشید تا پین روی نقطه بنشیند، بعد روی پین بزنید.'}
        </p>
        <button type="button" className="bx-btn" disabled={moving} onClick={confirm}>
          {`ثبت ${noun} منتخب`}
        </button>
      </div>

      <PlaceSearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        bias={live}
        kind={kind}
        placeholder={`${noun} منتخب کجاست؟`}
        onPick={(r) => {
          setSearchPick(r);
          setZoom(16.5);
          setMapCenter([r.lat, r.lng]);
          setLive({ lat: r.lat, lng: r.lng });
        }}
      />
    </div>
  );
}
