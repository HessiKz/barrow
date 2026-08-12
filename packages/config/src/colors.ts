export const colors = {
  cream: { 50: '#f8fcff', 100: '#eff8ff', 200: '#dff0ff', 300: '#c5e4fa', 400: '#8fc5ed' },
  ink: { 300: '#7ba5c0', 500: '#46718e', 700: '#254c67', 900: '#12354d' },
  accent: { 400: '#72c6f4', 500: '#359fe0', 600: '#1677bb' },
  success: '#4A7C59',
  danger: '#A04545',
  info: '#1677bb',
} as const;

export type ColorScale = typeof colors;
