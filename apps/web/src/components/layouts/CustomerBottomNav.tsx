'use client';

import { BottomDock, type DockItem } from '@/components/layouts/BottomDock';
import { HomeIcon, PackageIcon, SendIcon, UserIcon } from '@/components/icons/NavIcons';

const items: DockItem[] = [
  { href: '/dashboard', label: 'خانه', icon: <HomeIcon />, match: (p) => p === '/' || p === '/dashboard' },
  { href: '/customer/orders', label: 'سفرها', icon: <PackageIcon />, match: (p) => p.startsWith('/customer/orders') },
  { href: '/order', label: 'ارسال بار', icon: <SendIcon />, center: true, match: (p) => p === '/order' },
  {
    href: '/customer/settings',
    label: 'حساب',
    icon: <UserIcon />,
    match: (p) =>
      p.startsWith('/customer/settings') ||
      p.startsWith('/customer/support') ||
      p.startsWith('/customer/notifications') ||
      p.startsWith('/customer/terms'),
  },
];

export function CustomerBottomNav() {
  return <BottomDock items={items} ariaLabel="منوی اصلی" />;
}

export default CustomerBottomNav;
