import type { Metadata } from 'next';
import { cn } from '@/lib/utils';
import { ThemePicker } from '@/components/theme/ThemePicker';
import { MotionProvider } from '@/components/motion/MotionProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'بارو',
  description: 'Barrow — pedestrian courier marketplace',
};

/** Runs before paint so localStorage orange never flashes warm tokens. */
const THEME_BOOT_SCRIPT = `(function(){try{document.documentElement.setAttribute('data-color-theme','sky');localStorage.setItem('barrow-color-theme','sky');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" data-color-theme="sky" className={cn('font-sans')}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased" style={{ background: 'var(--cream-50)', color: 'var(--ink-900)' }}>
        <MotionProvider>{children}</MotionProvider>
        <ThemePicker />
      </body>
    </html>
  );
}
