'use client';

import { useState } from 'react';
import { toPersianDigits } from '@barrow/types';
import { courierTierLabel, type OrderCourierInfo, type OrderParty } from '@/lib/orders/contact';
import styles from './order.module.css';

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
  const bits = [extra, tier].filter(Boolean);
  const initial = (party?.name || title).trim().slice(0, 1);
  const [broken, setBroken] = useState(false);
  const showPhoto = Boolean(party?.photo) && !broken;

  return (
    <div className={styles.party}>
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.partyPhoto} src={party?.photo} alt="" onError={() => setBroken(true)} />
      ) : (
        <div className={`${styles.partyPhoto} ${styles.partyInitial}`} aria-hidden="true">
          {initial}
        </div>
      )}
      <div className={styles.partyCopy}>
        <div className={styles.kicker}>{title}</div>
        <div className={styles.name}>{party?.name || '—'}</div>
        {party?.phone ? <div className={styles.meta}>{toPersianDigits(party.phone)}</div> : null}
        {bits.length ? <div className={styles.kicker}>{bits.join(' · ')}</div> : null}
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
    <div className={styles.partyCopy}>
      <div className={styles.kicker}>بسته</div>
      <div className={styles.name}>{description?.trim() || 'بدون توضیح'}</div>
      {weightKg != null ? <div className={styles.kicker}>{toPersianDigits(weightKg)} کیلوگرم</div> : null}
    </div>
  );
}
