import type { Config } from 'tailwindcss';

/**
 * Shared Tailwind preset. Colors map to CSS variables defined in tokens.css
 * (Tailwind v4 first-class CSS vars). Imported by apps/web's tailwind config.
 */
export const preset: Partial<Config> = {
  theme: {
    extend: {
      colors: {
        'cream-50': 'var(--cream-50)',
        'cream-100': 'var(--cream-100)',
        'cream-200': 'var(--cream-200)',
        'cream-300': 'var(--cream-300)',
        'cream-400': 'var(--cream-400)',
        'ink-300': 'var(--ink-300)',
        'ink-500': 'var(--ink-500)',
        'ink-700': 'var(--ink-700)',
        'ink-900': 'var(--ink-900)',
        'accent-400': 'var(--accent-400)',
        'accent-500': 'var(--accent-500)',
        'accent-600': 'var(--accent-600)',
        success: 'var(--success)',
        danger: 'var(--danger)',
        info: 'var(--info)',
      },
      fontFamily: {
        sans: ['Vazirmatn', 'sans-serif'],
      },
      borderRadius: {
        lg: '8px',
      },
    },
  },
};

export default preset;
