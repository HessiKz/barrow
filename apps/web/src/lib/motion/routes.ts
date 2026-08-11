export type RouteZone =
  | 'landing'
  | 'auth'
  | 'customer'
  | 'courier'
  | 'admin'
  | 'payment'
  | 'other';

export type TransitionKind =
  | 'fade'
  | 'slide-start' // toward inline-start (RTL: right) — going "forward" in wizard/tabs
  | 'slide-end' // toward inline-end — going "back"
  | 'auth-swap'
  | 'reveal'
  | 'soft';

export type TransitionPlan = {
  kind: TransitionKind;
  /** +1 forward / deeper, -1 back / shallower, 0 lateral */
  direction: -1 | 0 | 1;
};

const AUTH_PATHS = new Set(['/login', '/courier-login']);

const CUSTOMER_WIZARD = [
  '/order',
  '/order/details',
  '/order/payment',
  '/order/placed',
] as const;

const COURIER_KYC_WIZARD = [
  '/courier/register/kyc',
  '/courier/register/documents',
  '/courier/register/terms',
  '/courier/kyc/pending',
] as const;

/** Bottom-nav destinations (order matters for slide direction). */
const CUSTOMER_NAV = [
  '/dashboard',
  '/customer/orders',
  '/order',
  '/customer/wallet',
  '/customer/settings',
] as const;

const COURIER_NAV = [
  '/courier',
  '/courier/orders',
  '/courier/history',
  '/courier/earnings',
  '/courier/profile',
] as const;

/** True when this plan is a shell/tab nav hop (not a full page switch). */
export function isNavSwitch(plan: TransitionPlan): boolean {
  return plan.kind === 'soft';
}

function customerNavIndex(path: string): number {
  const p = normalizePath(path);
  for (let i = 0; i < CUSTOMER_NAV.length; i++) {
    const root = CUSTOMER_NAV[i];
    // /order is the fab root only — wizard steps are not nav switches.
    if (root === '/order') {
      if (p === '/order') return i;
      continue;
    }
    if (p === root || p.startsWith(`${root}/`)) return i;
  }
  return -1;
}

function courierNavIndex(path: string): number {
  const p = normalizePath(path);
  for (let i = 0; i < COURIER_NAV.length; i++) {
    const root = COURIER_NAV[i];
    if (root === '/courier') {
      if (p === '/courier') return i;
      continue;
    }
    if (p === root || p.startsWith(`${root}/`)) return i;
  }
  // profile alias
  if (p.startsWith('/courier/settings')) {
    return COURIER_NAV.indexOf('/courier/profile');
  }
  return -1;
}

export function normalizePath(path: string): string {
  if (!path) return '/';
  const bare = path.split('?')[0]?.split('#')[0] || '/';
  if (bare.length > 1 && bare.endsWith('/')) return bare.slice(0, -1);
  return bare;
}

export function getRouteZone(path: string): RouteZone {
  const p = normalizePath(path);
  if (p === '/') return 'landing';
  if (AUTH_PATHS.has(p)) return 'auth';
  if (p.startsWith('/payment')) return 'payment';
  if (p.startsWith('/admin')) return 'admin';
  if (p.startsWith('/courier')) return 'courier';
  if (
    p.startsWith('/dashboard') ||
    p.startsWith('/customer') ||
    p.startsWith('/register') ||
    p.startsWith('/order')
  ) {
    return 'customer';
  }
  return 'other';
}

function wizardIndex(path: string, steps: readonly string[]): number {
  const p = normalizePath(path);
  if (p.startsWith('/order/track') || p.startsWith('/order/dispute')) return steps.length;
  return steps.indexOf(p as (typeof steps)[number]);
}

function depthScore(path: string): number {
  const p = normalizePath(path);
  if (p === '/') return 0;
  return p.split('/').filter(Boolean).length;
}

/** Compare from → to and pick a transition that explains the move. */
export function planTransition(from: string, to: string): TransitionPlan {
  const a = normalizePath(from);
  const b = normalizePath(to);
  if (a === b) return { kind: 'soft', direction: 0 };

  const za = getRouteZone(a);
  const zb = getRouteZone(b);

  // Landing ↔ auth / app
  if (za === 'landing' || zb === 'landing') {
    return { kind: 'reveal', direction: za === 'landing' ? 1 : -1 };
  }

  // Customer login ↔ courier (peyk) login
  if (AUTH_PATHS.has(a) && AUTH_PATHS.has(b) && a !== b) {
    // RTL: courier is the "other" role — slide toward start when going login → courier-login
    return {
      kind: 'auth-swap',
      direction: a === '/login' && b === '/courier-login' ? 1 : -1,
    };
  }

  // Auth → app shells
  if (za === 'auth' && zb !== 'auth') {
    return { kind: 'reveal', direction: 1 };
  }
  if (zb === 'auth' && za !== 'auth') {
    return { kind: 'reveal', direction: -1 };
  }

  // Customer order wizard
  if (za === 'customer' && zb === 'customer') {
    const ia = wizardIndex(a, CUSTOMER_WIZARD);
    const ib = wizardIndex(b, CUSTOMER_WIZARD);
    if (ia >= 0 && ib >= 0 && ia !== ib) {
      return {
        kind: ib > ia ? 'slide-start' : 'slide-end',
        direction: ib > ia ? 1 : -1,
      };
    }
    // Bottom-nav hops — slide only, never veil/fade (see isNavSwitch)
    const na = customerNavIndex(a);
    const nb = customerNavIndex(b);
    if (na >= 0 && nb >= 0) {
      return {
        kind: 'soft',
        direction: nb === na ? 0 : nb > na ? 1 : -1,
      };
    }
  }

  // Courier KYC wizard
  if (za === 'courier' && zb === 'courier') {
    const ia = wizardIndex(a, COURIER_KYC_WIZARD);
    const ib = wizardIndex(b, COURIER_KYC_WIZARD);
    if (ia >= 0 && ib >= 0 && ia !== ib) {
      return {
        kind: ib > ia ? 'slide-start' : 'slide-end',
        direction: ib > ia ? 1 : -1,
      };
    }
    const na = courierNavIndex(a);
    const nb = courierNavIndex(b);
    if (na >= 0 && nb >= 0) {
      return {
        kind: 'soft',
        direction: nb === na ? 0 : nb > na ? 1 : -1,
      };
    }
  }

  // Admin section hops
  if (za === 'admin' && zb === 'admin') {
    const da = depthScore(a);
    const db = depthScore(b);
    if (db !== da) {
      return {
        kind: db > da ? 'slide-start' : 'slide-end',
        direction: db > da ? 1 : -1,
      };
    }
    return { kind: 'soft', direction: 0 };
  }

  // Cross-zone fallback
  const da = depthScore(a);
  const db = depthScore(b);
  if (db > da) return { kind: 'slide-start', direction: 1 };
  if (db < da) return { kind: 'slide-end', direction: -1 };
  return { kind: 'fade', direction: 0 };
}
