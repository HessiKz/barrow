'use client';

import { useMemo } from 'react';
import {
  useRouter as useNextRouter,
  usePathname,
  useSearchParams,
  useParams,
} from 'next/navigation';
import { useMotionOptional } from '@/components/motion/MotionProvider';

/**
 * Drop-in useRouter that routes through GSAP page transitions when
 * MotionProvider is mounted. Falls back to Next.js router otherwise.
 */
export function useRouter() {
  const router = useNextRouter();
  const motion = useMotionOptional();

  return useMemo(() => {
    if (!motion) return router;

    return {
      ...router,
      push: (href: string, options?: { scroll?: boolean }) => {
        void motion.navigate(href, { replace: false, scroll: options?.scroll });
      },
      replace: (href: string, options?: { scroll?: boolean }) => {
        void motion.navigate(href, { replace: true, scroll: options?.scroll });
      },
    };
  }, [router, motion]);
}

export { usePathname, useSearchParams, useParams };
