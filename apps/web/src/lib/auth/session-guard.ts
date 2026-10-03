export type SessionRole = 'customer' | 'courier' | 'admin';

export const ROLE_HOME: Record<SessionRole, string> = {
  customer: '/dashboard',
  courier: '/courier',
  admin: '/admin',
};

const AUTH_SCREENS = new Set(['/login', '/courier-login']);

const ROLE_PREFIXES: Array<[string, SessionRole]> = [
  ['/courier', 'courier'],
  ['/admin', 'admin'],
];

/**
 * Role a path requires, or undefined when anyone may open it.
 * A prefix matches only a whole segment, so `/courier-login` is not `/courier`.
 */
export function requiredRoleForPath(pathname: string): SessionRole | undefined {
  const bare = pathname.split('?')[0]?.split('#')[0] || '/';
  const path = bare.length > 1 && bare.endsWith('/') ? bare.slice(0, -1) : bare;
  if (AUTH_SCREENS.has(path)) return undefined;
  for (const [prefix, role] of ROLE_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return role;
  }
  return undefined;
}

export function homeForRole(role: string | null | undefined): string | null {
  if (role === 'customer' || role === 'courier' || role === 'admin') {
    return ROLE_HOME[role];
  }
  return null;
}

/** Serve the sender dashboard at `/` so the first visit is the app, not a login wall. */
export function shouldRewriteRootToSenderApp(
  pathname: string,
  role: string | null,
): boolean {
  return pathname === '/' && (role == null || role === 'customer');
}

/**
 * Where middleware should send this request, or null to continue.
 * A valid session never redirects to /login — wrong-role visits go home.
 */
export function decideAuthRedirect(
  pathname: string,
  role: string | null,
  requiredRole: string | undefined,
): string | null {
  if (shouldRewriteRootToSenderApp(pathname, role)) return null;
  const home = homeForRole(role);
  if (home) {
    if (role === 'admin' && pathname === '/courier-login') return ROLE_HOME.courier;
    if (role === 'admin' && pathname === '/login') return ROLE_HOME.customer;
    if (pathname === '/' || AUTH_SCREENS.has(pathname)) return home;
    // Admins operate every panel (they skip courier KYC server-side).
    if (requiredRole && role !== requiredRole && role !== 'admin') return home;
    return null;
  }
  if (requiredRole) {
    if (requiredRole === 'courier') return '/courier-login';
    return '/login';
  }
  return null;
}

/** Home, map, and quote stay public. Account, tracking, and placing wait for a login popup. */
export function customerActionNeedsLogin(pathname: string): boolean {
  const bare = pathname.split('?')[0]?.split('#')[0] || '/';
  const path = bare.length > 1 && bare.endsWith('/') ? bare.slice(0, -1) : bare;
  if (path === '/dashboard' || path === '/order' || path === '/order/details') return false;
  if (path.startsWith('/customer') || path === '/register') return true;
  if (path.startsWith('/order/')) return true;
  return false;
}
