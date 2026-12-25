import type { Metadata, Viewport } from 'next';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { AppLocationGate } from '@/components/geo/LocationProvider';
import { LoginModalProvider } from '@/components/auth/LoginModal';
import { Splash, SPLASH_SCRIPT } from '@/components/brand/Splash';
import { ServiceWorkerManager } from '@/components/pwa/ServiceWorkerManager';
import { Toaster } from '@/components/ui/toast';
import './globals.css';

export const metadata: Metadata = {
  title: 'بارو',
  description: 'ارسال بار با سفیر پیاده، دوچرخه، چرخ‌دستی و گاری',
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
    statusBarStyle: 'default',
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
  viewportFit: 'cover',
  themeColor: '#66BDEA',
};

/** The install prompt can fire before React is ready; keep it for InstallRow. */
const INSTALL_SCRIPT = `try{window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__barrowInstall=e;});}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_SCRIPT }} />
        <link rel="preload" href="/fonts/estedad.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/kufam.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <Splash />
        <QueryProvider>
          <MotionProvider>
            <LoginModalProvider>
              <AppLocationGate>{children}</AppLocationGate>
            </LoginModalProvider>
          </MotionProvider>
        </QueryProvider>
        <Toaster />
        <ServiceWorkerManager />
      </body>
    </html>
  );
}
