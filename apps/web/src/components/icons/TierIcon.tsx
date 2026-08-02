import type { SVGProps } from 'react';

type IconProps = { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>;

function base({ size = 48, className, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    ...props,
  };
}

export function GariIcon({ size, className, ...props }: IconProps) {
  return (
    <svg {...base({ size, className, ...props })}>
      <path d="M3 8h13l3 4v5h-2" />
      <path d="M3 8v9h4" />
      <circle cx="7" cy="19" r="2" />
      <circle cx="17" cy="19" r="2" />
      <path d="M9 8V6h4v2" />
    </svg>
  );
}

export function DollyIcon({ size, className, ...props }: IconProps) {
  return (
    <svg {...base({ size, className, ...props })}>
      <circle cx="6" cy="17" r="3" />
      <circle cx="17" cy="17" r="3" />
      <path d="M6 17l5-9h6l3 9" />
      <path d="M11 8l-1 4h6" />
    </svg>
  );
}

export function WalkIcon({ size, className, ...props }: IconProps) {
  return (
    <svg {...base({ size, className, ...props })}>
      <circle cx="13" cy="4" r="1.6" />
      <path d="M13 7l-2 4 2 2v6" />
      <path d="M11 11l-3 2-2 4" />
      <path d="M13 13l3 1 2 4" />
    </svg>
  );
}

export type Tier = 'gari' | 'dolly' | 'walk';

export function TierIcon({ tier, ...props }: { tier: Tier } & IconProps) {
  if (tier === 'gari') return <GariIcon {...props} />;
  if (tier === 'dolly') return <DollyIcon {...props} />;
  return <WalkIcon {...props} />;
}

export default TierIcon;
