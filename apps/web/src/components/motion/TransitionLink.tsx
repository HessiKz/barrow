import type { ComponentProps } from 'react';
import Link from 'next/link';

/**
 * A Link. MotionProvider already intercepts every same-origin link for the page
 * transition; this only passes `replace` through to it.
 */
export function TransitionLink({ replace, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} replace={replace} data-replace={replace ? 'true' : undefined} />;
}
