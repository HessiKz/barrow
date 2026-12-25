import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev badge sits over the dock and spoils screenshots. Production has none.
  devIndicators: false,
  transpilePackages: ['@barrow/config', '@barrow/ui', '@barrow/types'],
  // Lets a build write to a scratch directory while the previous build keeps
  // serving traffic, so upgrades don't take the site down:
  //   NEXT_DIST_DIR=.next-build pnpm build  &&  mv .next-build .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // KYC stills/videos are posted as multipart through App Router.
  experimental: {
    serverActions: { bodySizeLimit: '32mb' },
  },
  // The hardened production service cannot write Next's image cache.
  // Local UI assets are already optimized WebP files, so serve them directly.
  images: { unoptimized: true },
  async headers() {
    const cache = 'public, max-age=86400, stale-while-revalidate=604800';
    return [
      { source: '/icons/:path*', headers: [{ key: 'Cache-Control', value: cache }] },
      {
        source: '/:file(.*\\.(?:webp|png|jpe?g|gif|svg|ico|woff2?|ttf))',
        headers: [{ key: 'Cache-Control', value: cache }],
      },
    ];
  },
};

export default nextConfig;
