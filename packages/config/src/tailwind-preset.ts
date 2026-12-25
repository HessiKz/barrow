import type { Config } from 'tailwindcss';
import { colorAliases, colors } from './colors';

/**
 * Shared Tailwind preset. Tailwind v4 in apps/web reads the `@theme` block in
 * src/styles/base.css; this preset mirrors the same names for tools that read a
 * JS config.
 */
export const preset: Partial<Config> = {
  theme: {
    extend: {
      colors: Object.fromEntries(Object.keys({ ...colors, ...colorAliases }).map((name) => [name, `var(--${name})`])),
      fontFamily: { sans: ['var(--font-text)'], display: ['var(--font-head)'] },
      borderRadius: { control: 'var(--r-control)', surface: 'var(--r-surface)', sheet: 'var(--r-sheet)' },
    },
  },
};

export default preset;
