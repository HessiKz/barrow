import type { TransitionKind, TransitionPlan } from './routes';

type GsapVars = Record<string, string | number | boolean>;

export type TransitionTweens = {
  exit: { vars: GsapVars; duration: number; ease: string };
  enterFrom: GsapVars;
  enter: { vars: GsapVars; duration: number; ease: string };
};

const EASE_OUT = 'power3.out';
const EASE_IN = 'power2.in';

function slideX(direction: -1 | 0 | 1, magnitude = 40): number {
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
      exit: { vars: { autoAlpha: 0 }, duration: 0.1, ease: 'none' },
      enterFrom: { autoAlpha: 0 },
      enter: {
        vars: { autoAlpha: 1, x: 0, y: 0, scale: 1, clearProps: 'transform' },
        duration: 0.14,
        ease: 'none',
      },
    };
  }

  const kind: TransitionKind = plan.kind;
  const dir = plan.direction === 0 ? 1 : plan.direction;

  switch (kind) {
    case 'auth-swap': {
      const x = slideX(dir, 48);
      return {
        exit: { vars: { autoAlpha: 0, x: -x * 0.6 }, duration: 0.3, ease: EASE_IN },
        enterFrom: { autoAlpha: 0, x },
        enter: {
          vars: { autoAlpha: 1, x: 0, clearProps: 'transform' },
          duration: 0.45,
          ease: EASE_OUT,
        },
      };
    }
    case 'reveal': {
      return {
        exit: {
          vars: { autoAlpha: 0, y: dir > 0 ? -18 : 14, scale: 0.97 },
          duration: 0.28,
          ease: EASE_IN,
        },
        enterFrom: { autoAlpha: 0, y: dir > 0 ? 28 : -20, scale: 0.97 },
        enter: {
          vars: { autoAlpha: 1, y: 0, scale: 1, clearProps: 'transform' },
          duration: 0.52,
          ease: EASE_OUT,
        },
      };
    }
    case 'slide-start':
    case 'slide-end': {
      const x = slideX(kind === 'slide-start' ? 1 : -1, 44);
      return {
        exit: { vars: { autoAlpha: 0, x: -x * 0.5 }, duration: 0.26, ease: EASE_IN },
        enterFrom: { autoAlpha: 0, x },
        enter: {
          vars: { autoAlpha: 1, x: 0, clearProps: 'transform' },
          duration: 0.44,
          ease: EASE_OUT,
        },
      };
    }
    case 'soft': {
      return {
        exit: { vars: { autoAlpha: 0, y: 8 }, duration: 0.2, ease: EASE_IN },
        enterFrom: { autoAlpha: 0, y: 16 },
        enter: {
          vars: { autoAlpha: 1, y: 0, clearProps: 'transform' },
          duration: 0.36,
          ease: EASE_OUT,
        },
      };
    }
    case 'fade':
    default: {
      return {
        exit: { vars: { autoAlpha: 0, y: 6 }, duration: 0.22, ease: EASE_IN },
        enterFrom: { autoAlpha: 0, y: 18 },
        enter: {
          vars: { autoAlpha: 1, y: 0, clearProps: 'transform' },
          duration: 0.4,
          ease: EASE_OUT,
        },
      };
    }
  }
}

/** In-page step change (phone → OTP, etc.) */
export function buildStepTweens(direction: 1 | -1): TransitionTweens {
  if (prefersReducedMotion()) {
    return {
      exit: { vars: { autoAlpha: 0 }, duration: 0.1, ease: 'none' },
      enterFrom: { autoAlpha: 0 },
      enter: {
        vars: { autoAlpha: 1, x: 0, clearProps: 'transform' },
        duration: 0.12,
        ease: 'none',
      },
    };
  }
  const x = slideX(direction, 36);
  return {
    exit: { vars: { autoAlpha: 0, x: -x * 0.55 }, duration: 0.22, ease: EASE_IN },
    enterFrom: { autoAlpha: 0, x },
    enter: {
      vars: { autoAlpha: 1, x: 0, clearProps: 'transform' },
      duration: 0.38,
      ease: EASE_OUT,
    },
  };
}
