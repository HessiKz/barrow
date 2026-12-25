import { cn } from '@/lib/utils';

/** The open ring, then a check, drawn once in 600ms. `onField` for use on the sky. */
export function SuccessCheck({
  size = 96,
  label = 'انجام شد',
  onField,
  className,
}: {
  size?: number;
  label?: string;
  onField?: boolean;
  className?: string;
}) {
  return (
    <svg
      className={cn('ui-check', onField && 'is-on-field', className)}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={label}
    >
      <path className="ring" d="M41.4 20.12A44 44 0 1 1 20.12 41.4" pathLength="1" />
      <path className="tick" d="M40 61 55 76 84 43" pathLength="1" />
    </svg>
  );
}
