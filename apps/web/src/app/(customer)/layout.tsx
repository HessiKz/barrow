'use client';

import { usePathname } from 'next/navigation';
import { CustomerBottomNav } from '@/components/layouts/CustomerBottomNav';
import { ConnectionNotice } from '@/components/layouts/ConnectionNotice';
import '@/styles/customer.css';

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // Full-screen map flow: no dock.
  const orderFlow = path === '/order' || path.startsWith('/order/');
  // A ticket thread has its own composer at the bottom edge: no dock. The new-ticket page keeps it.
  const threadFlow = /^\/customer\/support\/[^/]+$/.test(path) && !path.endsWith('/new');
  // Sign-up is a required step, like the order flow: no dock until the account exists.
  const registerFlow = path === '/register';
  const noDock = orderFlow || threadFlow || registerFlow;

  return (
    <main className={`customer-shell${orderFlow ? ' is-order-flow' : noDock ? '' : ' has-dock'}`} dir="rtl">
      <ConnectionNotice />
      {children}
      {!noDock ? <CustomerBottomNav /> : null}
    </main>
  );
}
