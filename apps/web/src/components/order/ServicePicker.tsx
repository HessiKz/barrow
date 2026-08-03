'use client';

import { GariIcon, DollyIcon, WalkIcon } from '@/components/icons/TierIcon';
import type { Tier } from '@/lib/store/order-draft';
import { formatToman } from '@barrow/types';

const SERVICES: Array<{
  key: Tier;
  label: string;
  hint: string;
  Icon: typeof GariIcon;
}> = [
  { key: 'four_wheel', label: 'گاری', hint: 'بار بزرگ‌تر', Icon: GariIcon },
  { key: 'two_wheel', label: 'دوچرخه', hint: 'متوسط', Icon: DollyIcon },
  { key: 'on_foot', label: 'پیاده', hint: 'سبک و سریع', Icon: WalkIcon },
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
  return (
    <div className="service-picker" role="listbox" aria-label="نوع سرویس">
      {SERVICES.map(({ key, label, hint, Icon }) => {
        const active = value === key;
        const price = prices?.[key];
        return (
          <button
            key={key}
            type="button"
            role="option"
            aria-selected={active}
            className={`service-option${active ? ' is-active' : ''}`}
            onClick={() => onChange(key)}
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
