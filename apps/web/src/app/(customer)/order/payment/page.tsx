'use client';

import { useEffect } from 'react';
import { useRouter } from '@/lib/motion/navigation';

/** Payment is chosen on the live order, after a courier accepts. */
export default function PaymentPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/order/details');
  }, [router]);
  return null;
}
