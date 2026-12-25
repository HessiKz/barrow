export type SessionRole = 'customer' | 'courier' | 'admin';

export const ROLE_HOME: Record<SessionRole, string> = {
  customer: '/dashboard',
  courier: '/courier',
  admin: '/admin',
};

const AUTH_SCREENS = new Set(['/login', '/courier-login']);

const LOGIN_PATH_FOR_ROLE: Partial<Record<SessionRole, string>> = {
  customer: '/login',
  courier: '/courier-login',
};

const ROLE_PREFIXES: Array<[string, SessionRole]> = [
  ['/courier', 'courier'],
  ['/admin', 'admin'],
];

function normalizePath(pathname: string): string {
  const bare = pathname.split('?')[0]?.split('#')[0] || '/';
  return bare.length > 1 && bare.endsWith('/') ? bare.slice(0, -1) : bare;
}

/**
 * Role a path requires, or undefined when anyone may open it.
 * A prefix matches only a whole segment, so `/courier-login` is not `/courier`.
 */
export function requiredRoleForPath(pathname: string): SessionRole | undefined {
  const path = normalizePath(pathname);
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

/** First paint of `/` is the sender app (middleware sends guests there). */
export function shouldRewriteRootToSenderApp(
  pathname: string,
  role: string | null,
): boolean {
  return pathname === '/' && (role == null || role === 'customer');
}

/**
 * Where middleware should send this request, or null to continue.
 * Only the login page of the active side redirects home; the other side's login
 * stays reachable so a signed-in person can switch sides without logging out first.
 */
export function decideAuthRedirect(
  pathname: string,
  role: string | null,
  requiredRole: string | undefined,
): string | null {
  const path = normalizePath(pathname);
  if (shouldRewriteRootToSenderApp(path, role)) return '/dashboard';
  const home = homeForRole(role);
  if (home) {
    if (role === 'admin') {
      if (path === '/courier-login') return ROLE_HOME.courier;
      if (path === '/login') return ROLE_HOME.customer;
      if (path === '/') return home;
      // Admins operate every panel (they skip courier KYC server-side).
      return null;
    }
    if (path === '/') return home;
    if (path === LOGIN_PATH_FOR_ROLE[role as SessionRole]) return home;
    if (requiredRole && role !== requiredRole) {
      if (requiredRole === 'courier') return '/courier-login';
      return home;
    }
    return null;
  }
  if (requiredRole) {
    if (requiredRole === 'courier') return '/courier-login';
    return '/login';
  }
  return null;
}

/**
 * `?next=…` for a redirect to a sign-in page, so the person lands where they
 * were going. Only paths on this site, never a sign-in page or the root.
 */
export function loginReturnQuery(dest: string, pathname: string, search: string): string {
  const destPath = normalizePath(dest);
  if (!AUTH_SCREENS.has(destPath)) return '';
  if (/[\u0000-\u001f\u007f]/.test(pathname) || /[\u0000-\u001f\u007f]/.test(search)) return '';
  // "//host" and "/\\host" are other sites to a browser.
  if (!/^\/(?![/\\])./.test(pathname)) return '';
  const norm = normalizePath(pathname);
  if (AUTH_SCREENS.has(norm) || norm === destPath) return '';
  let rest = search;
  if (rest.includes('_rsc=')) {
    const query = new URLSearchParams(rest);
    query.delete('_rsc');
    rest = query.size ? `?${query}` : '';
  }
  return `?next=${encodeURIComponent(pathname + rest)}`;
}

/**
 * Picks the post-login destination for a signed-in `role`, falling back to `home`
 * when `next` is missing, unsafe, a sign-in page, or requires a role that `role`
 * cannot open (admins may open every panel).
 */
export function resolvePostLoginPath(
  next: string | null | undefined,
  role: string | null | undefined,
  home: string,
): string {
  if (!next || !/^\/(?![/\\])/.test(next)) return home;
  if (/[\u0000-\u001f\u007f]/.test(next)) return home;
  if (AUTH_SCREENS.has(normalizePath(next))) return home;
  const required = requiredRoleForPath(next);
  if (required && role !== 'admin' && role !== required) return home;
  return next;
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
