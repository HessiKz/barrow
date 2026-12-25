'use client';

import { BottomDock, type DockItem } from '@/components/layouts/BottomDock';
import {
  EarningsFillIcon,
  EarningsIcon,
  HistoryFillIcon,
  HistoryIcon,
  HomeFillIcon,
  HomeIcon,
  RadarIcon,
  UserFillIcon,
  UserIcon,
} from '@/components/icons/v2';
import { useMe } from '@/lib/auth/me';

export function CourierBottomNav() {
  const { data: me } = useMe();
  const items: DockItem[] = [
    { href: '/courier', label: 'خانه', icon: <HomeIcon size={26} />, activeIcon: <HomeFillIcon size={26} />, match: (p) => p === '/courier' },
    {
      href: '/courier/history',
      label: 'سفارش‌ها',
      icon: <HistoryIcon size={26} />, activeIcon: <HistoryFillIcon size={26} />,
      match: (p) => p.startsWith('/courier/history') || p.startsWith('/courier/orders'),
    },
    {
      href: '/courier/radar',
      label: 'سفارش‌یاب',
      icon: <RadarIcon size={30} />,
      center: true,
      live: Boolean(me?.courier?.isOnline),
      match: (p) => p.startsWith('/courier/radar'),
    },
    { href: '/courier/earnings', label: 'درآمد', icon: <EarningsIcon size={26} />, activeIcon: <EarningsFillIcon size={26} />, match: (p) => p.startsWith('/courier/earnings') },
    {
      href: '/courier/profile',
      label: 'حساب',
      icon: <UserIcon size={26} />, activeIcon: <UserFillIcon size={26} />,
      match: (p) =>
        p.startsWith('/courier/profile') || p.startsWith('/courier/settings') || p.startsWith('/courier/vehicles'),
    },
  ];
  return <BottomDock items={items} ariaLabel="منوی سفیر" />;
}

export default CourierBottomNav;
