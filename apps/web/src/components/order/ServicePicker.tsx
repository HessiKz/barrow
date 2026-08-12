'use client';

import { useEffect, useState } from 'react';
import { GariIcon, HandCartIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';
import type { Tier } from '@/lib/store/order-draft';
import { formatToman } from '@barrow/types';

const SERVICES: Array<{
  id: 'gari' | 'hand_cart' | 'bike' | 'walk';
  tier: Tier;
  label: string;
  hint: string;
  Icon: typeof GariIcon;
}> = [
  { id: 'gari', tier: 'four_wheel', label: 'گاری', hint: 'بار بزرگ‌تر', Icon: GariIcon },
  { id: 'hand_cart', tier: 'hand_cart', label: 'چرخ‌دستی', hint: 'بار متوسط', Icon: HandCartIcon },
  { id: 'bike', tier: 'two_wheel', label: 'گاری دوچرخ', hint: 'متوسط', Icon: DollyIcon },
  { id: 'walk', tier: 'on_foot', label: 'پیاده', hint: 'سبک و سریع', Icon: WalkIcon },
];

export function ServicePicker({
  value,
  onChange,
  prices,
}: {
  value?: Tier;
  onChange: (tier: Tier) => void;
  prices?: Partial<Record<Tier, number | null>>;
}) {
  const defaultId = value === 'four_wheel' ? 'gari' : value === 'hand_cart' ? 'hand_cart' : value === 'two_wheel' ? 'bike' : 'walk';
  const [selectedId, setSelectedId] = useState<string>(defaultId);

  useEffect(() => {
    setSelectedId(value === 'four_wheel' ? 'gari' : value === 'hand_cart' ? 'hand_cart' : value === 'two_wheel' ? 'bike' : 'walk');
  }, [value]);

  return (
    <div className="service-picker" role="listbox" aria-label="نوع سرویس">
      {SERVICES.map(({ id, tier, label, hint, Icon }) => {
        const active = selectedId === id;
        const price = prices?.[tier];
        return (
          <button
            key={id}
            type="button"
            role="option"
            aria-selected={active}
            className={`service-option${active ? ' is-active' : ''}`}
            onClick={() => {
              setSelectedId(id);
              onChange(tier);
            }}
          >
            <span className="service-option-icon">
              <Icon size={28} />
            </span>
            <span className="service-option-meta">
              <span className="service-option-label">{label}</span>
              <span className="service-option-hint">{hint}</span>
            </span>
            <span className="service-option-price">
              {price != null ? formatToman(price) : '—'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default ServicePicker;
