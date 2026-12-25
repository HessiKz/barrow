import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { e2eBaseUrl } from '../base-url';
import { signedIn } from './session';

/**
 * Final sweep of every page under src/app on the staging server, at 390x844. Each page is opened
 * once and checked for status, settling, console and network errors, sideways scroll, Latin
 * digits, broken text and empty content; a screenshot is kept. Then: layout shift, load times,
 * reduced motion, fonts, and the manifest, service worker and icons. Accounts and ids come from
 * the staging seed (docs/redesign/STAGING.md). Run in groups with --grep, e.g. '\[customer\]'.
 */
const BASE = e2eBaseUrl();
const ORIGIN = new URL(BASE).origin;
const SHOTS = '/var/tmp/barrow-shots/v2/final/sweep';
const RESULTS = path.join(SHOTS, '_results.jsonl');
const APP = path.resolve(__dirname, '../../src/app');
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

fs.mkdirSync(SHOTS, { recursive: true });

const pad = (n: number) => String(n).padStart(12, '0');
const uid = (n: number) => `10000000-0000-4000-8000-${pad(n)}`;
const oid = (n: number) => `20000000-0000-4000-8000-${pad(n)}`;
const tid = (n: number) => `30000000-0000-4000-8000-${pad(n)}`;
/** Vehicle of courier 09000000021 (courier_vehicles). */
const VEH21 = '6a8736ce-087e-4931-9c8a-d91f9aee2d37';

const ADMIN = '09000000001';
const CUST = '09000000011';
const CUST_EMPTY = '09000000013';
/** Courier phone for a seed number: 21 -> 09000000021. */
const C = (n: number) => `0900000${String(n).padStart(4, '0')}`;

type Role = 'anon' | 'customer' | 'courier' | 'admin';
type Row = {
  role: Role;
  route: string;
  path: string;
  phone?: string;
  tag?: string;
  notFound?: boolean;
  /** Middleware sends a signed-out visitor to this sign-in page with ?next=. */
  redirect?: string;
  /** Account pages open a sign-in sheet over the page instead of redirecting. */
  signInSheet?: boolean;
};

const anon = (route: string, p: string, extra: Partial<Row> = {}): Row => ({ role: 'anon', route, path: p, ...extra });
const cust = (route: string, p: string, tag?: string, phone = CUST): Row => ({ role: 'customer', route, path: p, phone, tag });
const cour = (phone: string, route: string, p: string, tag?: string): Row => ({ role: 'courier', route, path: p, phone, tag });
const adm = (route: string, p: string, tag?: string): Row => ({ role: 'admin', route, path: p, phone: ADMIN, tag });

/** Routes that draw a map (tiles load slowly on staging, so wait for the network to go quiet). */
const MAP_ROUTES = new Set(['/order', '/order/track/[id]', '/courier/radar', '/courier/orders/[id]', '/admin/map', '/admin/map/[id]']);

const ROWS: Row[] = [
  // Signed out
  anon('/', '/'),
  anon('/dashboard', '/dashboard'),
  anon('/login', '/login'),
  anon('/courier-login', '/courier-login'),
  anon('/register', '/register'),
  anon('/order', '/order'),
  anon('/customer/wallet', '/customer/wallet', { signInSheet: true, tag: 'sign-in-sheet' }),
  anon('/courier/earnings', '/courier/earnings', { redirect: '/courier-login', tag: 'protected' }),
  anon('/admin/orders', '/admin/orders', { redirect: '/login', tag: 'protected' }),
  anon('/payment/callback', '/payment/callback'),
  anon('/_sweep-unknown-page', '/_sweep-unknown-page', { notFound: true, tag: 'unknown' }),

  // Customer 09000000011 (orders in several states, tickets) and 09000000013 (nothing yet)
  cust('/dashboard', '/dashboard'),
  cust('/customer/notifications', '/customer/notifications'),
  cust('/customer/orders', '/customer/orders'),
  cust('/customer/orders', '/customer/orders', 'empty', CUST_EMPTY),
  cust('/customer/orders/[id]', `/customer/orders/${oid(1)}`, 'placed'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(5)}`, 'matched'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(8)}`, 'in-transit'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(7)}`, 'weight-dispute'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(10)}`, 'delivered'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(14)}`, 'closed'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(15)}`, 'cancelled'),
  cust('/customer/orders/[id]', `/customer/orders/${oid(19)}`, 'cancelled-paid-refund'),
  cust('/customer/settings', '/customer/settings'),
  cust('/customer/settings/phone', '/customer/settings/phone'),
  cust('/customer/support', '/customer/support'),
  cust('/customer/support/new', '/customer/support/new'),
  cust('/customer/support/[id]', `/customer/support/${tid(1)}`, 'open'),
  cust('/customer/support/[id]', `/customer/support/${tid(2)}`, 'answered'),
  cust('/customer/terms', '/customer/terms'),
  cust('/customer/wallet', '/customer/wallet'),
  cust('/order/details', '/order/details'),
  cust('/order/placed', `/order/placed?id=${oid(1)}`),
  cust('/order/payment', '/order/payment'),
  cust('/order/dispute/[id]', `/order/dispute/${oid(7)}`),
  cust('/order/track/[id]', `/order/track/${oid(8)}`, 'in-transit'),

  // Courier 09000000021 (approved, four_wheel) and other approved couriers for their own orders
  cour(C(21), '/courier', '/courier'),
  cour(C(21), '/courier/about', '/courier/about'),
  cour(C(21), '/courier/earnings', '/courier/earnings'),
  cour(C(21), '/courier/history', '/courier/history'),
  cour(C(21), '/courier/notifications', '/courier/notifications'),
  cour(C(21), '/courier/orders', '/courier/orders'),
  cour(C(21), '/courier/orders/[id]', `/courier/orders/${oid(5)}`, 'matched'),
  cour(C(21), '/courier/orders/[id]', `/courier/orders/${oid(10)}`, 'delivered'),
  cour(C(21), '/courier/orders/[id]', `/courier/orders/${oid(14)}`, 'closed'),
  cour(C(22), '/courier/orders/[id]', `/courier/orders/${oid(6)}`, 'picked-up'),
  cour(C(22), '/courier/orders/[id]/deliver', `/courier/orders/${oid(6)}/deliver`),
  cour(C(23), '/courier/orders/[id]', `/courier/orders/${oid(7)}`, 'weight-dispute'),
  cour(C(23), '/courier/orders/[id]/dispute', `/courier/orders/${oid(7)}/dispute`),
  cour(C(24), '/courier/orders/[id]', `/courier/orders/${oid(8)}`, 'in-transit'),
  cour(C(31), '/courier/orders/[id]', `/courier/orders/${oid(16)}`, 'in-transit-price-raised'),
  cour(C(30), '/courier/orders', '/courier/orders', 'empty'),
  cour(C(30), '/courier/history', '/courier/history', 'empty'),
  cour(C(21), '/courier/profile', '/courier/profile'),
  cour(C(21), '/courier/radar', '/courier/radar'),
  cour(C(21), '/courier/settings', '/courier/settings'),
  cour(C(21), '/courier/settings/bank', '/courier/settings/bank'),
  cour(C(21), '/courier/settings/phone', '/courier/settings/phone'),
  cour(C(21), '/courier/support', '/courier/support'),
  cour(C(21), '/courier/support/new', '/courier/support/new'),
  cour(C(21), '/courier/support/[id]', `/courier/support/${tid(3)}`, 'open'),
  cour(C(21), '/courier/support/[id]', `/courier/support/${tid(5)}`, 'closed'),
  cour(C(21), '/courier/terms', '/courier/terms'),
  cour(C(21), '/courier/vehicles', '/courier/vehicles'),
  cour(C(21), '/courier/vehicles/[id]', `/courier/vehicles/${VEH21}`),

  // Couriers who are not approved yet: pending (25, 29), rejected (26), no profile (28)
  cour(C(25), '/courier/kyc/pending', '/courier/kyc/pending'),
  cour(C(25), '/courier/register/sent', '/courier/register/sent'),
  cour(C(26), '/courier/kyc/rejected', '/courier/kyc/rejected'),
  cour(C(28), '/courier/register/documents', '/courier/register/documents'),
  cour(C(28), '/courier/register/kyc', '/courier/register/kyc'),
  cour(C(28), '/courier/register/terms', '/courier/register/terms'),
  cour(C(29), '/courier/register/guardian', '/courier/register/guardian'),

  // Admin 09000000001 (admin pages are not checked for Latin digits)
  adm('/admin', '/admin'),
  adm('/admin/orders', '/admin/orders'),
  adm('/admin/orders/[id]', `/admin/orders/${oid(8)}`),
  adm('/admin/map', '/admin/map'),
  adm('/admin/map/[id]', `/admin/map/${uid(21)}`),
  adm('/admin/disputes', '/admin/disputes'),
  adm('/admin/couriers', '/admin/couriers'),
  adm('/admin/couriers/[id]', `/admin/couriers/${uid(21)}`),
  adm('/admin/kyc', '/admin/kyc'),
  adm('/admin/customers', '/admin/customers'),
  adm('/admin/pricing', '/admin/pricing'),
  adm('/admin/commissions', '/admin/commissions'),
  adm('/admin/payments', '/admin/payments'),
  adm('/admin/wallets', '/admin/wallets'),
  adm('/admin/chats', '/admin/chats'),
  adm('/admin/support', '/admin/support'),
  adm('/admin/support/[id]', `/admin/support/${tid(3)}`),
  adm('/admin/notifications', '/admin/notifications'),
  adm('/admin/terms', '/admin/terms'),
  adm('/admin/users', '/admin/users'),
  adm('/admin/settings', '/admin/settings'),
  adm('/admin/profile', '/admin/profile'),
];

/** Every page.tsx under src/app as a route pattern, except /dev/ui. */
function pageRoutes(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'page.tsx') files.push(p);
    }
  };
  walk(APP);
  return files
    .map((f) => {
      const segs = path.relative(APP, path.dirname(f)).split(path.sep).filter((s) => s && !(s.startsWith('(') && s.endsWith(')')));
      return '/' + segs.join('/');
    })
    .filter((r) => r !== '/dev/ui');
}

// ---------------------------------------------------------------- session plumbing

let B: Browser;
const ctxs = new Map<string, Promise<BrowserContext>>();

test.beforeAll(async ({ browser }) => {
  B = browser;
});
test.afterAll(async () => {
  for (const p of ctxs.values()) (await p).close().catch(() => {});
});

/** A signed-out context with the same device, locale and outside-host blocking as signedIn(). */
async function anonCtx(): Promise<BrowserContext> {
  const ctx = await B.newContext({
    baseURL: BASE,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    serviceWorkers: 'block',
  });
  await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal{display:none}';
      document.head.append(style);
    });
  });
  await ctx.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
  return ctx;
}

/** Shared signed-in context per phone (sign-in is rate limited on staging). */
function ctxFor(row: Row): Promise<BrowserContext> {
  const key = row.phone ?? 'anon';
  let p = ctxs.get(key);
  if (!p) {
    p = row.phone ? signedIn(B, row.phone, row.role === 'courier' ? 'courier' : 'customer') : anonCtx();
    ctxs.set(key, p);
  }
  return p;
}

// ---------------------------------------------------------------- in-page checks

/** Null when settled; otherwise a description of the first visible skeleton, spinner or busy box. Runs in the page. */
function busyDescription(): string | null {
  const vis = (el: Element) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const el = [
    ...document.querySelectorAll('[class*="ui-skeleton"], [class*="spinner"], [class*="Spinner"], [aria-busy="true"]'),
  ].find(vis);
  if (el) return `${el.tagName.toLowerCase()} class="${(el.getAttribute('class') ?? '').slice(0, 80)}" aria-busy="${el.getAttribute('aria-busy') ?? ''}"`;
  if ((document.body.innerText || '').includes('در حال بارگذاری')) return 'loading text';
  return null;
}

/** Visible text and layout facts for one page. Runs in the page. */
function domReport() {
  let text = document.body.innerText || '';
  // The map credit (© OpenStreetMap, OpenMapTiles) is excluded from the digit check.
  for (const el of document.querySelectorAll<HTMLElement>('.bx-map-attrib, [class*="attrib"]')) {
    const t = el.innerText;
    if (t) text = text.split(t).join('');
  }
  const main = (document.querySelector('main') ?? document.body) as HTMLElement;
  const mainText = main.innerText.trim();
  const digits = text.match(/.{0,14}[0-9]+.{0,14}/g) ?? [];
  const bad = text.match(/.{0,12}\b(undefined|NaN|null)\b.{0,12}|.{0,12}\[object.{0,12}/g) ?? [];
  return {
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    digits: digits.slice(0, 6),
    bad: bad.slice(0, 6),
    mainLen: mainText.length,
    loading: text.includes('در حال بارگذاری'),
    url: location.pathname + location.search,
  };
}

// ---------------------------------------------------------------- network and console watch

type Hit = { status: number; path: string };

function pathOf(u: string): string {
  try {
    return new URL(u).pathname;
  } catch {
    return u;
  }
}

function watch(page: Page) {
  const log = { http: [] as Hit[], failed: [] as string[], aborted: [] as string[], console: [] as string[], uncaught: [] as string[] };
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (u.origin === ORIGIN && r.status() >= 400) log.http.push({ status: r.status(), path: u.pathname });
  });
  page.on('requestfailed', (r) => {
    const u = new URL(r.url());
    if (u.origin !== ORIGIN) return;
    const text = `${r.method()} ${u.pathname} ${r.failure()?.errorText ?? ''}`.trim();
    // Prefetches cancelled when the page moves on are not 4xx or 5xx answers.
    if (/ERR_ABORTED/.test(text)) log.aborted.push(text);
    else log.failed.push(text);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location().url;
    // Outside hosts are aborted on purpose by the session helper; their console noise is not a fault.
    if (loc && !LOOPBACK.has(new URL(loc, ORIGIN).hostname)) return;
    // The same failed request is already in log.http with its status.
    if (/Failed to load resource/.test(m.text())) return;
    log.console.push(m.text().slice(0, 300) + (loc ? ` @${pathOf(loc)}` : ''));
  });
  page.on('pageerror', (e) => log.uncaught.push(e.message.slice(0, 300)));
  return log;
}

/** Same-origin 401s a signed-out visitor gets from a private API. Anything else is a fault. */
const SIGNED_OUT_401 = new Map([
  ['/api/auth/me', 'signed-out session check answers 401'],
  ['/api/referral', 'referral card on the sign-up page asks for the signed-in referral; a guest gets 401'],
  ['/api/wallet', 'wallet data needs a session; a guest gets 401 behind the sign-in sheet'],
  ['/api/transactions', 'wallet history needs a session; a guest gets 401 behind the sign-in sheet'],
]);

/** The only same-origin failures that are expected, with the reason. */
function expectedFor(row: Row, h: Hit): string | null {
  if (row.notFound && h.status === 404 && h.path === row.path) return 'unknown URL answers 404 (the 404 page)';
  if (row.role === 'anon' && h.status === 401) return SIGNED_OUT_401.get(h.path) ?? null;
  // Courier 09000000028 has no profile yet: the API answers 404 and the registration pages send it to the KYC step.
  if (row.route.startsWith('/courier/register') && h.status === 404 && h.path === '/api/courier/profile') {
    return 'no courier profile yet (09000000028): API answers 404; the registration page guards to the KYC step';
  }
  return null;
}

function slug(row: Row): string {
  const base = row.route.replace(/^\//, '').replace(/\[id\]/g, 'id').replace(/\//g, '-') || 'home';
  return `${row.role}-${base}${row.tag ? `-${row.tag}` : ''}`;
}

function record(obj: unknown) {
  fs.appendFileSync(RESULTS, JSON.stringify(obj) + '\n');
}

// ---------------------------------------------------------------- the per-page sweep

const title = (row: Row) => `[${row.role}] ${row.route}${row.tag ? ` (${row.tag})` : ''} ${row.path}`;

async function sweep(row: Row) {
  test.setTimeout(150_000);
  const ctx = await ctxFor(row);
  const page = await ctx.newPage();
  const log = watch(page);
  const faults: string[] = [];
  const t0 = Date.now();

  const resp = await page.goto(row.path, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch((e) => {
    faults.push(`navigation failed: ${String(e.message).slice(0, 160)}`);
    return null;
  });
  const status = resp?.status() ?? 0;

  const expected: string[] = [];
  const busy = await expect.poll(() => page.evaluate(busyDescription), { timeout: 10_000, intervals: [250] }).toBeNull().then(
    () => null,
    () => page.evaluate(busyDescription),
  );
  // A spinner while the page waits for another person (the sender's decision) is the intended state.
  const waitingOnOther = busy?.includes('ui-spinner') && (await page.getByText('منتظر تصمیم فرستنده').count()) > 0;
  const settled = busy === null || Boolean(waitingOnOther);
  if (waitingOnOther) expected.push('spinner while waiting for the sender to decide (intended waiting state)');
  else if (!settled) faults.push(`still busy after 10 s: ${busy}`);
  if (MAP_ROUTES.has(row.route)) await page.waitForLoadState('networkidle', { timeout: 25_000 }).catch(() => {});
  await page.waitForTimeout(400);

  const dom = await page.evaluate(domReport);
  const shot = path.join(SHOTS, `${slug(row)}.png`);
  await page.screenshot({ path: shot, fullPage: true });

  if (row.notFound) {
    if (status !== 404) faults.push(`HTTP ${status}, expected 404`);
  } else if (status === 0 || status >= 400) {
    faults.push(`HTTP ${status}`);
  }
  if (row.signInSheet) {
    const sheet = await page.getByText('ورود به بارو').first().isVisible().catch(() => false);
    if (!sheet) faults.push('sign-in sheet not shown to a signed-out visitor');
  }
  if (row.redirect) {
    const u = new URL(page.url());
    if (u.pathname !== row.redirect || !u.searchParams.has('next')) faults.push(`expected sign-in redirect to ${row.redirect}?next=, ended at ${u.pathname}${u.search}`);
  }

  for (const h of log.http) {
    const why = expectedFor(row, h);
    if (why) expected.push(`${h.status} ${h.path}: ${why}`);
    else faults.push(`same-origin HTTP ${h.status} ${h.path}`);
  }
  faults.push(...log.failed.map((f) => `same-origin request failed: ${f}`));
  expected.push(...log.aborted.map((a) => `${a}: cancelled client request (prefetch), not a 4xx or 5xx`));
  faults.push(...log.console.map((c) => `console error: ${c}`));
  faults.push(...log.uncaught.map((u) => `uncaught exception: ${u}`));
  if (dom.scrollW !== dom.clientW) faults.push(`sideways scroll: scrollWidth ${dom.scrollW}, clientWidth ${dom.clientW}`);
  if (row.role !== 'admin' && dom.digits.length) faults.push(`Latin digits in visible text: ${dom.digits.join(' | ')}`);
  if (dom.bad.length) faults.push(`broken text: ${dom.bad.join(' | ')}`);
  if (dom.mainLen === 0) faults.push('empty main content');

  record({ title: title(row), status, finalPath: dom.url, ms: Date.now() - t0, settled, shot, expected, faults });
  await page.close();
  expect(faults, `${row.path} (final ${dom.url})`).toEqual([]);
}

test.describe('[anon] signed out', () => {
  for (const row of ROWS.filter((r) => r.role === 'anon')) test(title(row), () => sweep(row));
});
test.describe('[customer] signed in as 09000000011 or 09000000013', () => {
  for (const row of ROWS.filter((r) => r.role === 'customer')) test(title(row), () => sweep(row));
});
test.describe('[courier] signed in as approved and not-yet-approved couriers', () => {
  for (const row of ROWS.filter((r) => r.role === 'courier')) test(title(row), () => sweep(row));
});
test.describe('[admin] signed in as 09000000001 (Latin digits not checked)', () => {
  for (const row of ROWS.filter((r) => r.role === 'admin')) test(title(row), () => sweep(row));
});

// ---------------------------------------------------------------- coverage

test('coverage: every page.tsx under src/app has a row, and shot names are unique', () => {
  const routes = pageRoutes();
  const have = new Set(ROWS.map((r) => r.route));
  const missing = routes.filter((r) => !have.has(r));
  const names = ROWS.map(slug);
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  record({ title: 'coverage', pages: routes.length, rows: ROWS.length, byRole: ['anon', 'customer', 'courier', 'admin'].map((r) => `${r}:${ROWS.filter((x) => x.role === r).length}`) });
  expect(missing, 'page.tsx without a row').toEqual([]);
  expect(dupes, 'duplicate screenshot names').toEqual([]);
});

// ---------------------------------------------------------------- a. layout shift, cold loads

const CLS_INIT = `(() => {
  window.__cls = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
  }).observe({ type: 'layout-shift', buffered: true });
})()`;

const LCP_INIT = `(() => {
  window.__lcp = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__lcp = e.startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
})()`;

type Who = 'anon' | 'customer' | 'courier';

/** A brand-new context (cold cache) for one cold load. The caller closes it. */
async function coldContext(who: Who): Promise<BrowserContext> {
  if (who === 'anon') return anonCtx();
  return signedIn(B, who === 'courier' ? C(21) : CUST, who);
}

const CLS_CASES: { name: string; who: Who; path: string }[] = [
  { name: '/dashboard signed out', who: 'anon', path: '/dashboard' },
  { name: '/dashboard signed in', who: 'customer', path: '/dashboard' },
  { name: '/courier signed in', who: 'courier', path: '/courier' },
  { name: '/customer/orders signed in', who: 'customer', path: '/customer/orders' },
];

for (const c of CLS_CASES) {
  test(`a. layout shift cold load: ${c.name}`, async () => {
    test.setTimeout(120_000);
    const ctx = await coldContext(c.who);
    const page = await ctx.newPage();
    await page.addInitScript(CLS_INIT);
    await page.goto(c.path, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect.poll(() => page.evaluate(busyDescription), { timeout: 10_000, intervals: [250] }).toBeNull().catch(() => {});
    await page.waitForTimeout(3_000);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    record({ title: `a. CLS ${c.name}`, cls: Number(cls.toFixed(4)), final: new URL(page.url()).pathname });
    await ctx.close();
    expect(cls, `CLS ${c.name}`).toBeLessThanOrEqual(0.1);
  });
}

// ---------------------------------------------------------------- b. TTFB and LCP

const LOAD_CASES: { name: string; who: Who; path: string }[] = [
  { name: '/dashboard signed in', who: 'customer', path: '/dashboard' },
  { name: '/courier signed in', who: 'courier', path: '/courier' },
  { name: '/customer/orders signed in', who: 'customer', path: '/customer/orders' },
  { name: '/order signed out', who: 'anon', path: '/order' },
  { name: '/order/track/[id] signed in', who: 'customer', path: `/order/track/${oid(8)}` },
];

for (const c of LOAD_CASES) {
  test(`b. TTFB and LCP cold load: ${c.name}`, async () => {
    test.setTimeout(120_000);
    const ctx = await coldContext(c.who);
    const page = await ctx.newPage();
    await page.addInitScript(LCP_INIT);
    const t0 = Date.now();
    await page.goto(c.path, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect.poll(() => page.evaluate(busyDescription), { timeout: 10_000, intervals: [250] }).toBeNull().catch(() => {});
    await page.waitForTimeout(3_000);
    const m = await page.evaluate(() => ({
      ttfb: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).responseStart,
      lcp: (window as unknown as { __lcp: number }).__lcp,
    }));
    record({ title: `b. ${c.name}`, ttfbMs: Math.round(m.ttfb), lcpMs: Math.round(m.lcp), domContentMs: Date.now() - t0 });
    await ctx.close();
    expect(m.lcp, `LCP ${c.name}`).toBeGreaterThan(0);
  });
}

// ---------------------------------------------------------------- c. reduced motion

const MOTION_ROWS: Row[] = [cust('/dashboard', '/dashboard'), cust('/order/placed', `/order/placed?id=${oid(1)}`), cour(C(21), '/courier/radar', '/courier/radar')];

for (const row of MOTION_ROWS) {
  test(`c. reduced motion: ${row.path}`, async () => {
    test.setTimeout(120_000);
    const ctx = await ctxFor(row);
    const page = await ctx.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(row.path, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect.poll(() => page.evaluate(busyDescription), { timeout: 10_000, intervals: [250] }).toBeNull().catch(() => {});
    await page.waitForTimeout(1_000);
    const r = await page.evaluate(() => {
      const infinite = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity);
      const text = ((document.querySelector('main') ?? document.body) as HTMLElement).innerText.trim().length;
      return {
        infinite: infinite.map((a) => {
          const name = (a as CSSAnimation).animationName || a.constructor.name;
          const el = (a.effect as KeyframeEffect | null)?.target as Element | null | undefined;
          return `${name} on ${el?.tagName.toLowerCase() ?? '?'}.${String(el?.className ?? '').slice(0, 60)}`;
        }),
        total: document.getAnimations().length,
        textLen: text,
      };
    });
    record({ title: `c. reduced motion ${row.path}`, ...r });
    await page.close();
    expect(r.infinite, `running infinite animations on ${row.path}`).toEqual([]);
    expect(r.textLen, `content on ${row.path}`).toBeGreaterThan(0);
  });
}

// ---------------------------------------------------------------- d. fonts

/** Font families that actually draw text, from the browser's own font matching (CDP). */
async function fontsUsed(page: Page): Promise<Record<string, number>> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *' });
  const counts: Record<string, number> = {};
  for (const nodeId of nodeIds.slice(0, 3000)) {
    try {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      for (const f of fonts) counts[f.familyName] = (counts[f.familyName] ?? 0) + f.glyphCount;
    } catch {
      // A node that is not rendered has no fonts.
    }
  }
  await cdp.detach();
  return counts;
}

const FONT_ROWS: Row[] = [
  anon('/login', '/login'),
  anon('/order', '/order'),
  cust('/dashboard', '/dashboard'),
  cust('/customer/orders', '/customer/orders'),
  cour(C(21), '/courier', '/courier'),
  adm('/admin', '/admin'),
  adm('/admin/orders', '/admin/orders'),
];

for (const row of FONT_ROWS) {
  test(`d. fonts: ${title(row)}`, async () => {
    test.setTimeout(120_000);
    const ctx = await ctxFor(row);
    const page = await ctx.newPage();
    await page.goto(row.path, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect.poll(() => page.evaluate(busyDescription), { timeout: 10_000, intervals: [250] }).toBeNull().catch(() => {});
    await page.waitForTimeout(500);
    const counts = await fontsUsed(page);
    const families = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const vazir = families.filter(([f]) => /vazirmatn/i.test(f));
    const others = families.filter(([f]) => !/vazirmatn/i.test(f));
    record({ title: `d. fonts ${row.path}`, role: row.role, families, vazirGlyphs: vazir.reduce((n, [, g]) => n + g, 0) });
    await page.close();
    if (row.role === 'admin') {
      expect(vazir.length, `Vazirmatn used on ${row.path}`).toBeGreaterThan(0);
      expect(others.map(([f]) => f), `non-Vazirmatn fonts on admin ${row.path}`).toEqual([]);
    } else {
      expect(vazir.map(([f]) => f), `Vazirmatn used outside admin on ${row.path}`).toEqual([]);
    }
  });
}

// ---------------------------------------------------------------- e. manifest, service worker, icons

test('e. manifest, service worker and icons answer 200', async () => {
  test.setTimeout(120_000);
  const ctx = await anonCtx();
  const statuses: Record<string, number> = {};
  for (const p of ['/manifest', '/manifest.webmanifest', '/sw.js']) statuses[p] = (await ctx.request.get(p)).status();
  const manifest = (await (await ctx.request.get('/manifest.webmanifest')).json()) as { icons?: { src: string }[] };
  const icons = manifest.icons ?? [];
  for (const ic of icons) statuses[ic.src] = (await ctx.request.get(ic.src)).status();
  await ctx.close();
  record({ title: 'e. manifest, service worker, icons', statuses, iconCount: icons.length });
  expect(statuses['/manifest.webmanifest'], 'manifest').toBe(200);
  expect(statuses['/sw.js'], 'service worker').toBe(200);
  expect(icons.length, 'icons listed in manifest').toBeGreaterThan(0);
  for (const ic of icons) expect(statuses[ic.src], `icon ${ic.src}`).toBe(200);
});
