export type SessionRole = 'customer' | 'courier' | 'admin';

export const ROLE_HOME: Record<SessionRole, string> = {
  customer: '/dashboard',
  courier: '/courier',
  admin: '/admin',
};

const AUTH_SCREENS = new Set(['/', '/login', '/courier-login']);

export function homeForRole(role: string | null | undefined): string | null {
  if (role === 'customer' || role === 'courier' || role === 'admin') {
    return ROLE_HOME[role];
  }
  return null;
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
  const home = homeForRole(role);
  if (home) {
    if (AUTH_SCREENS.has(pathname)) return home;
    if (requiredRole && role !== requiredRole) return home;
    return null;
  }
  if (requiredRole) return '/login';
  return null;
}
