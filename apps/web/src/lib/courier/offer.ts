/**
 * The incoming offer for a courier: types, the polling rule, and the pure rules
 * of the screen (countdown, ring, errors, the offer flow). The network calls and
 * the query are in components/courier/offer/api.ts. This file imports no runtime
 * modules, so it is unit tested as is (offer.test.ts).
 */
import type { CourierOrder } from './orders';

export type DispatchMode = 'off' | 'shadow' | 'on';

export type CourierOffer = {
  id: string;
  order: CourierOrder;
  etaSec: number;
  etaSource: 'road' | 'estimate';
  distanceM: number;
  onMyWay: boolean;
  offeredAt: string;
  expiresAt: string;
  /** Time left when the server answered. Count from the answer, never from expiresAt. */
  remainingMs: number;
  totalMs: number;
};

export type OfferResponse = { mode: DispatchMode; offer: CourierOffer | null };

export type AcceptResponse = { status: string; orderId: string };

/** The offer in an answer, or null. */
export function offerFromResponse(data: OfferResponse | undefined): CourierOffer | null {
  return data?.offer ?? null;
}

/** Mode `on`: ask every 3 s. Off or shadow (or unknown, e.g. 404 or 500): every 60 s. */
export function offerPollMs(mode: DispatchMode | null | undefined): number {
  return mode === 'on' ? 3_000 : 60_000;
}

// ---- countdown -------------------------------------------------------------

/** Ring gap as in the mockup: 11.1 % of the circle stays open. */
export const RING_GAP = 0.111;
export const RING_R = 38;
export const RING_C = 2 * Math.PI * RING_R;

/**
 * Milliseconds left. `remainingMs` was true at `anchorAt`; `nowAt` is
 * performance.now() on the same monotonic clock. Never negative.
 */
export function leftMs(remainingMs: number, anchorAt: number, nowAt: number): number {
  const elapsed = Math.max(0, nowAt - anchorAt);
  return Math.max(0, Math.round(remainingMs - elapsed));
}

/** The number on the ring: whole seconds, rounded up, so the last second shows 1. */
export function secondsLeft(ms: number): number {
  return Math.max(0, Math.ceil(ms / 1000));
}

/** Length of the coloured arc. It shrinks as time runs out, and the gap grows. */
export function ringArc(left: number, total: number): number {
  if (total <= 0) return 0;
  const share = Math.min(1, Math.max(0, left / total));
  return RING_C * (1 - RING_GAP) * share;
}

/** The last five seconds: the number beats once a second. */
export function isLastFive(seconds: number): boolean {
  return seconds > 0 && seconds <= 5;
}

// ---- texts -----------------------------------------------------------------

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Persian digits for a whole number. */
export function faDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

/** "حدود N دقیقه تا مبدأ", minutes rounded up and at least 1; "، هم‌مسیر مقصد شما" when on the way. */
export function offerLeadText(etaSec: number, onMyWay: boolean): string {
  const minutes = Math.max(1, Math.ceil(Math.max(0, etaSec) / 60));
  const base = `حدود ${faDigits(minutes)} دقیقه تا مبدأ`;
  return onMyWay ? `${base}، هم‌مسیر مقصد شما` : base;
}

// ---- answers ---------------------------------------------------------------

/** Why an offer screen closes. */
export type CloseReason = 'refused' | 'accepted' | 'expired' | 'cancelled' | 'busy' | 'tier' | 'gone';

export type AcceptOutcome = { kind: 'close'; reason: CloseReason } | { kind: 'retry'; notice: string };

const RETRY_NETWORK = 'ارتباط با سرور برقرار نشد. اگر زمان مانده، دوباره تلاش کنید.';
const RETRY_OTHER = 'پذیرش انجام نشد. اگر زمان مانده، دوباره تلاش کنید.';

/** What a failed accept means. Network and server errors keep the screen; a final answer closes it. */
export function acceptOutcome(error: { status?: number; code?: string }): AcceptOutcome {
  const status = error.status ?? 0;
  if (status === 409) {
    if (error.code === 'offer_expired') return { kind: 'close', reason: 'expired' };
    if (error.code === 'offer_cancelled') return { kind: 'close', reason: 'cancelled' };
    if (error.code === 'courier_busy') return { kind: 'close', reason: 'busy' };
    if (error.code === 'tier_mismatch') return { kind: 'close', reason: 'tier' };
  }
  if (status === 404) return { kind: 'close', reason: 'gone' };
  if (status === 0 || status >= 500) return { kind: 'retry', notice: RETRY_NETWORK };
  return { kind: 'retry', notice: RETRY_OTHER };
}

// ---- the offer flow (pure state) -------------------------------------------

export type OfferFlow = {
  /** The offer on screen. Kept while it leaves, and while an accept is in flight. */
  shown: CourierOffer | null;
  /** The newest answer from the server. */
  latest: CourierOffer | null;
  leaving: boolean;
  busy: boolean;
  /** A line after a failed accept, or null. */
  notice: string | null;
  /** Ids already answered or closed here: a stale poll never shows them again. */
  handled: string[];
  /** The last close, for toasts. `seq` changes on every close. */
  last: { id: string; reason: CloseReason; seq: number } | null;
};

export const INITIAL_FLOW: OfferFlow = {
  shown: null,
  latest: null,
  leaving: false,
  busy: false,
  notice: null,
  handled: [],
  last: null,
};

export type FlowEvent =
  | { type: 'poll'; offer: CourierOffer | null }
  | { type: 'gate'; open: boolean }
  | { type: 'accept' }
  | { type: 'acceptFailed'; notice: string }
  | { type: 'close'; reason: CloseReason }
  | { type: 'leaveDone' };

const HANDLED_KEEP = 20;

function nextOffer(state: OfferFlow): CourierOffer | null {
  const o = state.latest;
  return o && !state.handled.includes(o.id) ? o : null;
}

function closeShown(state: OfferFlow, reason: CloseReason): OfferFlow {
  if (!state.shown || state.leaving) return state;
  const id = state.shown.id;
  return {
    ...state,
    leaving: true,
    busy: false,
    notice: null,
    handled: [...state.handled, id].slice(-HANDLED_KEEP),
    last: { id, reason, seq: (state.last?.seq ?? 0) + 1 },
  };
}

/** The whole offer screen, as state. Every rule that the tests cover lives here. */
export function reduceOffer(state: OfferFlow, event: FlowEvent): OfferFlow {
  switch (event.type) {
    case 'poll': {
      const latest = event.offer;
      const base = { ...state, latest };
      if (state.leaving) return base;
      if (!state.shown) return { ...base, shown: nextOffer(base) };
      // A new answer for the same offer: take the fresh time.
      if (latest && latest.id === state.shown.id) return { ...base, shown: latest };
      // Gone or replaced on the server. An accept in flight keeps the screen until it answers.
      if (state.busy) return base;
      return closeShown(base, 'cancelled');
    }
    case 'gate': {
      if (event.open || state.busy) return state;
      return { ...state, shown: null, latest: null, leaving: false, notice: null };
    }
    case 'accept': {
      if (!state.shown || state.busy || state.leaving) return state;
      return { ...state, busy: true, notice: null };
    }
    case 'acceptFailed':
      return { ...state, busy: false, notice: event.notice };
    case 'close':
      return closeShown(state, event.reason);
    case 'leaveDone': {
      if (!state.leaving) return state;
      return { ...state, shown: nextOffer(state), leaving: false, busy: false, notice: null };
    }
  }
}
