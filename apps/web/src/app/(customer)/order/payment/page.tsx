'use client';

import { useEffect } from 'react';
import { RouteLoader } from '@/components/ui';
import { useRouter } from '@/lib/motion/navigation';
import { missingStepHref, useDraftReady, useOrderDraft } from '@/lib/store/order-draft';

/** Payment is chosen on the live order, after a courier accepts. Old links land here. */
export default function PaymentPage() {
  const router = useRouter();
  const ready = useDraftReady();

  useEffect(() => {
    if (!ready) return;
    const draft = useOrderDraft.getState();
    router.replace(
      draft.orderId ? `/order/placed?id=${draft.orderId}` : (missingStepHref(draft) ?? '/order/details'),
    );
  }, [ready, router]);

  return <RouteLoader />;
}
