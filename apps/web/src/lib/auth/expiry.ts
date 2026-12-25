/**
 * Whether a 401 means a signed-in person's data should be forgotten now.
 *
 * Inside the order flow an expired session opens the login popup over the draft,
 * so it is kept there. Everywhere else, and on the first check after the app is
 * opened, it is cleared so the next person on the phone sees nothing.
 */
export function shouldForgetOnExpiry({
  owner,
  pathname,
  firstCheck,
}: {
  owner: string | null;
  pathname: string;
  firstCheck: boolean;
}): boolean {
  if (!owner) return false; // a guest's own draft and recents
  if (firstCheck) return true;
  return !(pathname === '/order' || pathname.startsWith('/order/'));
}
