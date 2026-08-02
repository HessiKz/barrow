import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@barrow/config', '@barrow/ui', '@barrow/types'],
  // Lets a build write to a scratch directory while the previous build keeps
  // serving traffic, so upgrades don't take the site down:
  //   NEXT_DIST_DIR=.next-build pnpm build  &&  mv .next-build .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
};

export default nextConfig;
