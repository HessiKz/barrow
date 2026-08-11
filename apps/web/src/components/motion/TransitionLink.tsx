'use client';

import type { ComponentProps, MouseEvent } from 'react';
import Link from 'next/link';
import { useMotionOptional } from '@/components/motion/MotionProvider';

type Props = ComponentProps<typeof Link> & {
  replace?: boolean;
};

/** Link that always goes through the GSAP page-transition pipeline. */
export function TransitionLink({ href, replace, onClick, ...rest }: Props) {
  const motion = useMotionOptional();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || !motion) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    const url = typeof href === 'string' ? href : href.pathname || '/';
    if (!url.startsWith('/')) return;
    event.preventDefault();
    void motion.navigate(url, { replace });
  };

  return <Link href={href} onClick={handleClick} {...rest} />;
}
