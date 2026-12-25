/** Small Web Animations helpers. CSS covers most motion; use these for scripted cases. */

export const DURATION = { press: 140, small: 220, page: 260 } as const;
export const EASE = {
  enter: 'cubic-bezier(.23,1,.32,1)',
  exit: 'cubic-bezier(.4,0,1,1)',
} as const;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type Options = { duration?: number; delay?: number; easing?: string; fill?: FillMode };

/**
 * Animate an element. Under reduced motion transforms are dropped and only a short
 * fade (when the keyframes carry opacity) is played. Resolves when finished.
 */
export function animate(el: Element | null | undefined, keyframes: Keyframe[], options: Options = {}): Promise<void> {
  if (!el || typeof el.animate !== 'function') return Promise.resolve();
  const reduce = prefersReducedMotion();
  const frames = reduce ? keyframes.map((frame) => ({ opacity: frame.opacity ?? 1 })) : keyframes;
  const animation = el.animate(frames, {
    duration: reduce ? 100 : options.duration ?? DURATION.small,
    delay: reduce ? 0 : options.delay ?? 0,
    easing: options.easing ?? EASE.enter,
    fill: options.fill ?? 'backwards',
  });
  return animation.finished.then(
    () => undefined,
    () => undefined,
  );
}

export const enterUp = (el: Element | null | undefined, delay = 0) =>
  animate(el, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], {
    duration: DURATION.page,
    delay,
  });

export const fadeIn = (el: Element | null | undefined) => animate(el, [{ opacity: 0 }, { opacity: 1 }]);

export const fadeOut = (el: Element | null | undefined) =>
  animate(el, [{ opacity: 1 }, { opacity: 0 }], { easing: EASE.exit, fill: 'forwards' });
