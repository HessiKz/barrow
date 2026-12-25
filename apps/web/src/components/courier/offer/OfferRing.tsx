'use client';

import { cn } from '@/lib/utils';
import { RING_C, RING_GAP, RING_R, faDigits, ringArc } from '@/lib/courier/offer';
import s from './offer.module.css';

/** The open ring of the logo with the seconds left in it. The gap grows as time runs out. */
export function OfferRing({ left, total, secs, beat }: { left: number; total: number; secs: number; beat: boolean }) {
  const arc = ringArc(left, total);
  const track = `${(RING_C * (1 - RING_GAP)).toFixed(1)} ${RING_C.toFixed(1)}`;
  return (
    <span className={s.ring} aria-hidden="true">
      <svg viewBox="0 0 92 92" width="92" height="92" className={s.ringSvg} fill="none" strokeWidth="13">
        <circle cx="46" cy="46" r={RING_R} stroke="#fff" opacity=".38" strokeDasharray={track} transform="rotate(245 46 46)" />
        <circle cx="46" cy="46" r={RING_R} stroke="#0B2B45" strokeDasharray={`${arc.toFixed(1)} ${RING_C.toFixed(1)}`} transform="rotate(245 46 46)" />
      </svg>
      {/* Keyed by the second: the beat plays once per second in the last five seconds. */}
      <b key={secs} className={cn(s.ringNum, beat && s.beat)}>
        {faDigits(secs)}
      </b>
    </span>
  );
}
