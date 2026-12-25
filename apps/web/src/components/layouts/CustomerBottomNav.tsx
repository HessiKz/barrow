'use client';

import { BottomDock, type DockItem } from '@/components/layouts/BottomDock';
import {
  HomeFillIcon,
  HomeIcon,
  PackageFillIcon,
  PackageIcon,
  PlusIcon,
  UserFillIcon,
  UserIcon,
  WalletFillIcon,
  WalletIcon,
} from '@/components/icons/v2';

const items: DockItem[] = [
  { href: '/dashboard', label: 'خانه', icon: <HomeIcon size={26} />, activeIcon: <HomeFillIcon size={26} />, match: (p) => p === '/' || p === '/dashboard' },
  { href: '/customer/orders', label: 'سفارش‌ها', icon: <PackageIcon size={26} />, activeIcon: <PackageFillIcon size={26} />, match: (p) => p.startsWith('/customer/orders') },
  { href: '/order', label: 'ارسال بار', icon: <PlusIcon size={30} />, center: true, match: (p) => p === '/order' },
  // The wallet page itself says that wallet payments are not available yet.
  { href: '/customer/wallet', label: 'کیف پول', icon: <WalletIcon size={26} />, activeIcon: <WalletFillIcon size={26} />, match: (p) => p.startsWith('/customer/wallet') },
  {
    href: '/customer/settings',
    label: 'حساب',
    icon: <UserIcon size={26} />, activeIcon: <UserFillIcon size={26} />,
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
