'use client';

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

  return (
    <div className="bx-party-card">
      <div className="bx-party-kicker">{title}</div>
      <div className="bx-party-name">{party?.name || '—'}</div>
      {party?.phone ? <div className="bx-party-phone">{toPersianDigits(party.phone)}</div> : null}
      {bits.length ? <div className="bx-party-extra">{bits.join(' · ')}</div> : null}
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
