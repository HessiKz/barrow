'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, PlusCircle, History, Wallet, User } from 'lucide-react';

const items = [
  { href: '/dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { href: '/order', label: 'سفارش', icon: PlusCircle },
  { href: '/customer/orders', label: 'سابقه', icon: History },
  { href: '/customer/wallet', label: 'کیف پول', icon: Wallet },
  { href: '/customer/settings', label: 'پروفایل', icon: User },
];

export function CustomerBottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 flex h-16 bg-cream-50/90 backdrop-blur-xl border-t border-cream-200" style={{ maxWidth: 420, margin: '0 auto' }}>
      {items.map(({ href, label, icon: Icon }) => {
        const active = path === href || path.startsWith(href + '/');
        return (
          <Link
            key={href}
            href={href}
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-xs transition-colors ${
              active ? 'text-accent-600' : 'text-ink-300'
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

export default CustomerBottomNav;
