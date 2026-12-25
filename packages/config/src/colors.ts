/** Barrow tokens, design v2 (light theme only). Source of truth: docs/redesign/v2/kit.css. */
export const colors = {
  /* logo colours */
  sky: '#66BDEA',
  'sky-hi': '#83CAEE',
  'sky-tint': '#DDF0FB',
  wash: '#EFF7FC',
  peach: '#F6D0AC',
  'peach-tint': '#FDF1E5',
  /** Peach and load mean a load or cash due, nothing else. */
  load: '#E8883A',
  'load-ink': '#8A4A10',
  /** Text on a peach tag. */
  'peach-ink': '#5E3207',
  'peach-line': '#F0D3B6',
  ink: '#0B2B45',
  'ink-2': '#48637A',
  navy: '#0B3A5E',
  night: '#0A2540',
  /** Secondary text on night. */
  'night-ink': '#BFD6E8',
  /** Text links only. */
  blue: '#0E6BA8',
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  line: '#D3E3EE',
  /** Borders of controls: 3:1 against white. */
  'line-strong': '#7A97AB',
  /** Tear lines of the bill. */
  'line-dash': '#B7D3E4',
  green: '#1C7A4E',
  'green-tint': '#DFF3E8',
  'green-ink': '#125C39',
  red: '#B5322C',
  'red-tint': '#FBE7E5',
} as const;

/**
 * Old names still used by pages that are not ported yet. Aliases, remove after the port.
 */
export const colorAliases = {
  'surface-2': 'var(--wash)',
  'blue-deep': 'var(--navy)',
  'blue-tint': 'var(--sky-tint)',
  amber: 'var(--load)',
  'amber-tint': 'var(--peach-tint)',
  'amber-ink': 'var(--load-ink)',
} as const;

export type ColorToken = keyof typeof colors | keyof typeof colorAliases;
