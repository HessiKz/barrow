/* Design v2 type: Kufam for headings, Estedad for everything else. The stacks are in apps/web base.css. */

/** Sizes 13, 15, 17, 20, 26, 32, 44. Nothing is smaller than 13. */
export const fontSizes = {
  small: '0.8125rem',
  base: '0.9375rem',
  bodyLg: '1.0625rem',
  title: '1.25rem',
  heading: '1.625rem',
  display: '2rem',
  money: '2.75rem',
} as const;

export const fontWeights = { body: 450, label: 650, title: 700, key: 800 } as const;

export const lineHeights = { tight: 1.4, normal: 1.75 } as const;

/** Non-colour CSS variables written into tokens.css. */
export const spacingAndShape = {
  'fs-13': fontSizes.small,
  'fs-15': fontSizes.base,
  'fs-17': fontSizes.bodyLg,
  'fs-20': fontSizes.title,
  'fs-26': fontSizes.heading,
  'fs-32': fontSizes.display,
  'fs-44': fontSizes.money,
  'fw-body': String(fontWeights.body),
  'fw-label': String(fontWeights.label),
  'fw-title': String(fontWeights.title),
  'fw-key': String(fontWeights.key),
  gutter: '18px',
  'r-control': '14px',
  'r-surface': '20px',
  'r-sheet': '26px',
  'r-full': '999px',
  /** tan(30deg): horizontal shift per unit of height on the logo's 60deg slab. */
  slant: '.577',
  'shadow-float': '0 1px 2px rgb(11 43 69 / .10), 0 10px 28px -6px rgb(11 43 69 / .22)',
  'ease-out': 'cubic-bezier(.23,1,.32,1)',
  'ease-move': 'cubic-bezier(.77,0,.175,1)',
  'ease-drawer': 'cubic-bezier(.32,.72,0,1)',
  'dur-press': '140ms',
  'dur-small': '220ms',
  'dur-page': '260ms',
  'dur-sheet': '420ms',
  'dur-field': '480ms',
  'dur-roll': '520ms',
  'dur-road': '700ms',
  'tap-min': '44px',
  'header-h': '60px',
  'dock-h': '78px',
  'safe-top': 'env(safe-area-inset-top, 0px)',
  'safe-bottom': 'env(safe-area-inset-bottom, 0px)',
  'z-header': '30',
  'z-dock': '40',
  'z-modal': '150',
  'z-toast': '220',
  /* Aliases, remove after the port. */
  'fs-34': 'var(--fs-32)',
  'ease-enter': 'var(--ease-out)',
  'ease-exit': 'cubic-bezier(.4,0,1,1)',
} as const;
