import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth/session';
import {
  decideAuthRedirect,
  requiredRoleForPath,
  shouldRewriteRootToSenderApp,
} from '@/lib/auth/session-guard';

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
  const path = request.nextUrl.pathname;
  const requiredRole = requiredRoleForPath(path);

  const session = await getSession(request);
  const role = session?.role ?? null;
  if (shouldRewriteRootToSenderApp(path, role)) {
    const dest = new URL(request.url);
    dest.pathname = '/dashboard';
    dest.search = request.nextUrl.search;
    dest.hash = '';
    return NextResponse.rewrite(dest);
  }
  const dest = decideAuthRedirect(path, role, requiredRole);
  if (!dest) return NextResponse.next();
  return NextResponse.redirect(absoluteUrl(request, dest));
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
    '/courier/:path*',
    '/admin/:path*',
  ],
};
