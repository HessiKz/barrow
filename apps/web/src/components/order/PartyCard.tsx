'use client';

import { useState } from 'react';
import { toPersianDigits } from '@barrow/types';
import { courierTierLabel, type OrderCourierInfo, type OrderParty } from '@/lib/orders/contact';

export function PartyCard({
  title,
  party,
  extra,
}: {
  title: string;
  party?: OrderParty | OrderCourierInfo | null;
  extra?: string;
}) {
  const courier = party as OrderCourierInfo | undefined;
  const tier = courierTierLabel(courier?.tier);
  const rating =
    typeof courier?.rating === 'number' && Number.isFinite(courier.rating)
      ? toPersianDigits(courier.rating.toFixed(1))
      : '';
  const bits = [extra, tier, rating ? `امتیاز ${rating}` : ''].filter(Boolean);
  const initial = (party?.name || title).trim().slice(0, 1);
  const [broken, setBroken] = useState(false);
  const showPhoto = Boolean(party?.photo) && !broken;

  return (
    <div className="bx-party-card">
      <div className="bx-party-who">
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="bx-party-photo" src={party?.photo} alt="" onError={() => setBroken(true)} />
        ) : (
          <div className="bx-party-photo is-fallback" aria-hidden="true">{initial}</div>
        )}
        <div className="bx-party-copy">
          <div className="bx-party-kicker">{title}</div>
          <div className="bx-party-name">{party?.name || '—'}</div>
          {party?.phone ? <div className="bx-party-phone">{toPersianDigits(party.phone)}</div> : null}
          {bits.length ? <div className="bx-party-extra">{bits.join(' · ')}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function PackageCard({
  description,
  weightKg,
}: {
  description?: string;
  weightKg?: number;
}) {
  return (
    <div className="bx-party-card">
      <div className="bx-party-kicker">بسته</div>
      <div className="bx-party-name">{description?.trim() || 'بدون توضیح'}</div>
      {weightKg != null ? (
        <div className="bx-party-extra">{toPersianDigits(weightKg)} کیلوگرم</div>
      ) : null}
    </div>
  );
}
