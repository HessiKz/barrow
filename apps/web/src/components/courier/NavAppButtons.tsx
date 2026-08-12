'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  baladPlaceUrl,
  neshanNavigateUrl,
  vehicleForTier,
  type NavVehicle,
} from '@/lib/maps/nav-links';

gsap.registerPlugin(useGSAP);

type NavAppButtonsProps = {
  lat: number;
  lng: number;
  tier?: string | null;
  vehicle?: NavVehicle;
  className?: string;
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

  return (
    <div className={`bx-nav-apps${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}>
      <a href={neshan} target="_blank" rel="noopener noreferrer" className="bx-nav-app bx-nav-app--primary" data-no-transition="true">
        نشان
      </a>
      <a href={balad} target="_blank" rel="noopener noreferrer" className="bx-nav-app bx-nav-app--ghost" data-no-transition="true">
        بلد
      </a>
    </div>
  );
}

export function LocationNavRow({
  title,
  address,
  lat,
  lng,
  tier,
  emphasized = false,
  index = 0,
}: {
  title: string;
  address: string;
  lat: number;
  lng: number;
  tier?: string | null;
  emphasized?: boolean;
  index?: number;
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const panel = panelRef.current;
      if (!panel) return;
      if (open) {
        gsap.set(panel, { height: 'auto', overflow: 'hidden' });
        const h = panel.offsetHeight;
        gsap.fromTo(
          panel,
          { height: 0, opacity: 0, y: -4 },
          { height: h, opacity: 1, y: 0, duration: 0.32, ease: 'power2.out', clearProps: 'height' },
        );
      } else {
        gsap.to(panel, { height: 0, opacity: 0, y: -4, duration: 0.22, ease: 'power1.in', overwrite: 'auto' });
      }
    },
    { scope: rootRef, dependencies: [open] },
  );

  return (
    <div
      ref={rootRef}
      className={`bx-stop-card${emphasized ? ' is-emphasized' : ''}${open ? ' is-open' : ''}`}
      data-stop-index={index}
    >
      <div className="bx-stop-card-main">
        <div className="bx-stop-card-copy">
          <div className="bx-stop-card-kicker">{title}</div>
          <div className="bx-stop-card-address">{address}</div>
        </div>
        <button
          type="button"
          className="bx-stop-card-action"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'بستن' : 'نمایش لوکیشن'}
        </button>
      </div>
      <div ref={panelRef} className="bx-stop-card-panel" style={{ height: 0, overflow: 'hidden', opacity: 0 }}>
        <NavAppButtons lat={lat} lng={lng} tier={tier} compact />
      </div>
    </div>
  );
}
