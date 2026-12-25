/** Pixels of a map that floating panels cover, per side. */
export type MapInsets = { top?: number; right?: number; bottom?: number; left?: number };

/** CSS variables the map's controls, attribution and loading state read. */
export function insetVars(insets?: MapInsets): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const value = insets?.[side];
    if (value !== undefined) vars[`--bxm-inset-${side}`] = `${Math.max(0, Math.round(value))}px`;
  }
  return vars;
}
