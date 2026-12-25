'use client';

import { useEffect, useReducer, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui';
import { useMe } from '@/lib/auth/me';
import { COURIER_ORDERS_KEY, useCourierOrders } from '@/lib/courier/orders';
import { acceptErrorFa } from '@/lib/courier/active-order';
import {
  INITIAL_FLOW,
  acceptOutcome,
  offerFromResponse,
  reduceOffer,
  type CloseReason,
} from '@/lib/courier/offer';
import { isApiError } from '@/lib/http/api';
import { useRouter } from '@/lib/motion/navigation';
import { COURIER_OFFER_KEY, acceptOffer, declineOffer, useCourierOffer } from './api';
import { OfferSheet } from './OfferSheet';

const LEAVE_MS = 200;

const TOAST: Record<CloseReason, { text: string; tone: 'info' | 'error' } | null> = {
  refused: { text: 'رد شد. پیشنهاد بعدی می‌آید.', tone: 'info' },
  expired: { text: 'زمان این پیشنهاد تمام شد', tone: 'info' },
  cancelled: { text: 'این سفارش لغو شد', tone: 'info' },
  busy: { text: 'یک سفارش فعال دارید. اول همان را تمام کنید.', tone: 'error' },
  tier: { text: acceptErrorFa(409, 'tier_mismatch'), tone: 'error' },
  gone: { text: 'این سفارش دیگر برای شما نیست.', tone: 'info' },
  accepted: null,
};

/** Pages where the offer never shows: registration, identity check. */
function hiddenHere(path: string): boolean {
  return path.startsWith('/courier/register') || path.startsWith('/courier/kyc');
}

/**
 * The incoming offer over any courier page. It polls only while the courier is
 * online, has no active order and is not registering. Mounted once in the courier layout.
 */
export function CourierOffer() {
  const path = usePathname();
  const qc = useQueryClient();
  const router = useRouter();
  const { data: me } = useMe();
  const isCourier = Boolean(me?.courier);
  const online = Boolean(me?.courier?.isOnline);
  // Wait until the courier's orders are known: an active order must hide the offer before it is asked for.
  const orders = useCourierOrders({ enabled: isCourier && online && !hiddenHere(path) });
  const active = orders.active;
  const open = isCourier && online && !hiddenHere(path) && orders.data !== undefined && !active;

  const q = useCourierOffer(open);
  const [flow, dispatch] = useReducer(reduceOffer, INITIAL_FLOW);
  // The offer id whose accept is in flight: a second tap on it sends nothing.
  const busyFor = useRef<string | null>(null);

  useEffect(() => {
    dispatch({ type: 'gate', open });
  }, [open]);

  useEffect(() => {
    if (!open || q.data === undefined) return;
    // Dispatch switched off: the offer goes without saying the order was cancelled.
    if (q.data.mode !== 'on') dispatch({ type: 'gate', open: false });
    else dispatch({ type: 'poll', offer: offerFromResponse(q.data) });
  }, [q.data, open]);

  // Closes leave for 200 ms, then the next offer (if any) is shown.
  useEffect(() => {
    if (!flow.leaving) return;
    const id = window.setTimeout(() => dispatch({ type: 'leaveDone' }), LEAVE_MS);
    return () => window.clearTimeout(id);
  }, [flow.leaving]);

  useEffect(() => {
    const t = flow.last ? TOAST[flow.last.reason] : null;
    if (t) toast(t.text, { tone: t.tone });
  }, [flow.last]);

  const shown = flow.shown;

  const onAccept = async () => {
    if (!shown || busyFor.current === shown.id) return;
    const id = shown.id;
    busyFor.current = id;
    dispatch({ type: 'accept' });
    try {
      const res = await acceptOffer(id);
      dispatch({ type: 'close', reason: 'accepted' });
      void qc.invalidateQueries({ queryKey: COURIER_ORDERS_KEY });
      void qc.invalidateQueries({ queryKey: COURIER_OFFER_KEY });
      router.push(`/courier/orders/${encodeURIComponent(res.orderId)}`);
    } catch (e) {
      const outcome = acceptOutcome(isApiError(e) ? e : { status: 0 });
      if (outcome.kind === 'retry') {
        busyFor.current = null;
        dispatch({ type: 'acceptFailed', notice: outcome.notice });
      } else {
        dispatch({ type: 'close', reason: outcome.reason });
        void qc.invalidateQueries({ queryKey: COURIER_OFFER_KEY });
      }
    }
  };

  const onRefuse = () => {
    if (!shown || busyFor.current === shown.id) return;
    dispatch({ type: 'close', reason: 'refused' });
    void declineOffer(shown.id)
      .catch(() => undefined)
      .finally(() => void qc.invalidateQueries({ queryKey: COURIER_OFFER_KEY }));
  };

  const onExpire = () => dispatch({ type: 'close', reason: 'expired' });

  if (!shown) return null;
  return (
    <OfferSheet
      key={shown.id}
      offer={shown}
      leaving={flow.leaving}
      busy={flow.busy}
      notice={flow.notice}
      onAccept={onAccept}
      onRefuse={onRefuse}
      onExpire={onExpire}
    />
  );
}
