import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
};

export default nextConfig;
