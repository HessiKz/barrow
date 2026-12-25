import { roundToman } from './toman';

/** Pricing inputs that mirror the Go quotePrice rule shape. */
export type PricingQuoteRule = {
  baseFee?: number | null;
  perKmRate?: number | null;
  minFee?: number | null;
  weightSurchargeThreshold?: number | null;
  weightSurchargePerKg?: number | null;
};

/**
 * Client-side twin of apps/api quotePrice: distance + optional weight surcharge,
 * then round to the nearest 1000 تومان (floor 1000).
 * Uses trunc (like Go's int()) so preview matches the charged amount.
 */
export function quotePriceFromRule(
  rule: PricingQuoteRule | null | undefined,
  distanceM: number,
  weightKg = 0,
): number | null {
  if (!rule) return null;
  if (rule.baseFee == null || !Number.isFinite(rule.baseFee)) return null;

  const km = Math.max(0, distanceM) / 1000;
  const perKm = rule.perKmRate ?? 0;
  let price = Math.trunc(rule.baseFee + km * perKm);

  if (rule.minFee != null && Number.isFinite(rule.minFee) && price < rule.minFee) {
    price = rule.minFee;
  }

  if (
    rule.weightSurchargeThreshold != null &&
    rule.weightSurchargePerKg != null &&
    weightKg > rule.weightSurchargeThreshold
  ) {
    price += Math.trunc(
      (weightKg - rule.weightSurchargeThreshold) * rule.weightSurchargePerKg,
    );
  }

  return roundToman(price);
}
