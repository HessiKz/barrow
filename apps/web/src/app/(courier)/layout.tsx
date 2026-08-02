'use client';

import { usePathname } from 'next/navigation';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { CourierBottomNav } from '@/components/layouts/CourierBottomNav';

export default function CourierLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const hideNav = path.startsWith('/courier/register') || path.startsWith('/courier/kyc');

  return (
    <QueryProvider>
      <main className="courier-shell" dir="rtl">
        {children}
        {!hideNav ? <CourierBottomNav /> : null}
      </main>
    </QueryProvider>
  );
}
