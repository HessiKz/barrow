'use client';

import { BottomDock, type DockItem } from '@/components/layouts/BottomDock';
import { EarningsIcon, HistoryIcon, HomeIcon, RadarIcon, UserIcon } from '@/components/icons/NavIcons';
import { useMe } from '@/lib/auth/me';

export function CourierBottomNav() {
  const { data: me } = useMe();
  const items: DockItem[] = [
    { href: '/courier', label: 'خانه', icon: <HomeIcon />, match: (p) => p === '/courier' },
    {
      href: '/courier/history',
      label: 'تاریخچه سفارش‌ها',
      icon: <HistoryIcon />,
      match: (p) => p.startsWith('/courier/history') || p.startsWith('/courier/orders'),
    },
    {
      href: '/courier/radar',
      label: 'سفارش‌یاب',
      icon: <RadarIcon />,
      center: true,
      live: Boolean(me?.courier?.isOnline),
      match: (p) => p.startsWith('/courier/radar'),
    },
    { href: '/courier/earnings', label: 'درآمد', icon: <EarningsIcon />, match: (p) => p.startsWith('/courier/earnings') },
    {
      href: '/courier/profile',
      label: 'حساب',
      icon: <UserIcon />,
      match: (p) =>
        p.startsWith('/courier/profile') || p.startsWith('/courier/settings') || p.startsWith('/courier/vehicles'),
    },
  ];
  return <BottomDock items={items} ariaLabel="منوی سفیر" />;
}

export default CourierBottomNav;
