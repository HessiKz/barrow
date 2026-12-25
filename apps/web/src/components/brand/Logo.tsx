import { LOGO_PATH } from '@/components/icons/vehicles/art';
import { cn } from '@/lib/utils';

interface LogoProps {
  /** Width and height of the square the mark sits in. */
  size?: number;
  className?: string;
  /** ink: navy mark, white, sky (on night), current: currentColor. */
  variant?: 'ink' | 'white' | 'sky' | 'current';
  /** White rounded square behind the mark. */
  tile?: boolean;
}

const FILL = { ink: 'var(--ink)', white: '#FFFFFF', sky: 'var(--sky)', current: 'currentColor' } as const;

/** The logo mark alone, as a vector. Its box is 318 x 284 units. */
export function LogoMark({ height = 30, className, title }: { height?: number; className?: string; title?: string }) {
  return (
    <svg
      viewBox="97 113 318 284"
      height={height}
      width={(height * 318) / 284}
      className={className}
      fill="currentColor"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path d={LOGO_PATH} />
    </svg>
  );
}

export function Logo({ size = 32, className, variant = 'ink', tile = false }: LogoProps) {
  const inner = Math.round(size * (tile ? 0.66 : 0.9));
  return (
    <span
      className={cn('bx-logo', tile && 'bx-logo-tile', className)}
      style={{ width: size, height: size, color: FILL[variant] }}
    >
      <LogoMark height={inner} title="بارو" />
    </span>
  );
}

export default Logo;
