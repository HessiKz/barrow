'use client';

import { useState } from 'react';
import {
  baladPlaceUrl,
  neshanNavigateUrl,
  vehicleForTier,
  type NavVehicle,
} from '@/lib/maps/nav-links';

type NavAppButtonsProps = {
  lat: number;
  lng: number;
  tier?: string | null;
  vehicle?: NavVehicle;
  className?: string;
  /** Smaller side-by-side links */
  compact?: boolean;
};

export function NavAppButtons({
  lat,
  lng,
  tier,
  vehicle,
  className,
  compact = false,
}: NavAppButtonsProps) {
  const mode = vehicle ?? vehicleForTier(tier);
  const neshan = neshanNavigateUrl(lat, lng, mode);
  const balad = baladPlaceUrl(lat, lng);
  const pad = compact ? '8px 10px' : '10px 10px';
  const size = compact ? '0.78rem' : '0.82rem';

  return (
    <div
      className={className}
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}
    >
      <a
        href={neshan}
        target="_blank"
        rel="noopener noreferrer"
        className="bx-btn"
        data-no-transition="true"
        style={{ textAlign: 'center', textDecoration: 'none', padding: pad, fontSize: size, minHeight: compact ? 40 : undefined, boxShadow: compact ? 'none' : undefined }}
      >
        نشان
      </a>
      <a
        href={balad}
        target="_blank"
        rel="noopener noreferrer"
        className="bx-btn"
        data-no-transition="true"
        style={{
          textAlign: 'center',
          textDecoration: 'none',
          padding: pad,
          fontSize: size,
          minHeight: compact ? 40 : undefined,
          boxShadow: compact ? 'none' : undefined,
          background: 'var(--cream-50)',
          color: 'var(--ink-900)',
          border: '1px solid var(--accent-600)',
        }}
      >
        بلد
      </a>
    </div>
  );
}

/** Address row with a “show location” toggle → Neshan / Balad. */
export function LocationNavRow({
  title,
  address,
  lat,
  lng,
  tier,
  emphasized = false,
}: {
  title: string;
  address: string;
  lat: number;
  lng: number;
  tier?: string | null;
  emphasized?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 12,
        border: emphasized
          ? '1.5px solid color-mix(in srgb, var(--accent-600) 45%, var(--cream-200))'
          : '1px solid var(--cream-200)',
        background: emphasized
          ? 'color-mix(in srgb, var(--accent-600) 6%, var(--cream-50))'
          : 'var(--cream-50)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              color: emphasized ? 'var(--accent-600)' : 'var(--ink-700)',
              marginBottom: 2,
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--ink-900)',
              lineHeight: 1.45,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {address}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{
            flexShrink: 0,
            border: '1px solid var(--accent-600)',
            background: open ? 'var(--accent-600)' : 'var(--cream-50)',
            color: open ? 'var(--cream-50)' : 'var(--accent-600)',
            borderRadius: 10,
            padding: '7px 10px',
            fontSize: '0.7rem',
            fontWeight: 800,
            fontFamily: 'inherit',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {open ? 'بستن' : 'نمایش لوکیشن'}
        </button>
      </div>
      {open ? (
        <div style={{ marginTop: 8 }}>
          <NavAppButtons lat={lat} lng={lng} tier={tier} compact />
        </div>
      ) : null}
    </div>
  );
}
