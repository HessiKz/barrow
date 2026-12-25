/**
 * The sender's first line while the order is searching, offered or open
 * (customer order screens). Null without dispatch data: the page then shows
 * only its own line. Never says who was asked or how many refused.
 */
export type SenderDispatch = {
  /** `searching` (no offer out or waiting) or `open` (visible to every nearby courier). */
  phase: string;
  /** An offer is out to one courier right now. */
  offered?: boolean;
} | null | undefined;

export const DISPATCH_SEARCHING = 'مناسب‌ترین سفیر نزدیک را پیدا می‌کنیم.';
export const DISPATCH_OFFERED = 'سفارش به یک سفیر نزدیک پیشنهاد شد. منتظر جواب او هستیم.';
export const DISPATCH_OPEN = 'سفارش برای همهٔ سفیرهای نزدیک باز است.';

export function dispatchFirstLine(dispatch: SenderDispatch): string | null {
  if (!dispatch) return null;
  if (dispatch.phase === 'searching') return dispatch.offered ? DISPATCH_OFFERED : DISPATCH_SEARCHING;
  if (dispatch.phase === 'open') return DISPATCH_OPEN;
  return null;
}
