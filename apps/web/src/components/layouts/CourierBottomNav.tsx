'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  {
    href: '/courier',
    label: 'خانه',
    match: (p: string) => p === '/courier',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    ),
  },
  {
    href: '/courier/orders',
    label: 'سفارش‌ها',
    match: (p: string) => p.startsWith('/courier/orders'),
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
    href: '/courier/history',
    label: 'سابقه',
    match: (p: string) => p.startsWith('/courier/history'),
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    ),
  },
  {
    href: '/courier/earnings',
    label: 'درآمد',
    match: (p: string) => p.startsWith('/courier/earnings'),
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="6" width="18" height="13" rx="2" />
        <path d="M3 10h18" />
      </svg>
    ),
  },
  {
    href: '/courier/profile',
    label: 'حساب',
    match: (p: string) => p.startsWith('/courier/profile') || p.startsWith('/courier/settings'),
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" />
      </svg>
    ),
  },
];

export function CourierBottomNav() {
  const path = usePathname();
  return (
    <nav className="bx-tabbar" aria-label="منوی سفیر">
      {items.map((item) => {
        const active = item.match(path);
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

export default CourierBottomNav;
