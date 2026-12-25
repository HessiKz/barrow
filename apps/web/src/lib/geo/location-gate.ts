const bare = (pathname: string) => (pathname || '').split(/[?#]/)[0].replace(/\/+$/, '');

/** The courier app. Matched on whole segments, so `/courier-login` is not part of it. */
export function isCourierPath(pathname: string): boolean {
  const path = bare(pathname);
  return path === '/courier' || path.startsWith('/courier/');
}

/**
 * Screens that ask for the position on arrival and cover themselves without it:
 * a trip only. Home asks when the courier goes online, the radar while online.
 */
export function shouldAskLocation(pathname: string): boolean {
  const path = bare(pathname);
  return /^\/courier\/orders\/[^/]+/.test(path);
}
