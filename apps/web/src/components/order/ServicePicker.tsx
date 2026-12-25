'use client';

import Link from 'next/link';
import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { formatNumber, Skeleton, VehicleIcon } from '@/components/ui';
import type { Tier } from '@/lib/store/order-draft';
import { cn } from '@/lib/utils';
import styles from './ServicePicker.module.css';

export const TIERS: ReadonlyArray<{ tier: Tier; label: string; hint: string }> = [
  { tier: 'on_foot', label: 'پیاده', hint: 'سبک' },
  { tier: 'two_wheel', label: 'دوچرخه', hint: 'سریع' },
  { tier: 'hand_cart', label: 'چرخ‌دستی', hint: 'متوسط' },
  { tier: 'four_wheel', label: 'گاری', hint: 'سنگین' },
];

export function tierInfo(tier?: string | null) {
  return TIERS.find((t) => t.tier === tier);
}

export type TierPrices = Partial<Record<Tier, number | null>>;

/**
 * Four vehicles on one road; the chosen one sits on a sky slab that slides to it.
 * - without `prices` (home): shortcuts, links when `href` is given so a tap works
 *   before hydration;
 * - with `prices`: a radio group. A missing key means still loading, null means
 *   no price for that vehicle.
 */
export function ServicePicker({
  value,
  onChange,
  prices,
  href,
}: {
  value?: Tier;
  onChange: (tier: Tier) => void;
  prices?: TierPrices;
  href?: (tier: Tier) => string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const radio = prices !== undefined;
  const at = TIERS.findIndex((t) => t.tier === value);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    // Right-to-left: the left arrow moves forward.
    const delta = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (index + delta + TIERS.length) % TIERS.length;
    refs.current[next]?.focus();
    if (radio) onChange(TIERS[next].tier);
  };

  return (
    <div
      className={styles.pick}
      role={radio ? 'radiogroup' : 'group'}
      aria-label="وسیلهٔ سفیر"
      style={{ '--i': at } as CSSProperties}
    >
      {at >= 0 ? <span className={styles.thumb} aria-hidden="true" /> : null}
      {TIERS.map(({ tier, label, hint }, index) => {
        const active = value === tier;
        const price = prices?.[tier];
        const art = (
          <>
            <VehicleIcon
              tier={tier}
              size={radio ? 54 : 50}
              tone={active ? 'sky' : 'white'}
              state={active ? 'selected' : 'idle'}
              transitionName={active ? 'vehicle' : undefined}
            />
            <b className={styles.label}>{label}</b>
          </>
        );
        const cls = cn(styles.item, active && styles.on);
        if (!radio && href) {
          return (
            <Link key={tier} href={href(tier)} data-tier={tier} className={cls} onClick={() => onChange(tier)}>
              {art}
              <small className={styles.sub}>{hint}</small>
            </Link>
          );
        }
        return (
          <button
            key={tier}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role={radio ? 'radio' : undefined}
            aria-checked={radio ? active : undefined}
            tabIndex={radio ? (active || (at < 0 && index === 0) ? 0 : -1) : 0}
            data-tier={tier}
            className={cls}
            onClick={() => onChange(tier)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {art}
            {radio ? (
              <small className={styles.sub}>
                {price === undefined ? <Skeleton width={48} /> : price === null ? '—' : formatNumber(price)}
              </small>
            ) : (
              <small className={styles.sub}>{hint}</small>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default ServicePicker;
