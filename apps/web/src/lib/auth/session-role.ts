/** Courier login must not downgrade an admin token to courier. */
export function sessionRoleForLogin(requested: string | undefined, tokenRole: string): string {
  if (tokenRole === 'admin') return 'admin';
  if (requested === 'courier' || requested === 'customer') return requested;
  return tokenRole;
}

/** DB says admin, but the cookie was issued for another panel. */
export function shouldPromoteSession(cookieRole: string | undefined, accountRole: string | undefined): boolean {
  return accountRole === 'admin' && cookieRole !== 'admin';
}
