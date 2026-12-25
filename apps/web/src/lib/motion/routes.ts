/** Which way a navigation goes, so the page transition can explain it. */
export type NavDirection = 'forward' | 'back' | 'tab';

/** Dock and sidebar destinations: moving between them cross-fades. */
const TABS = [
  '/dashboard',
  '/customer/orders',
  '/customer/wallet',
  '/customer/settings',
  '/courier',
  '/courier/history',
  '/courier/earnings',
  '/courier/profile',
];

const WIZARDS = [
  ['/order', '/order/details', '/order/placed'],
  ['/courier/register/kyc', '/courier/register/documents', '/courier/register/terms', '/courier/kyc/pending'],
  ['/login', '/courier-login'],
];

export function normalizePath(path: string): string {
  const bare = path.split('?')[0]?.split('#')[0] || '/';
  return bare.length > 1 && bare.endsWith('/') ? bare.slice(0, -1) : bare;
}

const depth = (path: string) => path.split('/').filter(Boolean).length;

export function navDirection(from: string, to: string): NavDirection {
  const a = normalizePath(from);
  const b = normalizePath(to);
  if (a === b) return 'tab';
  if (TABS.includes(a) && TABS.includes(b)) return 'tab';
  for (const steps of WIZARDS) {
    const i = steps.indexOf(a);
    const j = steps.indexOf(b);
    if (i >= 0 && j >= 0) return j > i ? 'forward' : 'back';
  }
  // Starting a new order always goes forward, wherever it starts from.
  if (b === '/order' && !a.startsWith('/order')) return 'forward';
  if (TABS.includes(b)) return 'back';
  if (a.startsWith('/admin') && b.startsWith('/admin')) {
    if (depth(a) === depth(b)) return 'tab';
  }
  return depth(b) < depth(a) ? 'back' : 'forward';
}
