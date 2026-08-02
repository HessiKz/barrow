'use client';

import { usePathname } from 'next/navigation';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { CustomerBottomNav } from '@/components/layouts/CustomerBottomNav';

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const orderFlow =
    path === '/order' ||
    path.startsWith('/order/') ||
    path.startsWith('/order/track');

  return (
    <QueryProvider>
      <main className={`customer-shell${orderFlow ? ' is-order-flow' : ''}`} dir="rtl">
        {children}
        {!orderFlow ? <CustomerBottomNav /> : null}
      </main>
    </QueryProvider>
  );
}
