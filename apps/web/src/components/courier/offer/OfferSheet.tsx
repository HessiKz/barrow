'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { Badge, Button, Money, RouteLine, SkyField, VehicleIcon } from '@/components/ui';
import { CashIcon, CheckIcon } from '@/components/icons/v2';
import { fareOf, formatKm } from '@/lib/courier/orders';
import { courierPaymentLabel } from '@/lib/payments/labels';
import {
  faDigits,
  isLastFive,
  leftMs,
  offerLeadText,
  secondsLeft,
  type CourierOffer,
} from '@/lib/courier/offer';
import { OfferRing } from './OfferRing';
import s from './offer.module.css';

const TICK_MS = 100;
const FOCUSABLE = 'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])';

function paymentLine(offer: CourierOffer): string {
  const o = offer.order;
  if (o.paymentMethod === 'cash') {
    return o.paidBy === 'recipient' ? 'نقدی، از گیرنده' : 'نقدی، هنگام تحویل از فرستنده';
  }
  return courierPaymentLabel(o);
}

type Props = {
  offer: CourierOffer;
  leaving: boolean;
  busy: boolean;
  notice: string | null;
  onAccept: () => void;
  onRefuse: () => void;
  onExpire: () => void;
};

/**
 * The full-screen incoming offer. Time comes from `remainingMs` at the moment
 * the answer arrived (performance.now), never from the phone's clock.
 */
export function OfferSheet({ offer, leaving, busy, notice, onAccept, onRefuse, onExpire }: Props) {
  const titleId = useId();
  const leadId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);

  // The edge fade shows while the body has more below it.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const update = () => setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 2);
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [offer]);

  // A new answer (new object) restarts the count from its remainingMs.
  const [anchor, setAnchor] = useState(() => ({ offer, at: performance.now() }));
  if (anchor.offer !== offer) setAnchor({ offer, at: performance.now() });
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const left = leftMs(offer.remainingMs, anchor.at, Math.max(now, anchor.at));
  const secs = secondsLeft(left);
  const over = left <= 0;
  const canAct = !over && !busy && !leaving;

  useEffect(() => {
    if (over && !busy && !leaving) onExpire();
  }, [over, busy, leaving, onExpire]);

  // Focus moves into the dialog on open and back to where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    dialog.current?.focus({ preventScroll: true });
    try {
      navigator.vibrate?.([120, 60, 120]);
    } catch {
      // The phone does not allow it: nothing to do.
    }
    return () => {
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);

  // Screen readers hear the start and the 10-second mark, never each tick.
  const [live, setLive] = useState('');
  const initialSecs = useRef(secs);
  const startedAbove = useRef(secs > 10);
  const tenSaid = useRef(false);
  useEffect(() => {
    setLive(`پیشنهاد سفارش رسید. ${faDigits(initialSecs.current)} ثانیه وقت دارید.`);
  }, []);
  useEffect(() => {
    if (startedAbove.current && !tenSaid.current && secs <= 10 && secs > 0) {
      tenSaid.current = true;
      setLive(`${faDigits(10)} ثانیه مانده.`);
    }
  }, [secs]);

  // Keep Tab inside the dialog. Escape and the back gesture do nothing: they must not refuse.
  const trap = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialog.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const o = offer.order;
  const fare = fareOf(o);
  const walking = o.walkingDistanceM ? o.walkingDistanceM : null;

  return (
    <div className={`${s.overlay} ${leaving ? s.leaving : ''}`}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={leadId}
        tabIndex={-1}
        className={s.sheet}
        onKeyDown={trap}
      >
        <SkyField
          tone="day"
          shared={false}
          className={s.sky}
          title={<span id={titleId} className={s.titleText}>یک بار برای شما</span>}
          lead={<span id={leadId}>{offerLeadText(offer.etaSec, offer.onMyWay)}</span>}
          scene={<VehicleIcon tier={o.tier} size={124} tone="sky" rollIn />}
        >
          <OfferRing left={left} total={offer.totalMs} secs={secs} beat={isLastFive(secs)} />
        </SkyField>

        <div className={s.bodyWrap}>
        <div ref={bodyRef} className={s.body} data-testid="offer-body">
          <div className={s.rise}>
            <p className={s.label}>کرایه</p>
            <Money amount={fare} size="xl" />
            <div className={s.badges}>
              <Badge tone="ink">{formatKm(offer.distanceM)} تا مبدأ</Badge>
              {walking !== null ? <Badge tone="blue">مسیر {formatKm(walking)}</Badge> : null}
              {typeof o.declaredWeightKg === 'number' && o.declaredWeightKg > 0 ? (
                <Badge tone="amber">{faDigits(o.declaredWeightKg)} کیلو</Badge>
              ) : null}
            </div>
            <RouteLine origin={{ label: o.originAddress }} destination={{ label: o.destinationAddress }} />
            <p className={s.pay}>
              <CashIcon size={21} />
              <span>{paymentLine(offer)}</span>
            </p>
          </div>
        </div>
        <div className={cn(s.fade, more && s.fadeOn)} data-testid="offer-fade" aria-hidden="true" />
        </div>

        <div className={s.footer}>
          {notice ? (
            <p role="alert" className={s.notice}>
              {notice}
            </p>
          ) : null}
          <Button size="lg" block icon={<CheckIcon size={24} />} loading={busy} disabled={!canAct} onClick={onAccept}>
            قبول سفارش
          </Button>
          <div className={s.refuse}>
            <Button variant="ghost" disabled={busy || over || leaving} onClick={onRefuse}>
              رد کردن
            </Button>
          </div>
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {live}
      </p>
    </div>
  );
}
