/**
 * Map pin, confirm flow, traffic overlay, Tehran address normalisation, and
 * courier 401 Back-navigation checks against staging (http://localhost:13000).
 *
 * Run via:
 *   scripts/staging/heavy.sh -t 120 pnpm --dir apps/web exec playwright test e2e/map-pin.spec.ts
 */
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { e2eBaseUrl } from './base-url';

const BASE = e2eBaseUrl();
const PASSWORD = 'Staging123';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { encodeTrafficTile } = require(path.resolve(__dirname, '../../../scripts/staging/stub-traffic.js')) as {
  encodeTrafficTile: (z: number, x: number, y: number) => Buffer;
};

test.use({
  baseURL: BASE,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'fa-IR',
  timezoneId: 'Asia/Tehran',
  serviceWorkers: 'block',
  launchOptions: {
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  },
});

test.describe.configure({ timeout: 120_000 });
const see = expect.configure({ timeout: 25_000 });

async function prep(page: Page) {
  page.setDefaultTimeout(45_000);
  await page.context().route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal{display:none}';
      document.head.append(style);
    });
  });
}

async function waitForMapReady(page: Page) {
  await see(page.locator('.map-shell.is-ready')).toBeVisible();
  await page.waitForTimeout(400);
}

async function readDraft(page: Page) {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem('barrow.order-draft') ?? '{}').state ?? {});
}

async function dragFrom(page: Page, x: number, y: number, dx: number, dy: number, steps = 10) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

test('pin tip sits on map centre, map size stays constant while address loads, no movement on load/zoom, and drag on pin moves map', async ({
  page,
}) => {
  await prep(page);

  const reverseRequests: Array<{ lat: number; lng: number }> = [];
  await page.route('**/api/maps/reverse*', async (route) => {
    const url = new URL(route.request().url());
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    reverseRequests.push({ lat, lng });
    // Delay slightly so we can measure the map before and after the address arrives.
    await new Promise((r) => setTimeout(r, 450));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        label: 'خیابان انقلاب اسلامی',
        address: 'منطقه ۱۱، tehran',
        lat,
        lng,
      }),
    });
  });

  // Record every lift transition of the pin from page creation.
  await page.addInitScript(() => {
    const w = window as unknown as { __pinLifts: number };
    w.__pinLifts = 0;
    const attach = () => {
      const pin = document.querySelector<HTMLElement>('.ui-map-pin');
      if (!pin) return false;
      new MutationObserver(() => {
        if (pin.dataset.lifted === 'true') w.__pinLifts += 1;
      }).observe(pin, { attributes: true, attributeFilter: ['data-lifted'] });
      return true;
    };
    const obs = new MutationObserver(() => {
      if (attach()) obs.disconnect();
    });
    document.addEventListener('DOMContentLoaded', () => {
      if (!attach()) obs.observe(document.body, { childList: true, subtree: true });
    });
  });

  await page.goto('/order');
  await waitForMapReady(page);

  // Measure map dimensions while address is loading.
  const mapShell = page.locator('.map-shell');
  const boxBefore = await mapShell.boundingBox();
  expect(boxBefore).not.toBeNull();

  // Wait for reverse-geocoded address to render and verify "tehran" -> "تهران".
  await see(page.getByText('خیابان انقلاب اسلامی')).toBeVisible();
  await see(page.getByText('منطقه ۱۱، تهران')).toBeVisible();
  await expect(page.getByText(/tehran/i)).toHaveCount(0);

  // Map size must stay identical while and after the address loads.
  const boxAfter = await mapShell.boundingBox();
  expect(boxAfter).not.toBeNull();
  expect(Math.abs(boxAfter!.width - boxBefore!.width)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(boxAfter!.height - boxBefore!.height)).toBeLessThanOrEqual(0.5);

  // Pin tip (svg bottom-centre) must sit on the map centre within 0.5 px.
  const geom = await page.evaluate(() => {
    const mapRect = document.querySelector('.map-shell')!.getBoundingClientRect();
    const svgRect = document.querySelector('.ui-map-pin svg')!.getBoundingClientRect();
    return {
      dx: Math.abs(svgRect.left + svgRect.width / 2 - (mapRect.left + mapRect.width / 2)),
      dy: Math.abs(svgRect.bottom - (mapRect.top + mapRect.height / 2)),
    };
  });
  expect(geom.dx).toBeLessThanOrEqual(0.5);
  expect(geom.dy).toBeLessThanOrEqual(0.5);

  // No pin lift on initial load.
  const liftsAfterLoad = await page.evaluate(() => (window as unknown as { __pinLifts: number }).__pinLifts);
  expect(liftsAfterLoad).toBe(0);

  // Zoom in and out via the +/- buttons: pin must not lift or move.
  await page.getByRole('button', { name: 'بزرگنمایی' }).click();
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: 'کوچک‌نمایی' }).click();
  await page.waitForTimeout(350);
  const liftsAfterZoom = await page.evaluate(() => (window as unknown as { __pinLifts: number }).__pinLifts);
  expect(liftsAfterZoom).toBe(0);

  // Drag starting directly on the pin head must move the map.
  const pinBox = await page.locator('.ui-map-pin svg').boundingBox();
  expect(pinBox).not.toBeNull();
  const reqCountBeforeDrag = reverseRequests.length;
  await dragFrom(page, pinBox!.x + pinBox!.width / 2, pinBox!.y + pinBox!.height / 2, 95, 85);

  await expect.poll(() => reverseRequests.length, { timeout: 10_000 }).toBeGreaterThan(reqCountBeforeDrag);
  const liftsAfterDrag = await page.evaluate(() => (window as unknown as { __pinLifts: number }).__pinLifts);
  expect(liftsAfterDrag).toBeGreaterThan(0);

  const afterDrag = reverseRequests[reverseRequests.length - 1];
  expect(Math.hypot(afterDrag.lat - 35.6892, afterDrag.lng - 51.389)).toBeGreaterThan(0.0005);
});

test('confirm immediately after a drag stores the dragged point, waits up to 1.5s for geocode, and never stores the previous address', async ({
  page,
}) => {
  await prep(page);

  let mode: 'initial' | 'fast-second' | 'slow-dest' = 'initial';
  await page.route('**/api/maps/reverse*', async (route) => {
    const url = new URL(route.request().url());
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (mode === 'initial') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ label: 'میدان انقلاب', address: 'منطقه ۱۱، tehran', lat, lng }),
      });
      return;
    }
    if (mode === 'fast-second') {
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ label: 'خیابان کارگر شمالی', address: 'منطقه ۶، tehran', lat, lng }),
      });
      return;
    }
    // Slow geocode (> 1.5 s): confirm must fall back to the neutral label after 1.5 s.
    await new Promise((r) => setTimeout(r, 3500));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ label: 'آدرس دیررسیده', address: 'تهران', lat, lng }),
    });
  });

  await page.goto('/order');
  await waitForMapReady(page);
  await see(page.getByText('میدان انقلاب')).toBeVisible();

  const mapBox = await page.locator('.map-shell').boundingBox();
  expect(mapBox).not.toBeNull();
  const cx = mapBox!.x + mapBox!.width / 2;
  const cy = mapBox!.y + mapBox!.height / 2;

  // Part 1: Drag and tap confirm immediately (within the 250 ms debounce window) while geocode is 400 ms.
  mode = 'fast-second';
  await dragFrom(page, cx, cy, 100, 80, 8);
  const confirmOrigin = page.getByRole('button', { name: 'تأیید مبدأ' });
  await confirmOrigin.click();
  await see(confirmOrigin).toHaveAttribute('aria-busy', 'true');
  await page.waitForURL(/step=dest/);

  const draftAfterOrigin = await readDraft(page);
  expect(draftAfterOrigin.origin.label).toBe('خیابان کارگر شمالی');
  expect(draftAfterOrigin.origin.address).toBe('منطقه ۶، تهران');
  expect(Math.hypot(draftAfterOrigin.origin.lat - 35.6892, draftAfterOrigin.origin.lng - 51.389)).toBeGreaterThan(
    0.0005,
  );

  // Part 2: Drag for destination and tap confirm immediately while geocode hangs (> 1.5 s).
  mode = 'slow-dest';
  await dragFrom(page, cx, cy, -110, -70, 8);
  const confirmDest = page.getByRole('button', { name: 'تأیید مقصد' });
  const t0 = Date.now();
  await confirmDest.click();
  await see(confirmDest).toHaveAttribute('aria-busy', 'true');
  await page.waitForURL(/step=service/, { timeout: 6000 });
  const elapsed = Date.now() - t0;
  expect(elapsed).toBeGreaterThanOrEqual(1200);
  expect(elapsed).toBeLessThan(3200);

  const draftAfterDest = await readDraft(page);
  expect(draftAfterDest.destination.label).toBe('مقصد روی نقشه');
  expect(draftAfterDest.destination.address).toBe('');
  // Must never store the previous point's address or coordinates with the new point.
  expect(draftAfterDest.destination.label).not.toBe('خیابان کارگر شمالی');
  expect(draftAfterDest.destination.label).not.toBe('میدان انقلاب');
  expect(
    Math.hypot(
      draftAfterDest.destination.lat - draftAfterOrigin.origin.lat,
      draftAfterDest.destination.lng - draftAfterOrigin.origin.lng,
    ),
  ).toBeGreaterThan(0.0005);
});

test('traffic shows attribution, hides button/lines on tile error + unavailable status, and recovers on 2-minute refresh', async ({
  page,
}) => {
  await prep(page);

  // Allow advancing Date.now() cleanly for the visibilitychange 2-minute refresh check without touching RAF.
  await page.addInitScript(() => {
    const origNow = Date.now.bind(Date);
    let offset = 0;
    Date.now = () => origNow() + offset;
    (window as unknown as { __advanceNow: (ms: number) => void }).__advanceNow = (ms: number) => {
      offset += ms;
    };
  });

  let trafficAvailable = true;
  let statusHits = 0;

  await page.route('**/api/maps/traffic/status*', async (route) => {
    statusHits += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ available: trafficAvailable, attribution: 'نشان' }),
    });
  });

  await page.route('**/api/maps/traffic/*/*/*', async (route) => {
    if (!trafficAvailable) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) });
      return;
    }
    const m = /\/api\/maps\/traffic\/(\d+)\/(\d+)\/(\d+)/.exec(new URL(route.request().url()).pathname);
    if (!m) {
      await route.fulfill({ status: 400 });
      return;
    }
    const tile = encodeTrafficTile(Number(m[1]), Number(m[2]), Number(m[3]));
    await route.fulfill({
      status: 200,
      contentType: 'application/x-protobuf',
      headers: { 'Cache-Control': 'public, max-age=120' },
      body: tile,
    });
  });

  await page.goto('/order');
  await waitForMapReady(page);

  const trafficBtn = page.getByRole('button', { name: 'ترافیک' });
  const attrib = page.locator('.bx-map-attrib');

  await see(trafficBtn).toBeVisible();
  await see(trafficBtn).toHaveAttribute('aria-pressed', 'true');
  await see(attrib).toContainText('ترافیک: نشان');

  // Turning traffic off hides the traffic attribution; turning it back on restores it.
  await trafficBtn.click();
  await see(trafficBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(attrib).not.toContainText('ترافیک:');
  await trafficBtn.click();
  await see(trafficBtn).toHaveAttribute('aria-pressed', 'true');
  await see(attrib).toContainText('ترافیک: نشان');

  // Simulate upstream unavailability: zoom out to request uncached z13 traffic tiles (503) ->
  // map re-asks status -> button and attribution disappear.
  const hitsBeforeError = statusHits;
  trafficAvailable = false;
  await page.getByRole('button', { name: 'کوچک‌نمایی' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'کوچک‌نمایی' }).click();

  await expect.poll(() => statusHits, { timeout: 15_000 }).toBeGreaterThan(hitsBeforeError);
  await see(trafficBtn).toHaveCount(0);
  await expect(attrib).not.toContainText('ترافیک:');

  // Simulate recovery after 2 minutes: visibilitychange triggers status refresh -> button and attribution return.
  const hitsBeforeRecovery = statusHits;
  trafficAvailable = true;
  await page.evaluate(() => {
    (window as unknown as { __advanceNow: (ms: number) => void }).__advanceNow(125_000);
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await expect.poll(() => statusHits, { timeout: 15_000 }).toBeGreaterThan(hitsBeforeRecovery);
  await see(trafficBtn).toBeVisible();
  await see(attrib).toContainText('ترافیک: نشان');
});

test('courier layout redirects on 401 after sign-out Back, ignores 5xx, and preserves unsaved registration forms', async ({
  page,
}) => {
  await prep(page);

  // 1. Sign in as courier, navigate to /courier/settings, sign out, press Back -> /courier-login?next=...
  const loginRes = await page.request.post('/api/auth/password-login', {
    data: { phone: '09000000021', password: PASSWORD, role: 'courier' },
  });
  expect(loginRes.ok(), await loginRes.text()).toBeTruthy();

  await page.goto('/courier');
  await see(page.locator('.courier-shell')).toBeVisible();
  await page.goto('/courier/settings');
  await see(page.getByText('خروج از حساب')).toBeVisible();
  await page.getByText('خروج از حساب').click();
  await page.waitForURL(/\/courier-login/);

  await page.goBack();
  await page.waitForURL(/\/courier-login\?next=%2Fcourier/, { timeout: 15_000 });
  // Must stay settled on /courier-login with no loop.
  await page.waitForTimeout(800);
  expect(new URL(page.url()).pathname).toBe('/courier-login');

  // 2. 5xx from /api/auth/me must NOT redirect to /courier-login.
  const loginRes2 = await page.request.post('/api/auth/password-login', {
    data: { phone: '09000000021', password: PASSWORD, role: 'courier' },
  });
  expect(loginRes2.ok()).toBeTruthy();
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'service unavailable' }) }),
  );
  await page.goto('/courier');
  await page.waitForTimeout(2000);
  expect(new URL(page.url()).pathname).toBe('/courier');
  await page.unroute('**/api/auth/me');

  // 3. Unsaved registration input on /courier/register/kyc must NOT be wiped by a 401.
  const regLogin = await page.request.post('/api/auth/password-login', {
    data: { phone: '09000000028', password: PASSWORD, role: 'courier' },
  });
  expect(regLogin.ok()).toBeTruthy();
  await page.goto('/courier/register/kyc');
  const nameField = page.getByLabel('نام و نام خانوادگی');
  await see(nameField).toBeVisible();
  await nameField.fill('سفیر آزمایشی');

  // Session expires while the registration form holds unsaved input.
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'unauthorized' }) }),
  );
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(1500);
  expect(new URL(page.url()).pathname).toBe('/courier/register/kyc');
  await expect(nameField).toHaveValue('سفیر آزمایشی');
});

test('a map that fell back to raster tiles returns to the vector map by itself', async ({ page }) => {
  await prep(page);
  let down = true;
  await page.route('**/api/maps/vector/**', (route) =>
    down ? route.fulfill({ status: 502, contentType: 'application/json', body: '{}' }) : route.continue(),
  );
  const credit = page.locator('.map-shell', { hasText: 'OpenMapTiles' });
  await page.goto('/order');
  await waitForMapReady(page);
  await see(credit).toHaveCount(0);
  down = false;
  await expect(credit).toBeVisible({ timeout: 45_000 });
});
