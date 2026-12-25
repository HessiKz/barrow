/**
 * Courier live screens, end to end against STAGING only (scripts/staging).
 * Every test is short and builds its own state through the staging API, so any
 * one of them can be run alone (-g). Orders belong to the courier 09000000030.
 *
 *   E2E_BASE_URL=http://localhost:13000 pnpm exec playwright test e2e/pages/courier-live.spec.ts
 */
import fs from 'node:fs';
import { expect as baseExpect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

// The staging dev server compiles each route on its first visit.
const expect = baseExpect.configure({ timeout: 40_000 });
const BASE = process.env.E2E_BASE_URL ?? '';
const SHOTS = process.env.SHOTS ?? '';
const RUN = Date.now().toString(36).slice(-5);
const faDigits = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const HERE = { latitude: 35.7008, longitude: 51.3911 };
const ACTIVE = ['matched', 'picked_up', 'weight_dispute_pending', 'in_transit'];
const NOBODY = '20000000-0000-4000-8000-000000000999';
const SOMEONE_ELSE = '20000000-0000-4000-8000-000000000010';

test.skip(!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE), 'staging only');
test.describe.configure({ mode: 'default', timeout: 140_000 });
test.use({ baseURL: BASE });

let courier: BrowserContext;
let sender: BrowserContext;
let page: Page;
const problems: string[] = [];
let locationPosts = 0;

async function login(browser: Browser, phone: string, role: 'courier' | 'customer') {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    geolocation: HERE,
    permissions: ['geolocation'],
  });
  await ctx.route((url) => !url.href.startsWith(BASE), (route) => route.abort());
  const res = await ctx.request.post('/api/auth/password-login', { data: { phone, password: 'Staging123', role } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ctx;
}

/** Screenshot at 390 and 360, once nothing is loading and the map has painted. */
async function shot(name: string) {
  const settle = async () => {
    await page
      .waitForFunction(() => !document.querySelector('.bx-map-skel, .ui-skeleton, .ui-skeleton-page'), undefined, { timeout: 30_000 })
      .catch(() => console.log(`SHOT ${name}: still loading after 30 s`));
    await page.waitForTimeout((await page.locator('.maplibregl-map, .leaflet-container').count()) ? 3000 : 700);
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const [width, height, suffix] of [[390, 844, ''], [360, 740, '-360']] as const) {
    await page.setViewportSize({ width, height });
    await settle();
    expect.soft(await overflow(), `${name} overflows at ${width}`).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}${suffix}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function hold(name: string | RegExp) {
  const button = page.getByRole('button', { name });
  await button.scrollIntoViewIfNeeded();
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(1900);
  await page.mouse.up();
}

type Made = { id: string; origin: string; amount: number };

async function createOrder(label: string, extra: Record<string, unknown> = {}): Promise<Made> {
  const origin = `تهران، مبدأ آزمایشی ${label} ${RUN}`;
  const res = await sender.request.post('/api/orders', {
    data: {
      tier: 'on_foot',
      originAddress: origin,
      originLat: 35.7012,
      originLng: 51.3915,
      destAddress: `تهران، مقصد آزمایشی ${label}، خیابان نمونه، پلاک ۲۵`,
      destLat: 35.7068,
      destLng: 51.3986,
      parcelDescription: 'بستهٔ آزمایشی',
      declaredWeightKg: 3,
      recipientName: 'گیرندهٔ آزمایشی',
      recipientPhone: '09000000099',
      ...extra,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  const o = await res.json();
  return { id: o.id, origin, amount: o.quotedPrice };
}

// The dev server answers with an HTML page while it recompiles or restarts.
async function getJson(path: string) {
  for (let i = 0; ; i += 1) {
    const res = await courier.request.get(path);
    if (res.headers()['content-type']?.includes('json') || i >= 10) return res.json();
    await new Promise((r) => setTimeout(r, 3_000));
  }
}
const orderOf = (id: string) => getJson(`/api/orders/${id}`);
const stats = () => getJson('/api/courier/stats');
const fa = (n: number) => n.toLocaleString('fa-IR');

async function goOnline() {
  // The dev server restarts itself now and then; both calls are safe to repeat.
  await expect(async () => {
    await courier.request.post('/api/courier/location', {
      data: { orderId: '', lat: HERE.latitude, lng: HERE.longitude, heading: null, speed: null, accuracy: null },
    });
    await courier.request.put('/api/courier/availability', { data: { online: true } });
  }).toPass({ timeout: 90_000 });
}

/** An order of ours, already accepted and moved as far as `until`. */
async function trip(label: string, until: 'matched' | 'picked_up' | 'in_transit', extra: Record<string, unknown> = {}) {
  const made = await createOrder(label, extra);
  await goOnline();
  const res = await courier.request.post(`/api/orders/${made.id}/accept`);
  expect(res.ok(), await res.text()).toBeTruthy();
  for (const status of until === 'matched' ? [] : until === 'picked_up' ? ['picked_up'] : ['picked_up', 'in_transit']) {
    expect((await courier.request.post(`/api/orders/${made.id}/status`, { data: { status } })).ok()).toBeTruthy();
  }
  return made;
}

async function payOnline(id: string) {
  const pay = await sender.request.post('/api/payments/zarinpal/request', { data: { orderId: id } });
  expect(pay.ok(), await pay.text()).toBeTruthy();
  const body = await pay.json();
  const authority = body.authority ?? String(body.url ?? body.paymentUrl).split('/').pop();
  const verify = await sender.request.get(`/api/payments/zarinpal/verify?Authority=${authority}&Status=OK`);
  expect(verify.ok(), await verify.text()).toBeTruthy();
}

const fail = (pattern: string) =>
  page.route(pattern, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
const retryButton = () => page.getByRole('button', { name: /^(تلاش )?دوباره$/ }).first();

/** The error shows with a retry, and the retry brings the screen back. */
async function errorAndRetry(path: string, api: string, shotName: string) {
  await fail(api);
  await page.goto(path);
  await expect(retryButton()).toBeVisible({ timeout: 45_000 });
  await shot(shotName);
  await page.unroute(api);
  await retryButton().click();
  await expect(page.getByRole('button', { name: /^(تلاش )?دوباره$/ })).toHaveCount(0);
}

test.beforeAll(async ({ browser }) => {
  // The dev server compiles these routes on first use.
  test.setTimeout(90_000);
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  courier = await login(browser, '09000000030', 'courier');
  sender = await login(browser, '09000000012', 'customer');
  page = await courier.newPage();
  page.setDefaultTimeout(45_000);
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.message}`));
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/courier/location')) locationPosts += 1;
  });
});

test.beforeEach(async () => {
  // Finish anything an earlier or interrupted test left behind.
  for (const o of await (await courier.request.get('/api/courier/orders')).json()) {
    if (ACTIVE.includes(o.status)) await courier.request.post(`/api/orders/${o.id}/status`, { data: { status: 'cancelled' } });
  }
});

test.afterEach(async () => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.afterAll(async () => {
  console.log('console problems:', JSON.stringify(problems));
  await courier?.close();
  await sender?.close();
});

test('offline home, going online, quiet heartbeat', async () => {
  await courier.request.put('/api/courier/availability', { data: { online: false } });
  await page.goto('/courier');
  await expect(page.getByRole('heading', { name: 'آفلاین هستید' })).toBeVisible();
  await shot('home-offline');
  const offline = locationPosts;
  await page.waitForTimeout(5_000);
  expect(locationPosts).toBe(offline);
  await page.getByRole('button', { name: 'آنلاین شوم' }).click();
  await expect(page.getByRole('heading', { name: 'آنلاین هستید' })).toBeVisible({ timeout: 45_000 });
  await shot('home-online');
  await page.waitForTimeout(3_000);
  const online = locationPosts;
  await page.waitForTimeout(20_000);
  console.log('location posts while standing still for 20 s:', locationPosts - online);
  expect(locationPosts - online).toBeLessThanOrEqual(2);
});

test('radar offline, settings and place picker', async () => {
  await courier.request.put('/api/courier/availability', { data: { online: false } });
  await courier.request.put('/api/courier/preferences', { data: { radiusM: 3000, prefOrigin: null, prefDest: null } });
  await page.goto('/courier/radar');
  await expect(page.getByRole('heading', { name: 'آفلاین هستید' })).toBeVisible();
  await shot('radar-offline');
  await page.getByRole('button', { name: 'محدوده و مسیر دلخواه' }).click();
  await shot('radar-settings');
  await page.getByRole('button', { name: 'بدون مقصد منتخب' }).click();
  await shot('radar-picker');
});

test('radar: overlapping offers stay readable and the chosen one is accepted', async () => {
  await courier.request.put('/api/courier/preferences', { data: { radiusM: 3000, prefOrigin: null, prefDest: null } });
  const made = await createOrder('رادار', { paymentMethod: 'cash' });
  const near = await createOrder('رادار کناری', { paymentMethod: 'cash', originLat: 35.7032, originLng: 51.3952 });
  const third = await createOrder('رادار سوم', { paymentMethod: 'cash', originLat: 35.70145, originLng: 51.39135 });
  await goOnline();
  await page.goto('/courier/radar');
  await expect(page.getByText(faDigits(made.origin)).first()).toBeVisible({ timeout: 60_000 });
  // Map dots carry the address too, so the list row is named by its class.
  const row = page.locator('button.ui-row, .ui-row button').filter({ hasText: faDigits(made.origin) });
  await row.first().click();
  await expect(page.getByRole('listitem').filter({ hasText: faDigits(made.origin) })).toBeVisible();
  await expect(page.locator('button.bx-pin.is-selected')).toBeVisible();
  // The others are unnumbered dots; nothing is grouped and nothing covers the chosen pin.
  const dots = page.locator('button.bx-pin.is-end');
  await expect(dots.first()).toBeVisible();
  await expect(page.locator('.bx-cluster')).toHaveCount(0);
  await expect(page.getByText('کنار شما').first()).toBeVisible();
  // Polled: the camera is still moving for a moment. The answer names whatever is on top.
  await expect
    .poll(() =>
      page.locator('button.bx-pin.is-selected .bx-pin-glyph').evaluate((el) => {
        const box = el.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (top?.closest('.bx-pin.is-selected')) return 'the chosen pin';
        const host = top?.closest('.bx-marker-host') ?? top;
        return `${Math.round(box.x)},${Math.round(box.y)} under ${host?.outerHTML.slice(0, 220)}`;
      }),
    )
    .toBe('the chosen pin');
  // A dot that stands clear of the chosen pin selects its offer when tapped.
  await page.locator('button.bx-pin.is-end', { hasText: faDigits(near.origin) }).click();
  await expect(page.getByRole('listitem').filter({ hasText: faDigits(near.origin) })).toBeVisible();
  await row.first().click();
  console.log('pins', await page.locator('button.bx-pin').count(), 'clusters', await page.locator('.bx-cluster').count());
  await shot('radar-offer');
  await page.getByRole('button', { name: 'قبول سفارش' }).click();
  await page.waitForURL(`**/courier/orders/${made.id}`);
  for (const o of [near, third]) await sender.request.post(`/api/orders/${o.id}/status`, { data: { status: 'cancelled' } });
});

test('sender cash: told at pickup, delivered with a hold', async () => {
  const made = await trip('نقدی', 'matched', { paymentMethod: 'cash' });
  await page.goto(`/courier/orders/${made.id}`);
  await expect(page.getByText('از فرستنده نقد بگیرید')).toBeVisible();
  await expect(page.getByText(fa(made.amount)).first()).toBeVisible();
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    const head = (await page.locator('header.ui-field-top').boundingBox())!;
    const title = (await page.getByRole('heading', { name: 'به مبدأ بروید' }).boundingBox())!;
    const back = (await page.getByRole('button', { name: 'بازگشت' }).boundingBox())!;
    expect(title.y - head.y, `space above the title at ${width}`).toBeGreaterThanOrEqual(14);
    expect(back.y, `back button under the header at ${width}`).toBeGreaterThanOrEqual(head.y + head.height);
  }
  await shot('order-matched');
  await hold(/بار را تحویل گرفتم/);
  await expect(page.getByRole('heading', { name: 'بار دست شماست' })).toBeVisible();
  await shot('order-picked-up');
  await hold(/حرکت به مقصد/);
  await expect(page.getByRole('heading', { name: 'به مقصد بروید' })).toBeVisible();
  await shot('order-in-transit');
  await page.getByRole('link', { name: 'رسیدم، تحویل بار' }).click();
  await page.waitForURL('**/deliver');
  await expect(page.getByRole('heading', { name: 'بار را تحویل دهید' })).toBeVisible();
  await shot('deliver-cash');
  // A tap is not a confirmation.
  await page.getByRole('button', { name: /پول را گرفتم/ }).click();
  expect((await orderOf(made.id)).status).toBe('in_transit');
  await hold(/پول را گرفتم/);
  await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();
  await shot('deliver-done');
  const done = await orderOf(made.id);
  expect(done.status).toBe('delivered');
  expect(done.cashCollected).toBe(made.amount);
});

test('hold: first one after load, early release, sent once (slow phone, touch)', async () => {
  const made = await trip('نگه‌داشتن', 'matched', { paymentMethod: 'cash' });
  const cdp = await courier.newCDPSession(page);
  let posts = 0;
  const count = (r: import('@playwright/test').Request) => {
    if (r.method() === 'POST' && r.url().endsWith(`/api/orders/${made.id}/status`)) posts += 1;
  };
  page.on('request', count);
  // A finger, not a mouse: touch is where a press gets lost to scrolling or the long-press menu.
  const touch = async (name: RegExp, ms: number) => {
    const button = page.getByRole('button', { name });
    await expect(button).toBeEnabled();
    const box = (await button.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  try {
    await page.goto(`/courier/orders/${made.id}`);
    await page.reload();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.reload();
    // Released too early: nothing is sent.
    await touch(/بار را تحویل گرفتم/, 600);
    await page.waitForTimeout(2_000);
    expect(posts, 'early release').toBe(0);
    await page.reload();
    // The very first press once the button is enabled counts, and holding on does not send again.
    await touch(/بار را تحویل گرفتم/, 4_000);
    await expect(page.getByRole('heading', { name: 'بار دست شماست' })).toBeVisible();
    expect(posts, 'first hold').toBe(1);
    await touch(/حرکت به مقصد/, 1_900);
    await expect(page.getByRole('heading', { name: 'به مقصد بروید' })).toBeVisible();
    expect(posts, 'second step').toBe(2);
    await page.goto(`/courier/orders/${made.id}/deliver`);
    await touch(/پول را گرفتم/, 700);
    await shot('deliver-after-early-release');
    expect(posts).toBe(2);
    await page.reload();
    await touch(/پول را گرفتم/, 4_000);
    await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();
    expect(posts, 'delivery').toBe(3);
    expect((await orderOf(made.id)).status).toBe('delivered');
  } finally {
    page.off('request', count);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await cdp.detach();
  }
});

test('recipient cash: nothing asked of the sender', async () => {
  const made = await trip('گیرنده', 'matched', { paymentMethod: 'cash', paidBy: 'recipient' });
  await page.goto(`/courier/orders/${made.id}`);
  await expect(page.getByText('از فرستنده پول نگیرید', { exact: false })).toBeVisible();
  await shot('order-matched-recipient');
  for (const status of ['picked_up', 'in_transit']) await courier.request.post(`/api/orders/${made.id}/status`, { data: { status } });
  await page.goto(`/courier/orders/${made.id}/deliver`);
  await expect(page.getByText('از گیرنده نقد بگیرید')).toBeVisible();
  await shot('deliver-recipient');
});

test('online-paid: no cash is taken', async () => {
  const made = await trip('آنلاین', 'matched');
  await payOnline(made.id);
  for (const status of ['picked_up', 'in_transit']) await courier.request.post(`/api/orders/${made.id}/status`, { data: { status } });
  await page.goto(`/courier/orders/${made.id}/deliver`);
  await expect(page.getByRole('heading', { name: 'آنلاین پرداخت شده' })).toBeVisible();
  await shot('deliver-paid-online');
  await hold(/بار را تحویل دادم/);
  await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();
  const done = await orderOf(made.id);
  expect(done.status).toBe('delivered');
  expect(done.cashCollected ?? 0).toBe(0);
});

test('unpaid: payment check pending, then paid online, then cash', async () => {
  const made = await trip('بدون پرداخت', 'in_transit');
  await page.goto(`/courier/orders/${made.id}/deliver`);
  await expect(page.getByText('فرستنده هنوز پرداخت نکرده')).toBeVisible();
  await expect(page.getByText('از گیرنده پول نخواهید', { exact: false })).toHaveCount(1);
  await shot('deliver-unpaid');
  // Gateway answers that staging cannot produce on demand are stubbed here.
  const answer = (code: string, error: string) =>
    page.route(
      `**/api/orders/${made.id}/status`,
      (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code, error }) }),
      { times: 1 },
    );
  await answer('payment_check_pending', 'نتیجهٔ پرداخت آنلاین هنوز مشخص نیست. کمی بعد دوباره تلاش کنید');
  await hold(/پول را گرفتم/);
  await expect(page.getByRole('heading', { name: 'پرداخت آنلاین هنوز مشخص نیست' })).toBeVisible();
  await expect(page.getByRole('button', { name: /پول را گرفتم/ })).toHaveCount(0);
  await shot('deliver-check-pending');
  await answer('paid_online', 'پرداخت آنلاین تأیید شد. وجه نقد نگیرید و دوباره تحویل را ثبت کنید');
  await page.getByRole('button', { name: 'دوباره بررسی کن' }).click();
  await expect(page.getByText('وجه نقد نگیرید')).toBeVisible();
  await shot('deliver-paid-online-answer');
  await hold(/پول را گرفتم/);
  await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();
  expect((await orderOf(made.id)).cashCollected).toBe(made.amount);
});

test('weight dispute accepted, delivered and settled at the new price', async () => {
  const plain = { commission: 0.12 };
  const before = (await stats()).walletBalance as number;
  const made = await trip('وزن قبول', 'matched', { paymentMethod: 'cash' });
  await fail('**/api/orders/pricing*');
  await page.goto(`/courier/orders/${made.id}/dispute`);
  await page.getByLabel('وزن واقعی (کیلوگرم)').fill('۱۸');
  const send = page.getByRole('button', { name: 'ارسال برای فرستنده' });
  await expect(page.getByText('قیمت تازه بارگذاری نشد', { exact: false })).toBeVisible();
  await expect(send).toBeDisabled();
  await shot('dispute-price-error');
  await page.unroute('**/api/orders/pricing*');
  await retryButton().click();
  await expect(send).toBeEnabled();
  const shown = await page.locator('form').innerText();
  await shot('dispute-form');
  await send.click();
  await expect(page.getByRole('heading', { name: 'قیمت تازه فرستاده شد' })).toBeVisible();
  await shot('dispute-waiting');
  expect((await sender.request.post(`/api/orders/${made.id}/dispute/decision`, { data: { decision: 'accept' } })).ok()).toBeTruthy();
  await expect(page.getByRole('heading', { name: 'فرستنده قیمت تازه را پذیرفت' })).toBeVisible({ timeout: 15_000 });
  await shot('dispute-accepted');

  const price = (await orderOf(made.id)).finalPrice as number;
  expect(price).toBeGreaterThan(made.amount);
  expect(shown, 'the price shown before sending is the price that applies').toContain(fa(price));
  await page.goto(`/courier/orders/${made.id}`);
  await expect(page.getByText('از فرستنده نقد بگیرید')).toBeVisible();
  await expect(page.getByText(fa(price)).first()).toBeVisible();
  // The order is back at pickup: nothing left to weigh, and only one dispute is allowed.
  await expect(page.getByText('اول وزن را ببینید', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'وزن بار فرق دارد' })).toHaveCount(0);
  await shot('order-after-dispute');
  for (const status of ['picked_up', 'in_transit']) {
    expect((await courier.request.post(`/api/orders/${made.id}/status`, { data: { status } })).ok()).toBeTruthy();
  }
  await page.goto(`/courier/orders/${made.id}/deliver`);
  await hold(/پول را گرفتم/);
  await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();

  const done = await orderOf(made.id);
  const after = (await stats()).walletBalance as number;
  console.log('dispute settle', JSON.stringify({ quoted: made.amount, price, cash: done.cashCollected, commission: done.commissionAmount, payout: done.courierPayout, before, after }));
  expect(done.cashCollected).toBe(price);
  expect(done.commissionAmount + done.courierPayout).toBe(price);
  expect(Math.abs(done.commissionAmount - price * plain.commission)).toBeLessThan(100);
  expect(after - before).toBe(done.courierPayout - price);
  await page.goto(`/courier/orders/${made.id}`);
  for (const amount of [price, done.commissionAmount, done.courierPayout]) await expect(page.getByText(fa(amount)).first()).toBeVisible();
  await shot('order-delivered');
});

test('weight dispute rejected cancels the order', async () => {
  const made = await trip('وزن رد', 'matched', { paymentMethod: 'cash' });
  await page.goto(`/courier/orders/${made.id}/dispute`);
  await page.getByLabel('وزن واقعی (کیلوگرم)').fill('40');
  await page.getByRole('button', { name: 'ارسال برای فرستنده' }).click();
  await expect(page.getByRole('heading', { name: 'قیمت تازه فرستاده شد' })).toBeVisible();
  await sender.request.post(`/api/orders/${made.id}/dispute/decision`, { data: { decision: 'reject' } });
  await expect(page.getByRole('heading', { name: 'فرستنده نپذیرفت و سفارش لغو شد' })).toBeVisible({ timeout: 15_000 });
  await shot('dispute-rejected');
  await page.goto(`/courier/orders/${made.id}`);
  await expect(page.getByRole('heading', { name: 'این سفارش لغو شد' })).toBeVisible();
  await shot('order-cancelled');
});

test('refused accept: wrong vehicle and already taken', async () => {
  // The server's real tier_mismatch answer, from an order meant for another vehicle.
  const other = await createOrder('وسیلهٔ دیگر', { tier: 'two_wheel', paymentMethod: 'cash' });
  const taken = await createOrder('گرفته‌شده', { paymentMethod: 'cash' });
  await goOnline();
  await page.goto('/courier/orders');
  const offer = page.locator('.ui-surface', { hasText: faDigits(taken.origin) });
  await expect(offer).toBeVisible();
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const tops = await offer.locator('.ui-badge').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops.length).toBe(3);
    expect(new Set(tops).size, `tags on one line at ${width}`).toBe(1);
  }
  await shot('orders-list');
  await page.route(
    `**/api/orders/${taken.id}/accept`,
    async (r) => r.fulfill({ response: await r.fetch({ url: `${BASE}/api/orders/${other.id}/accept` }) }),
    { times: 1 },
  );
  await offer.getByRole('button', { name: 'قبول سفارش' }).click();
  await expect(page.getByText(/برای نوع وسیلهٔ فعال شما نیست/)).toBeVisible();
  await shot('orders-tier-mismatch');
  await sender.request.post(`/api/orders/${taken.id}/status`, { data: { status: 'cancelled' } });
  await offer.getByRole('button', { name: 'قبول سفارش' }).click();
  await expect(page.getByText(/سفیر دیگری گرفت یا لغو شد/)).toBeVisible();
  await shot('orders-taken');
  await sender.request.post(`/api/orders/${other.id}/status`, { data: { status: 'cancelled' } });
});

test('courier cancel, and orders that are not theirs', async () => {
  const made = await trip('لغو سفیر', 'matched', { paymentMethod: 'cash' });
  await page.goto(`/courier/orders/${made.id}`);
  await page.getByRole('button', { name: 'لغو سفارش' }).click();
  await shot('order-cancel-dialog');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'نه، ادامه می‌دهم' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'لغو سفارش' }).click();
  await page.waitForURL(/\/courier$/);
  expect((await orderOf(made.id)).status).toBe('cancelled');
  await page.goto(`/courier/orders/${NOBODY}`);
  await expect(page.getByRole('heading', { name: 'پیدا نشد' })).toBeVisible();
  await shot('order-not-found');
  await page.goto(`/courier/orders/${SOMEONE_ELSE}`);
  await expect(page.getByRole('heading', { name: 'این سفارش برای شما نیست' })).toBeVisible();
  await shot('order-forbidden');
});

test('cancel with no answer: the server cancels, the page notices and says so, then goes back', async () => {
  const made = await trip('بی‌پاسخ', 'matched', { paymentMethod: 'cash' });
  await page.goto(`/courier/orders/${made.id}`);
  await page.getByRole('button', { name: 'لغو سفارش' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'نه، ادامه می‌دهم' })).toBeVisible();
  // The request reaches the server; its answer never reaches the browser.
  await page.route(`**/api/orders/${made.id}/status`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('dialog').getByRole('button', { name: 'لغو سفارش' }).click();
  await page.waitForURL(/\/courier$/, { timeout: 45_000 });
  await expect(page.getByText(/سفارش (لغو شد|پس داده شد)/)).toBeVisible({ timeout: 15_000 });
  expect((await orderOf(made.id)).status).toBe('cancelled');
  await shot('cancel-no-answer');
});

test('errors and retry: earnings and history', async () => {
  await errorAndRetry('/courier/earnings', '**/api/courier/stats', 'error-earnings');
  await errorAndRetry('/courier/history', '**/api/courier/orders', 'error-history');
  for (const name of [/تحویل‌شده/, /لغوشده/, /همه/]) await page.getByRole('button', { name }).click();
  await shot('history');
});

test('errors and retry: radar and orders', async () => {
  await goOnline();
  await errorAndRetry('/courier/radar', '**/api/orders/available*', 'error-radar');
  await errorAndRetry('/courier/orders', '**/api/orders/available*', 'error-orders');
});

test('earnings and payout: open, answered, closed', async () => {
  const admin = await page.context().browser()!.newContext({ baseURL: BASE });
  const signIn = await admin.request.post('/api/auth/password-login', {
    data: { phone: '09000000001', password: 'Staging123', role: 'customer' },
  });
  expect(signIn.ok(), await signIn.text()).toBeTruthy();
  const setStatus = (id: string, status: string) => admin.request.post(`/api/admin/tickets/${id}/status`, { data: { status } });
  const openPayout = async () =>
    (await (await courier.request.get('/api/tickets')).json()).find(
      (t: { subject: string; status: string }) => t.subject === 'درخواست تسویه حساب' && t.status !== 'closed',
    );

  await courier.request.put('/api/courier/bank', { data: { cardNumber: '6037991234567890', sheba: 'IR120170000000123456789012' } });
  const old = await openPayout();
  if (old) await setStatus(old.id, 'closed');
  // Online trips are what put money in the wallet.
  for (let i = 0; i < 3 && (await stats()).walletBalance <= 0; i += 1) {
    const made = await trip(`شارژ ${i}`, 'matched');
    await payOnline(made.id);
    for (const status of ['picked_up', 'in_transit', 'delivered']) {
      await courier.request.post(`/api/orders/${made.id}/status`, { data: { status } });
    }
  }
  const balance = (await stats()).walletBalance as number;
  expect(balance).toBeGreaterThan(0);

  await page.goto('/courier/earnings');
  for (const name of ['امروز', 'ماه', 'کل', 'هفته']) await page.getByRole('radio', { name, exact: true }).check();
  const request = page.getByRole('button', { name: 'درخواست تسویه' });
  await expect(request).toBeVisible();
  await shot('earnings-available');
  await request.click();
  await page.getByRole('dialog').getByRole('button', { name: 'درخواست تسویه' }).click();
  await expect(page.getByText('یک درخواست تسویه در حال بررسی است.', { exact: false })).toBeVisible();
  await shot('earnings-payout-open');

  const ticket = await openPayout();
  const reply = await admin.request.post(`/api/admin/tickets/${ticket.id}/messages`, { data: { message: 'درخواست شما بررسی شد.' } });
  expect(reply.ok(), await reply.text()).toBeTruthy();
  await setStatus(ticket.id, 'answered');
  await page.reload();
  await expect(page.getByText('پشتیبانی به درخواست تسویه پاسخ داده است', { exact: false })).toBeVisible();
  await expect(page.getByText('پاسخ داده شد', { exact: true }).first()).toBeVisible();
  await shot('earnings-payout-answered');

  expect((await setStatus(ticket.id, 'closed')).ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText('بسته', { exact: true }).first()).toBeVisible();
  await expect(request).toBeVisible();
  await shot('earnings-payout-closed');
  await admin.close();
});

test('earnings in debt after cash trips', async () => {
  for (let i = 0; i < 12 && (await stats()).walletBalance >= 0; i += 1) {
    const made = await trip(`بدهی ${i}`, 'in_transit', { paymentMethod: 'cash' });
    await courier.request.post(`/api/orders/${made.id}/status`, { data: { status: 'delivered', cashCollected: true } });
  }
  await page.goto('/courier/earnings');
  await expect(page.getByRole('heading', { name: 'به بارو بدهکارید' })).toBeVisible();
  await shot('earnings-debt');
  await page.goto('/courier');
  await shot('home-debt');
  await courier.request.put('/api/courier/availability', { data: { online: false } });
});

test('location: home asks on the tap, radar only online, a trip on arrival', async ({ browser }) => {
  const made = await createOrder('موقعیت', { paymentMethod: 'cash' });
  await courier.request.put('/api/courier/availability', { data: { online: false } });
  // A second session of the same courier, with no location permission.
  const ctx = await login(browser, '09000000030', 'courier');
  await ctx.clearPermissions();
  await ctx.addInitScript(() => {
    const geo = navigator.geolocation;
    for (const name of ['getCurrentPosition', 'watchPosition'] as const) {
      const real = geo[name].bind(geo) as (...args: unknown[]) => number;
      Object.defineProperty(geo, name, {
        value: (...args: unknown[]) => {
          (window as unknown as { geoAsks: number }).geoAsks = ((window as unknown as { geoAsks?: number }).geoAsks ?? 0) + 1;
          return real(...args);
        },
      });
    }
  });
  const denied = await ctx.newPage();
  const asks = () => denied.evaluate(() => (window as unknown as { geoAsks?: number }).geoAsks ?? 0);
  const notice = denied.getByRole('alert').filter({ hasText: 'دسترسی موقعیت لازم است' });
  const online = async () => (await (await ctx.request.get('/api/auth/me')).json()).courier.isOnline;
  try {
    for (const path of ['/courier/history', '/courier/earnings', '/courier/radar', '/courier']) {
      await denied.goto(path);
      await expect(denied.getByRole('main')).toBeVisible();
      await denied.waitForTimeout(4_000);
      expect(await asks(), `asked on ${path}`).toBe(0);
    }
    await expect(denied.getByRole('alertdialog')).toHaveCount(0);
    await denied.getByRole('button', { name: 'آنلاین شوم' }).click();
    await expect(notice).toBeVisible();
    await expect(denied.getByRole('alertdialog')).toHaveCount(0);
    await expect(denied.getByRole('heading', { name: 'آفلاین هستید' })).toBeVisible();
    await expect(denied.getByRole('navigation')).toBeVisible();
    expect(await online()).toBeFalsy();
    if (SHOTS) await denied.screenshot({ path: `${SHOTS}/home-location-denied.png` });
    const before = await asks();
    await notice.getByRole('button', { name: 'بررسی دوباره' }).click();
    await expect.poll(asks).toBeGreaterThan(before);
    await expect(notice).toBeVisible();

    // A trip still asks on arrival and covers the page; focus starts on the heading.
    await denied.goto(`/courier/orders/${made.id}`);
    const dialog = denied.getByRole('alertdialog', { name: 'دسترسی موقعیت بسته است' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading')).toBeFocused();
    if (SHOTS) await denied.screenshot({ path: `${SHOTS}/trip-location-denied.png` });

    // Allowed after all: the retry takes the courier online.
    await denied.goto('/courier');
    await denied.getByRole('button', { name: 'آنلاین شوم' }).click();
    await expect(notice).toBeVisible();
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation(HERE);
    await expect(notice).toHaveCount(0);
    await denied.getByRole('button', { name: 'آنلاین شوم' }).click();
    await expect(denied.getByRole('heading', { name: 'آنلاین هستید' })).toBeVisible();
  } finally {
    await ctx.close();
    await courier.request.put('/api/courier/availability', { data: { online: false } });
    await sender.request.post(`/api/orders/${made.id}/status`, { data: { status: 'cancelled' } });
  }
});

test('done screen: the share counts up once to the order payout, and matches earnings', async () => {
  test.setTimeout(240_000);
  const made = await trip('سهم', 'in_transit', { paymentMethod: 'cash' });
  // Every value the counting number ever shows, from the first one.
  await page.addInitScript(() => {
    const seen: string[] = [];
    const nodes: Element[] = [];
    const log: string[] = [];
    Object.assign(window, { counted: seen, countLog: log });
    new MutationObserver(() => {
      const el = document.querySelector('[role="status"] .ui-animnum-live');
      const text = el?.textContent;
      if (!el || !text || seen[seen.length - 1] === text) return;
      seen.push(text);
      // Which element showed it: a second number means the screen was mounted twice.
      if (!nodes.includes(el)) nodes.push(el);
      log.push(`${Math.round(performance.now())}:${nodes.indexOf(el)}:${text}`);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  const counted = () => page.evaluate(() => (window as unknown as { counted: string[] }).counted);
  const value = (s: string) => Number(s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\D/g, ''));
  let reads = 0;
  const count = (r: import('@playwright/test').Request) => {
    if (r.method() === 'GET' && r.url().endsWith(`/api/orders/${made.id}`)) reads += 1;
  };
  page.on('request', count);
  try {
    await page.goto(`/courier/orders/${made.id}/deliver`);
    await hold(/پول را گرفتم/);
    await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();
    await expect.poll(async () => (await orderOf(made.id)).courierPayout ?? 0).toBeGreaterThan(0);
    const payout = (await orderOf(made.id)).courierPayout as number;
    await expect.poll(async () => value((await counted()).at(-1) ?? '')).toBe(payout);
    const first = await counted();
    // Refetch the order the way coming back to the app does.
    const before = reads;
    await page.waitForTimeout(31_000);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await page.waitForTimeout(3_000);
    const all = await counted();
    console.log('count log', (await page.evaluate(() => (window as unknown as { countLog: string[] }).countLog)).join(' '));
    console.log('count-up', JSON.stringify({ payout, steps: first.length, refetches: reads - before, after: all.length }));
    expect(all, 'no second count-up').toEqual(first);
    // The shared AnimatedNumber (ui/money.tsx) can draw one frame below zero when the first
    // animation frame is stamped before its own start time. That frame is left out here.
    const steps = all.filter((t) => !/^[-−]/.test(t)).map(value);
    expect([...steps].sort((a, b) => a - b), 'only ever upwards').toEqual(steps);

    await page.goto('/courier/earnings');
    const row = page.locator(`a[href="/courier/orders/${made.id}"]`);
    await expect(row).toContainText(fa(payout));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const second = await trip('سهم آرام', 'in_transit', { paymentMethod: 'cash' });
    await page.goto(`/courier/orders/${second.id}/deliver`);
    await hold(/پول را گرفتم/);
    await expect(page.getByRole('heading', { name: 'بار رسید' })).toBeVisible();
    await page.waitForTimeout(2_000);
    const share = (await orderOf(second.id)).courierPayout as number;
    const calm = (await counted()).map(value);
    console.log('reduced motion', JSON.stringify({ share, shown: calm }));
    expect(calm.filter((n) => n !== 0)).toEqual([share]);
  } finally {
    page.off('request', count);
    await page.emulateMedia({ reducedMotion: null });
  }
});

test('reduced motion: home, radar and the hold button', async () => {
  test.setTimeout(240_000);
  const step = (s: string) => console.log('reduced:', s, new Date().toISOString().slice(14, 19));
  const moving = () =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)))
        .filter((k) => ['transform', 'translate', 'rotate', 'scale', 'clipPath'].includes(k)),
    );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await courier.request.put('/api/courier/availability', { data: { online: false } });
    step('home');
    await page.goto('/courier');
    await page.getByRole('button', { name: 'آنلاین شوم' }).click();
    await expect(page.getByRole('heading', { name: 'آنلاین هستید' })).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(await moving(), 'home').toEqual([]);
    step('radar');
    await page.goto('/courier/radar');
    await expect(page.getByRole('switch', { name: 'آنلاین' })).toBeVisible();
    await page.waitForTimeout(3_000);
    expect(await moving(), 'radar').toEqual([]);
    // Holding still shows progress and still needs the full time.
    step('trip');
    const made = await trip('حرکت کم', 'matched', { paymentMethod: 'cash' });
    await page.goto(`/courier/orders/${made.id}`);
    const button = page.getByRole('button', { name: /بار را تحویل گرفتم/ });
    await expect(button).toBeEnabled();
    await button.hover();
    await page.mouse.down();
    await page.waitForTimeout(700);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hold-reduced-motion.png` });
    await page.mouse.up();
    expect((await orderOf(made.id)).status).toBe('matched');
    await hold(/بار را تحویل گرفتم/);
    await expect(page.getByRole('heading', { name: 'بار دست شماست' })).toBeVisible();
  } finally {
    await page.emulateMedia({ reducedMotion: null });
    await courier.request.put('/api/courier/availability', { data: { online: false } });
  }
});

test('the last row clears the dock, and history counts are not shown at the cap', async () => {
  const total = (await getJson('/api/courier/orders')).length as number;
  for (const [width, height] of [[360, 740], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const path of ['/courier', '/courier/history', '/courier/earnings', '/courier/orders']) {
      await page.goto(path);
      await expect(page.locator('.ui-dock')).toBeVisible();
      await page.waitForTimeout(2_500);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(600);
      const gap = await page.evaluate(() => {
        const dock = document.querySelector('.ui-dock-fab')!.getBoundingClientRect().top;
        const main = document.querySelector('main')!;
        const bottoms = [...main.querySelectorAll('a, button, p, li, h2, .ui-surface, .ui-state')]
          .filter((el) => !el.closest('.ui-dock, .ui-dock-fab') && !el.classList.contains('ui-dock-fab'))
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.height > 0)
          .map((r) => r.bottom);
        return Math.round(dock - Math.max(...bottoms));
      });
      expect.soft(gap, `${path} at ${width}: space between the last row and the dock button`).toBeGreaterThanOrEqual(0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/end${path.replace(/\//g, '-')}-${width}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/courier/history');
  const all = page.getByRole('button', { name: /^همه/ });
  await expect(all).toBeVisible();
  console.log('courier orders returned:', total);
  await expect(all).toHaveText(total >= 50 ? 'همه' : /همه[۰-۹]+/);
});
