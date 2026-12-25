'use client';

import { useEffect, useState } from 'react';
import { buttonClass } from '@/components/ui';
import { NavigationIcon } from '@/components/icons/v2';
import { baladPlaceUrl } from '@/lib/maps/nav-links';
import s from './live/live.module.css';

type Device = 'android' | 'ios' | 'other';

const osmUrl = (lat: number, lng: number) => `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`;

/**
 * Hands the point to a navigation app. The first button opens the phone's own
 * chooser; Balad and OpenStreetMap work when there is none.
 */
export function NavAppButtons({ lat, lng }: { lat: number; lng: number }) {
  const [device, setDevice] = useState<Device>('other');
  useEffect(() => {
    const ua = navigator.userAgent;
    setDevice(/Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : 'other');
  }, []);

  const native =
    device === 'android'
      ? `geo:${lat},${lng}?q=${lat},${lng}`
      : device === 'ios'
        ? `https://maps.apple.com/?daddr=${lat},${lng}`
        : null;
  const external = { target: '_blank', rel: 'noopener noreferrer', 'data-no-transition': 'true' } as const;

  return (
    <div className={s.stack}>
      {native ? (
        <a href={native} className={buttonClass({ variant: 'primary', block: true })} data-no-transition="true">
          <NavigationIcon size={20} />
          مسیریابی در گوشی
        </a>
      ) : null}
      <a href={baladPlaceUrl(lat, lng)} className={buttonClass({ variant: 'secondary', block: true })} {...external}>
        مسیر با بلد
      </a>
      <a href={osmUrl(lat, lng)} className={buttonClass({ variant: 'secondary', block: true })} {...external}>
        نقشهٔ OpenStreetMap
      </a>
    </div>
  );
}
