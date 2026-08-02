import type { Config } from 'tailwindcss';
import preset from '../../packages/config/src/tailwind-preset';

export default {
  presets: [preset as Config],
  content: [
    './src/**/*.{ts,tsx}',
    '../../packages/**/*.{ts,tsx}',
  ],
} satisfies Config;
