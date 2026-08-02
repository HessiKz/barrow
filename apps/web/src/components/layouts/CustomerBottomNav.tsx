'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  {
    href: '/dashboard',
    label: 'خانه',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 10v10h14V10" />
      </svg>
    ),
  },
  {
    href: '/customer/orders',
    label: 'سفرها',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7h13l3 4v6h-2" />
        <path d="M3 7v10h4" />
        <circle cx="7" cy="19" r="2" />
        <circle cx="17" cy="19" r="2" />
      </svg>
    ),
  },
  {
    href: '/order',
    label: 'ارسال',
    center: true,
    icon: (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M12 5v14M5 12h14" />
      </svg>
    ),
  },
  {
    href: '/customer/wallet',
    label: 'کیف پول',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="6" width="18" height="13" rx="2" />
        <path d="M3 10h18" />
        <path d="M16 14h2" />
      </svg>
    ),
  },
  {
    href: '/customer/settings',
    label: 'حساب',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" />
      </svg>
    ),
  },
];

export function CustomerBottomNav() {
  const path = usePathname();
  return (
    <nav className="bx-tabbar" aria-label="منوی اصلی">
      {items.map((item) => {
        const active =
          item.href === '/dashboard'
            ? path === '/dashboard'
            : path === item.href || path.startsWith(`${item.href}/`);
        if (item.center) {
          return (
            <Link key={item.href} href={item.href} className="bx-tab bx-tab-center" aria-label={item.label}>
              <span className="bx-fab">{item.icon}</span>
              <span className="bx-tab-label">{item.label}</span>
            </Link>
          );
        }
        return (
          <Link key={item.href} href={item.href} className={`bx-tab${active ? ' is-active' : ''}`}>
            <span className="bx-tab-icon">{item.icon}</span>
            <span className="bx-tab-label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export default CustomerBottomNav;
