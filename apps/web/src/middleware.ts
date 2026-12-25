import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { decideAuthRedirect, loginReturnQuery, requiredRoleForPath } from '@/lib/auth/session-guard';
import { isBogusServerAction } from '@/lib/http/bogus-action';

/**
 * Hosts this app is allowed to redirect to. Anything else in X-Forwarded-Host
 * is ignored, so a spoofed header can't turn our login redirect into an open
 * redirect to an attacker's domain.
 */
const allowedHosts = (process.env.APP_HOSTS ?? 'ai-barrow.ir,localhost')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);

/**
 * Behind a reverse proxy, `request.url` reports this server's internal origin
 * (http://localhost:3000) rather than the address the visitor used, so an
 * absolute redirect built from it sends real users to their own machine.
 * Rebuild it from the proxy's forwarded headers, but only for known hosts.
 */
function absoluteUrl(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = '';

  const forwarded = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (forwarded && allowedHosts.includes(forwarded.split(':')[0])) {
    const [hostname, port] = forwarded.split(':');
    url.protocol = `${request.headers.get('x-forwarded-proto') ?? 'https'}:`;
    // Assign hostname and port separately: the URL `host` setter leaves the
    // existing port in place when the value it's given has none, which would
    // otherwise leak the internal :3000 into the redirect.
    url.hostname = hostname;
    url.port = port ?? '';
  }
  return url;
}

export async function middleware(request: NextRequest) {
  if (isBogusServerAction(request.method, request.headers.get('next-action'))) {
    return new NextResponse(null, { status: 400 });
  }

  const path = request.nextUrl.pathname;
  const requiredRole = requiredRoleForPath(path);

  const session = await getSession(request);
  const dest = decideAuthRedirect(path, session?.role ?? null, requiredRole);
  if (!dest) return NextResponse.next();
  const url = absoluteUrl(request, dest);
  url.search = loginReturnQuery(dest, path, request.nextUrl.search);
  const response = NextResponse.redirect(url);
  // Redirect target depends on the session cookie; never cache across role switches.
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: [
    '/',
    '/login',
    '/courier-login',
    '/dashboard',
    '/dashboard/:path*',
    '/customer/:path*',
    '/order',
    '/order/:path*',
    '/register',
    '/register/:path*',
    '/courier',
    '/courier/:path*',
    '/admin/:path*',
  ],
};
