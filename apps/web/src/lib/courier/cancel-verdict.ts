/** What a fresh GET of the order said after a cancel got no answer. */
export type RecheckAnswer =
  /** The GET itself was not answered, or failed in a way that says nothing about the order. */
  | { kind: 'inconclusive' }
  /** 403 or 404: the order is no longer visible to this courier. */
  | { kind: 'gone' }
  | { kind: 'order'; status: string; courierId?: string | null };

/**
 * Whether the cancel went through, judged by the order as it is now.
 * `courierIdAtPress` is the courier the order had when the confirm button was pressed. Comparing with it
 * (not with the viewer) keeps an admin, who is not the courier, from counting as released.
 * Returns null while the order still looks like the courier's, so the original error stays.
 */
export function cancelVerdict(answer: RecheckAnswer, courierIdAtPress: string | null | undefined): { released: boolean } | null {
  if (answer.kind === 'inconclusive') return null;
  if (answer.kind === 'gone') return { released: true };
  if (answer.status === 'cancelled') return { released: false };
  if ((answer.courierId ?? null) !== (courierIdAtPress ?? null)) return { released: true };
  return null;
}
