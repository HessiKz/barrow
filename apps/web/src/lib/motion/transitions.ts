import type { TransitionKind, TransitionPlan } from './routes';

type GsapVars = Record<string, string | number | boolean>;

export type TransitionTweens = {
  exit: { vars: GsapVars; duration: number; ease: string };
  enterFrom: GsapVars;
  enter: { vars: GsapVars; duration: number; ease: string };
};

const EASE_OUT = 'power3.out';
const EASE_IN = 'power2.in';

/** Horizontal offset in px — RTL-aware physical mapping. */
function slideX(direction: -1 | 0 | 1, magnitude = 28): number {
  const rtl =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('dir') === 'rtl';
  const sign = rtl ? 1 : -1;
  return direction * magnitude * sign;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function buildTweens(plan: TransitionPlan): TransitionTweens {
  if (prefersReducedMotion()) {
    return {
      exit: { vars: { autoAlpha: 0 }, duration: 0.12, ease: 'none' },
      enterFrom: { autoAlpha: 0 },
      enter: {
        vars: { autoAlpha: 1, x: 0, y: 0, scale: 1, clearProps: 'transform,filter' },
        duration: 0.16,
        ease: 'none',
      },
    };
  }

  const kind: TransitionKind = plan.kind;
  const dir = plan.direction === 0 ? 1 : plan.direction;

  switch (kind) {
    case 'auth-swap': {
      const x = slideX(dir, 36);
      return {
        exit: {
          vars: { autoAlpha: 0, x: -x * 0.55 },
          duration: 0.28,
          ease: EASE_IN,
        },
        enterFrom: { autoAlpha: 0, x },
        enter: {
          vars: { autoAlpha: 1, x: 0, clearProps: 'transform' },
          duration: 0.42,
          ease: EASE_OUT,
        },
      };
    }
    case 'reveal': {
      return {
        exit: {
          vars: { autoAlpha: 0, y: dir > 0 ? -12 : 12, scale: 0.985 },
          duration: 0.26,
          ease: EASE_IN,
        },
        enterFrom: { autoAlpha: 0, y: dir > 0 ? 22 : -16, scale: 0.985 },
        enter: {
          vars: { autoAlpha: 1, y: 0, scale: 1, clearProps: 'transform' },
          duration: 0.48,
          ease: EASE_OUT,
        },
      };
    }
    case 'slide-start':
    case 'slide-end': {
      const x = slideX(kind === 'slide-start' ? 1 : -1, 32);
      return {
        exit: {
          vars: { autoAlpha: 0, x: -x * 0.45 },
          duration: 0.24,
          ease: EASE_IN,
        },
        enterFrom: { autoAlpha: 0, x },
        enter: {
          vars: { autoAlpha: 1, x: 0, clearProps: 'transform' },
          duration: 0.4,
          ease: EASE_OUT,
        },
      };
    }
    case 'soft': {
      return {
        exit: {
          vars: { autoAlpha: 0, y: 6 },
          duration: 0.18,
          ease: EASE_IN,
        },
        enterFrom: { autoAlpha: 0, y: 10 },
        enter: {
          vars: { autoAlpha: 1, y: 0, clearProps: 'transform' },
          duration: 0.32,
          ease: EASE_OUT,
        },
      };
    }
    case 'fade':
    default: {
      return {
        exit: { vars: { autoAlpha: 0 }, duration: 0.2, ease: EASE_IN },
        enterFrom: { autoAlpha: 0, y: 8 },
        enter: {
          vars: { autoAlpha: 1, y: 0, clearProps: 'transform' },
          duration: 0.36,
          ease: EASE_OUT,
        },
      };
    }
  }
}

export const STAGE_SELECTOR = '[data-page-transition-stage]';
