import type { Metadata, Viewport } from 'next';
import { cn } from '@/lib/utils';
import { ThemePicker } from '@/components/theme/ThemePicker';
import { FullscreenToggle } from '@/components/FullscreenToggle';
import { InstallBanner } from '@/components/pwa/InstallBanner';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { AppLocationGate } from '@/components/geo/LocationProvider';
import { LoginModalProvider } from '@/components/auth/LoginModal';
import './globals.css';

export const metadata: Metadata = {
  title: 'بارو',
  description: 'Barrow — pedestrian courier marketplace',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/favicon-32.png?v=safezone', type: 'image/png', sizes: '32x32' },
      { url: '/icons/favicon-192.png?v=safezone', type: 'image/png', sizes: '192x192' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png?v=safezone', sizes: '180x180' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'بارو',
  },
  formatDetection: { telephone: false },
  other: {
    enamad: '30359885',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#1677bb',
};

/** Runs before paint so localStorage orange never flashes warm tokens. */
const THEME_BOOT_SCRIPT = `(function(){try{document.documentElement.setAttribute('data-color-theme','sky');localStorage.setItem('barrow-color-theme','sky');}catch(e){}try{window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__barrowInstall=e;});}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" data-color-theme="sky" className={cn('font-sans')}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://static.neshan.org" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased" style={{ background: 'var(--cream-50)', color: 'var(--ink-900)' }}>
        <QueryProvider>
        <MotionProvider>
          <InstallBanner />
          <LoginModalProvider>
            <AppLocationGate>{children}</AppLocationGate>
          </LoginModalProvider>
        </MotionProvider>
        </QueryProvider>
        <ThemePicker />
        <FullscreenToggle />
      </body>
    </html>
  );
}
