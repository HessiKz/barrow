import type { ReactNode } from 'react';

/**
 * Duotone line icons for the bottom docks. `.ic-fill` layers stay invisible
 * until the tab is active, so the icon "fills in" on selection.
 */
function Svg({ children, size = 24 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function HomeIcon() {
  return (
    <Svg>
      <path className="ic-fill" d="M5 10.2 12 4.5l7 5.7V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19z" />
      <path d="M3.5 11.2 12 4.2l8.5 7" />
      <path d="M5.5 9.8V19a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.8" />
      <path d="M10 20.5v-5a2 2 0 0 1 4 0v5" />
    </Svg>
  );
}

export function HistoryIcon() {
  return (
    <Svg>
      <path className="ic-fill" d="M6 4.5h9.5L19 8v11.5A1.5 1.5 0 0 1 17.5 21h-11A1.5 1.5 0 0 1 5 19.5V6a1.5 1.5 0 0 1 1-1.5z" />
      <path d="M15 3.5H6.5A1.5 1.5 0 0 0 5 5v14.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V7.5z" />
      <path d="M15 3.5v4h4" />
      <circle cx="12" cy="14" r="3.6" />
      <path d="M12 12.4V14l1.1.8" />
    </Svg>
  );
}

export function RadarIcon({ size = 26 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="8.5" opacity="0.45" />
      <circle cx="12" cy="12" r="4.8" opacity="0.75" />
      <path d="M12 12 18 6" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="16.6" cy="15.4" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function WalletIcon() {
  return (
    <Svg>
      <path className="ic-fill" d="M4 8h15a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 20H5.5A1.5 1.5 0 0 1 4 18.5z" />
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H16v3" />
      <path d="M4 7.5v11A1.5 1.5 0 0 0 5.5 20H19a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 19 8H6.5A2.5 2.5 0 0 1 4 7.5" />
      <path d="M20.5 12h-3.2a2 2 0 0 0 0 4h3.2" />
      <circle cx="17.4" cy="14" r="0.5" fill="currentColor" />
    </Svg>
  );
}

export function EarningsIcon() {
  return (
    <Svg>
      <path className="ic-fill" d="M4 19.5h16V8l-5 5-3.5-3.5L4 16z" />
      <path d="M4 19.5h16" />
      <path d="m4 15.5 7.5-6.5 3.5 3.5 5-5" />
      <path d="M16 7.5h4v4" />
    </Svg>
  );
}

export function UserIcon() {
  return (
    <Svg>
      <circle className="ic-fill" cx="12" cy="8.5" r="3.8" />
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20.5c.8-3.6 3.8-6 7.5-6s6.7 2.4 7.5 6" />
    </Svg>
  );
}

export function PackageIcon() {
  return (
    <Svg>
      <path className="ic-fill" d="m12 3.5 8 4.2v8.6l-8 4.2-8-4.2V7.7z" />
      <path d="m12 3.5 8 4.2v8.6l-8 4.2-8-4.2V7.7z" />
      <path d="m4 7.7 8 4.3 8-4.3" />
      <path d="M12 12v8.5" />
      <path d="m8 5.6 8 4.3" />
    </Svg>
  );
}

export function SendIcon({ size = 26 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 5v14" strokeWidth="2.2" />
      <path d="M5 12h14" strokeWidth="2.2" />
    </Svg>
  );
}

export function ShieldIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 3 5 6v5.5c0 4.3 3 7.9 7 9.5 4-1.6 7-5.2 7-9.5V6z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </Svg>
  );
}

export function GarageIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3 20V9l9-5 9 5v11" />
      <path d="M7 20v-7h10v7" />
      <path d="M7 16h10" />
    </Svg>
  );
}
