'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Package, History, Wallet, User } from 'lucide-react';

const items = [
  { href: '/courier/orders', label: 'سفارش‌ها', icon: Package },
  { href: '/courier/trips', label: 'سابقه', icon: History },
  { href: '/courier/earnings', label: 'درآمد', icon: Wallet },
  { href: '/courier/settings', label: 'پروفایل', icon: User },
];

export function CourierBottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 flex h-16 bg-cream-100 border-t border-cream-300 md:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = path === href || path.startsWith(href + '/');
        return (
          <Link
            key={href}
            href={href}
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-xs ${
              active ? 'text-accent-600' : 'text-ink-500'
            }`}
          >
            <Icon size={22} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export default CourierBottomNav;
