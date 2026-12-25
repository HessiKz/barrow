import { toPersianDigits } from '@barrow/types';
import { cn } from '@/lib/utils';

export type SlabBar = { label: string; value: number; current?: boolean };

/** Bar chart with slab tops (weekly earnings). Items are drawn right to left. */
export function SlabBars({ items, label, format }: { items: SlabBar[]; label: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="ui-bars" aria-label={label} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it, i) => {
        const h = (it.value / max) * 100;
        return (
          <li key={i} className={cn(it.current && 'is-current', !it.value && 'is-zero', h > 10 && 'is-slab')}>
            <span className="ui-bar" style={{ height: `${Math.max(h, 4)}%` }} aria-hidden="true" />
            <small>{it.label}</small>
            <span className="sr-only">{format ? format(it.value) : toPersianDigits(it.value)}</span>
          </li>
        );
      })}
    </ul>
  );
}
