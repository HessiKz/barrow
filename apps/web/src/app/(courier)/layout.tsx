'use client';

import { usePathname } from 'next/navigation';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { CourierBottomNav } from '@/components/layouts/CourierBottomNav';
import { CourierPresence } from '@/components/geo/CourierPresence';

export default function CourierLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // Hide tab bar on focused flows so action buttons (e.g. تأیید دریافت) stay fully visible.
  const hideNav =
    path.startsWith('/courier/register') ||
    path.startsWith('/courier/kyc') ||
    path.startsWith('/courier/radar') ||
    /^\/courier\/orders\/[^/]+/.test(path);

  return (
    <QueryProvider>
      <CourierPresence />
      <main className="courier-shell" dir="rtl">
        {children}
        {!hideNav ? <CourierBottomNav /> : null}
      </main>
    </QueryProvider>
  );
}
