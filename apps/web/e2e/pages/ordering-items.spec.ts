/**
 * Group A (ordering) items, one browser check each, against staging only.
 * Creates orders for customer 09000000013 (no other data) through the API.
 *
 *   E2E_BASE_URL=http://localhost:13000 pnpm exec playwright test e2e/pages/ordering-items.spec.ts -g "item 1"
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:13000';
if (!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE)) throw new Error('staging only');
const PASSWORD = 'Staging123';
const EMPTY_CUSTOMER = '09000000013';

test.use({
  baseURL: BASE,
  viewport: { width: 390, height: 780 },
  isMobile: true,
  hasTouch: true,
  locale: 'fa-IR',
  timezoneId: 'Asia/Tehran',
  serviceWorkers: 'block',
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
});
test.describe.configure({ timeout: 240_000 });
const see = expect.configure({ timeout: 30_000 });

const ORIGIN = { lat: 35.758, lng: 51.4095, label: 'میدان ونک', address: 'تهران' };
const DEST = { lat: 35.7405, lng: 51.417, label: 'میرداماد', address: 'تهران' };

async function guard(page: Page) {
  await page.context().route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (r) => r.abort());
  page.setDefaultTimeout(60_000);
}

/** Seeds the order draft the way the app stores it (sessionStorage) before the first script runs. */
async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('item-seeded')) {
      sessionStorage.setItem('barrow.order-draft', s);
      sessionStorage.setItem('item-seeded', '1');
    }
  }, JSON.stringify({ state, version: 1 }));
}

async function signIn(request: APIRequestContext, phone = EMPTY_CUSTOMER) {
  const res = await request.post('/api/auth/password-login', { data: { phone, password: PASSWORD, role: 'customer' } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

/** Places a real order through the API (the same POST the details step makes). */
async function createOrder(request: APIRequestContext, destinationAddress = 'میرداماد، پلاک 21') {
  const res = await request.post('/api/orders', {
    data: {
      tier: 'two_wheel',
      originAddress: ORIGIN.label,
      originLat: ORIGIN.lat,
      originLng: ORIGIN.lng,
      destAddress: destinationAddress,
      destLat: DEST.lat,
      destLng: DEST.lng,
      parcelDescription: 'آزمایش گروه A',
      declaredWeightKg: 2,
      recipientName: 'آزمایش',
      recipientPhone: '09120000001',
      paidBy: 'sender',
      requestId: `grpa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; searchExpiresAt?: string; searchWaitMinutes?: number };
}

test('item 1: guest home keeps the route card, one row for couriers, 44px sign-in', async ({ page }) => {
  await guard(page);
  await page.goto('/dashboard');
  const heading = page.getByRole('heading', { name: 'سفیر هستید؟' });
  const link = page.getByRole('link', { name: 'ورود سفیران' });
  await see(heading).toBeVisible();
  await see(link).toBeVisible();
  const h = await heading.boundingBox();
  const l = await link.boundingBox();
  expect(h && l && Math.abs(h.y - l.y) < 12, 'heading and link share one row').toBeTruthy();
  expect(h!.x).toBeGreaterThan(l!.x);
  const login = await page.getByRole('button', { name: 'ورود', exact: true }).boundingBox();
  expect(login!.height).toBeGreaterThanOrEqual(44);
  // The route card has its own background and both chevrons.
  const card = await page.getByRole('link', { name: 'از کجا؟' }).evaluate((el) => {
    const surface = el.closest('.ui-surface') as HTMLElement | null;
    return { bg: surface ? getComputedStyle(surface).backgroundColor : '', chevrons: el.parentElement?.parentElement?.querySelectorAll('svg').length ?? 0 };
  });
  expect(card.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(card.chevrons).toBeGreaterThan(0);
});

test('item 2: live order home has the compact next-order row and no main button', async ({ page }) => {
  await guard(page);
  // page.request shares the page's cookies; the fixture request does not.
  const request = page.request;
  await signIn(request);
  const order = await createOrder(request);
  await page.goto('/dashboard');
  await see(page.getByRole('link', { name: 'پیگیری سفارش' })).toHaveAttribute('href', `/order/track/${order.id}`);
  await see(page.getByRole('link', { name: /بار دیگری هم دارید؟/ })).toBeVisible();
  await see(page.getByRole('heading', { name: 'سفارش‌های اخیر' })).toBeVisible();
  // The route card, the main button and the vehicles are gone from the live home (the dock's own tab stays).
  await expect(page.getByRole('link', { name: 'از کجا؟' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'با چه وسیله‌ای؟' })).toHaveCount(0);
});

test('item 3: the map pin has no label chip; the sheet button stays', async ({ page }) => {
  await guard(page);
  await page.goto('/order?step=origin');
  await see(page.locator('.ui-map-pin')).toBeVisible();
  await expect(page.locator('.ui-map-pin').getByText('تأیید مبدأ')).toHaveCount(0);
  await see(page.getByRole('region', { name: 'بار را از کجا برداریم؟' }).getByRole('button', { name: 'تأیید مبدأ' })).toBeVisible();
  await see(page.getByText('نقشه را بکشید تا پین روی نقطهٔ دقیق بنشیند.')).toBeVisible();
});

test('item 4: locate sits lower left, zoom stays right', async ({ page }) => {
  await guard(page);
  await page.goto('/order?step=origin');
  const locateBtn = page.getByRole('button', { name: 'موقعیت من' });
  const zoomGroup = page.getByRole('group', { name: 'بزرگنمایی نقشه' });
  await see(locateBtn).toBeVisible();
  await see(zoomGroup).toBeVisible();
  const locate = await locateBtn.boundingBox();
  const zoom = await zoomGroup.boundingBox();
  expect(locate!.x).toBeLessThan(120);
  expect(zoom!.x).toBeGreaterThan(260);
});

test('item 5: vehicle step shows km and prices, no route rows, no weight line without a limit', async ({ page }) => {
  await guard(page);
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'two_wheel', declaredWeightKg: 4 });
  await page.goto('/order?step=service');
  await see(page.getByText(/کیلومتر، قیمت‌ها به تومان/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'تغییر' })).toHaveCount(0);
  await expect(page.getByText('حداکثر مجاز')).toHaveCount(0);
  await see(page.getByRole('button', { name: /^ادامه با دوچرخه$/ })).toBeVisible();
});

test('item 6: weight stepper, own details toggle, grouped phone, fare total', async ({ page }) => {
  await guard(page);
  // page.request shares the page's cookies; the fixture request does not.
  const request = page.request;
  await signIn(request);
  const me = await (await request.get('/api/auth/me')).json();
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'two_wheel', declaredWeightKg: 4, paidBy: 'sender' });
  await page.goto('/order/details');
  const weight = page.getByRole('textbox', { name: 'وزن تقریبی (کیلوگرم)' });
  await see(weight).toHaveValue('۴');
  await page.getByRole('button', { name: 'زیاد کردن وزن' }).click();
  await expect(weight).toHaveValue('۵');
  await page.getByRole('button', { name: 'کم کردن وزن' }).click();
  await expect(weight).toHaveValue('۴');
  await page.getByRole('button', { name: 'خودم هستم' }).click();
  const grouped = String(me.phone).replace(/^(\d{4})(\d{3})(\d+)$/, '$1 $2 $3').replace(/\d/g, (d: string) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  await see(page.getByRole('textbox', { name: 'موبایل گیرنده' })).toHaveValue(grouped);
  await page.getByRole('button', { name: 'خودم هستم' }).click();
  await expect(page.getByRole('textbox', { name: 'موبایل گیرنده' })).toHaveValue('');
  await see(page.getByText('کرایه', { exact: true })).toBeVisible();
});

test('item 7: placed page is the tracking until a courier takes it, cancel is plain text', async ({ page }) => {
  await guard(page);
  // page.request shares the page's cookies; the fixture request does not.
  const request = page.request;
  await signIn(request);
  const order = await createOrder(request);
  expect(order.searchExpiresAt, 'the admin wait limit must be on for this check').toBeTruthy();
  await page.goto(`/order/placed?id=${order.id}`);
  await see(page.getByText(/اگر تا ساعت .+ سفیری قبول نکند، سفارش خودکار لغو می‌شود/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'پیگیری سفارش' })).toHaveCount(0);
  await see(page.getByRole('button', { name: 'لغو سفارش', exact: true })).toBeVisible();
  await expect(page.locator('.ui-sticky button', { hasText: 'لغو سفارش' })).toHaveCount(0);
});

test('item 8: addresses print with Persian digits', async ({ page }) => {
  await guard(page);
  // page.request shares the page's cookies; the fixture request does not.
  const request = page.request;
  await signIn(request);
  const order = await createOrder(request, 'میرداماد، پلاک 21');
  await page.goto(`/order/placed?id=${order.id}`);
  const text = await page.getByText('میرداماد، پلاک').first().textContent();
  expect(text).toContain('۲۱');
  expect(/[0-9]/.test(text ?? '')).toBe(false);
});

test('item 3b: a failed sign-out still clears addresses and the draft on this device', async ({ page }) => {
  await guard(page);
  // page.request shares the page's cookies; the fixture request does not.
  const request = page.request;
  await signIn(request);
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'two_wheel' });
  await page.route('**/api/auth/logout', (r) => r.abort());
  await page.goto('/customer/settings');
  await page.goto('/customer/settings');
  await see(page.getByText('خروج از حساب', { exact: true }).first()).toBeVisible();
  await page.getByText('خروج از حساب', { exact: true }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'خروج از حساب' }).click();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('barrow.order-draft') ?? '{}').state?.origin ?? null), { timeout: 20_000 })
    .toBeNull();
});

test('item 4b: sign-in is not blocked by the location question', async ({ page }) => {
  await page.goto('/login');
  await see(page.locator('input[type=tel]').first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: /موقعیت|مکان/ })).toHaveCount(0);
});
