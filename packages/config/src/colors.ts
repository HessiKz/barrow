export const colors = {
  cream: { 50: '#FDFCF8', 100: '#FAF6EC', 200: '#F5EFD9', 300: '#EDE3C4', 400: '#D9C99E' },
  ink: { 300: '#B0A690', 500: '#7A6E54', 700: '#4A3F2E', 900: '#2C2418' },
  accent: { 400: '#E8B265', 500: '#D99B42', 600: '#C8862E' },
  success: '#4A7C59',
  danger: '#A04545',
  info: '#5B7B9A',
} as const;

export type ColorScale = typeof colors;
