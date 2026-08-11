'use client';

import {
  baladPlaceUrl,
  neshanNavigateUrl,
  vehicleForTier,
  type NavVehicle,
} from '@/lib/maps/nav-links';

type NavAppButtonsProps = {
  lat: number;
  lng: number;
  /** Optional label shown above the buttons */
  label?: string;
  tier?: string | null;
  vehicle?: NavVehicle;
  className?: string;
};

/**
 * Opens turn-by-turn to a coordinate in Neshan or Balad.
 * Neshan uses destination-only so routing starts from the courier's GPS.
 */
export function NavAppButtons({
  lat,
  lng,
  label,
  tier,
  vehicle,
  className,
}: NavAppButtonsProps) {
  const mode = vehicle ?? vehicleForTier(tier);
  const neshan = neshanNavigateUrl(lat, lng, mode);
  const balad = baladPlaceUrl(lat, lng);

  return (
    <div className={className} style={{ display: 'grid', gap: 8 }}>
      {label ? (
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-500)' }}>{label}</div>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <a
          href={neshan}
          target="_blank"
          rel="noopener noreferrer"
          className="bx-btn"
          data-no-transition="true"
          style={{ textAlign: 'center', textDecoration: 'none', padding: '12px 10px', fontSize: '0.85rem' }}
        >
          باز کردن در نشان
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
            padding: '12px 10px',
            fontSize: '0.85rem',
            background: 'var(--cream-50)',
            color: 'var(--ink-900)',
            border: '1px solid var(--accent-600)',
          }}
        >
          باز کردن در بلد
        </a>
      </div>
    </div>
  );
}
