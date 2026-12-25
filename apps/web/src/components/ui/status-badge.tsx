import { Done } from '@/components/ui/surface';
import { statusOf, type StatusKind, type StatusTone } from '@/lib/status';
import { cn } from '@/lib/utils';

export type BadgeTone = StatusTone | 'ink' | 'white';

/** Slab-shaped tag. Only for a state that needs attention or a key fact. amber = load or cash due. */
export function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: React.ReactNode; className?: string }) {
  return <span className={cn('ui-badge', `ui-badge--${tone}`, className)}>{children}</span>;
}

/** Persian status for orders, payments, KYC, tickets, disputes. Finished ones are quiet green text. */
export function StatusBadge({ kind = 'order', status, className }: { kind?: StatusKind; status?: string | null; className?: string }) {
  const { label, tone } = statusOf(kind, status);
  if (tone === 'green') return <Done className={className}>{label}</Done>;
  return (
    <Badge tone={tone} className={className}>
      {label}
    </Badge>
  );
}
