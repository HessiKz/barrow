import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** بارنامه: one notched ticket for order detail and payment summary. Each BillSection is a tear-off part. */
export function Bill({ children, className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('ui-bill', className)} {...props}>
      {children}
    </div>
  );
}

export function BillSection({ children, className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section className={className} {...props}>
      {children}
    </section>
  );
}

/** Label and value lines inside a BillSection. Items without a value are left out. */
export function BillList({ items }: { items: Array<{ label: ReactNode; value: ReactNode } | null | false> }) {
  return (
    <dl className="ui-dl">
      {items.map((it, i) =>
        it && it.value !== null && it.value !== undefined && it.value !== '' ? (
          <div key={i}>
            <dt>{it.label}</dt>
            <dd>{it.value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

/** The total line: title and note on the right, amount on the left. */
export function BillTotal({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="ui-bill-total">
      <span>
        <b>{title}</b>
        {note ? <span className="ui-row-sub">{note}</span> : null}
      </span>
      {children}
    </div>
  );
}
