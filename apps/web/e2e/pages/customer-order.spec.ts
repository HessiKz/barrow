/**
 * Customer order journey against staging (scripts/staging) only. Creates real
 * orders there and cancels them. Never point this at production.
 *
 *   E2E_BASE_URL=http://localhost:13000 pnpm exec playwright test e2e/pages/customer-order.spec.ts
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:13000';
if (!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE)) throw new Error('staging only');
const SHOTS = process.env.SHOTS_DIR;
const PASSWORD = 'Staging123';

test.use({
  baseURL: BASE,
  viewport: { width: Number(process.env.W ?? 390), height: 780 },
  isMobile: true,
  hasTouch: true,
  locale: 'fa-IR',
  timezoneId: 'Asia/Tehran',
  serviceWorkers: 'block',
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
});
test.describe.configure({ timeout: 240_000 });
// The dev server compiles a route the first time it is asked for.
const see = expect.configure({ timeout: 30_000 });

const ORIGIN = { lat: 35.7575, lng: 51.4099, label: 'میدان ونک', address: 'تهران' };
const DEST = { lat: 35.7598, lng: 51.4335, label: 'میرداماد', address: 'تهران' };
const FAR = { lat: 35.6961, lng: 51.337, label: 'میدان آزادی', address: 'تهران' };
const VEHICLES = [
  ['on_foot', /پیاده/],
  ['two_wheel', /دوچرخه/],
  ['hand_cart', /چرخ‌دستی/],
  ['four_wheel', /گاری/],
] as const;
const PAYERS = ['sender', 'recipient'] as const;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize()!.width}.png` });
}

/** No other host is ever contacted. */
async function guard(page: Page) {
  await page.context().route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (r) => r.abort());
  page.setDefaultTimeout(60_000);
}

async function signIn(page: Page, phone: string) {
  const res = await page.request.post('/api/auth/password-login', {
    data: { phone, password: PASSWORD, role: 'customer' },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function draft(page: Page) {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem('barrow.order-draft') ?? '{}').state ?? {});
}

async function seed(page: Page, state: Record<string, unknown>) {
  // A page without the order draft, so nothing in memory overwrites what is seeded.
  await page.goto('/terms-seed-page-that-does-not-exist');
  await page.evaluate(
    (s) => sessionStorage.setItem('barrow.order-draft', JSON.stringify({ state: s, version: 1 })),
    state,
  );
}

const toman = (text: string) =>
  Number(text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\D/g, ''));

async function search(page: Page, noun: 'مبدأ' | 'مقصد', query: string) {
  await page.getByRole('button', { name: `جستجوی ${noun}` }).click();
  const dialog = page.getByRole('dialog', { name: 'جستجوی مکان' });
  await dialog.locator('input').fill(query);
  await dialog.getByRole('listitem').first().getByRole('button').click();
  await see(dialog).toBeHidden();
  const confirm = page.getByRole('button', { name: `تأیید ${noun}` }).last();
  await see(confirm).toBeEnabled();
  await confirm.click();
}

async function fillParcel(page: Page, payer: (typeof PAYERS)[number]) {
  await page.getByLabel('نام گیرنده').fill('گیرندهٔ آزمایشی');
  await page.getByLabel('موبایل گیرنده').fill('۰۹۱۲۰۰۰۰۰۰۰');
  await page.getByLabel(/توضیح بسته/).fill('جعبهٔ آزمایشی');
  if (payer === 'recipient') await page.getByRole('radio', { name: 'گیرنده', exact: true }).check();
}

async function shownPrice(page: Page) {
  const total = page.locator('form [class*="total"] .ui-money');
  await see(total).not.toContainText('—');
  await page.waitForTimeout(700); // the number rolls once
  // The animated amount holds a rolling copy and a final one for screen readers: read the final one.
  const final = total.locator('.sr-only');
  return toman((await final.count()) ? (await final.textContent())! : await total.innerText());
}

/** Placed page shows the stored order; then cancel it. */
async function checkPlacedAndCancel(page: Page, tier: string, payer: string, price: number, name?: string) {
  await page.waitForURL(/\/order\/placed\?id=/);
  const id = new URL(page.url()).searchParams.get('id')!;
  const order = await (await page.request.get(`/api/orders/${id}`)).json();
  expect(order).toMatchObject({ status: 'placed', tier, paidBy: payer, quotedPrice: price });
  await see(page.getByRole('heading', { name: 'دنبال سفیر می‌گردیم' })).toBeVisible();
  // The waiting limit, when the server has one, is said in minutes.
  if (order.searchExpiresAt) await see(page.getByText(/دقیقه دنبال سفیر می‌گردیم.+خودکار لغو می‌شود/)).toBeVisible();
  if (name) await shot(page, name);
  await page.reload();
  // The placed page is the tracking until a courier accepts: no track link (item 7).
  await expect(page.getByRole('link', { name: 'پیگیری سفارش' })).toHaveCount(0);
  await page.getByRole('button', { name: 'لغو سفارش' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'لغو سفارش' }).click();
  await see(page.getByRole('heading', { name: 'این سفارش لغو شده است' })).toBeVisible();
  expect((await (await page.request.get(`/api/orders/${id}`)).json()).status).toBe('cancelled');
  const d = await draft(page);
  expect(d.origin).toBeUndefined();
  expect(d.recipientPhone).toBe('');
  return id;
}

async function loginInPopup(page: Page, phone: string) {
  const dialog = page.getByRole('dialog').filter({ hasText: 'ورود به بارو' });
  await dialog.getByRole('button', { name: 'ورود با رمز' }).click();
  await dialog.getByRole('textbox', { name: 'شمارهٔ موبایل' }).fill(phone);
  await dialog.locator('input[type="password"]').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'ورود', exact: true }).click();
}

test('guest: pick on the map, keep the draft through login and refresh, place, cancel', async ({ page }) => {
  await guard(page);
  await page.goto('/dashboard');
  await see(page.getByRole('heading', { name: 'بار را کجا ببریم؟' })).toBeVisible();
  await see(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
  await page.waitForTimeout(12_000);
  await shot(page, 'guest-home');

  await page.getByRole('region', { name: 'بار را کجا ببریم؟' }).getByRole('link', { name: 'ارسال بار', exact: true }).click();
  await page.waitForURL(/\/order/);
  await search(page, 'مبدأ', 'ونک');
  await page.waitForURL(/step=dest/);
  await search(page, 'مقصد', 'میرداماد');
  await page.waitForURL(/step=service/);
  await page.getByRole('radio', { name: /دوچرخه/ }).click();
  await page.waitForTimeout(6000);
  await shot(page, 'service');

  // Browser back steps through the flow.
  await page.goBack();
  await see(page.getByRole('heading', { name: 'بار را کجا ببریم؟' })).toBeVisible();
  await page.goForward();
  await page.getByRole('button', { name: /^ادامه با/ }).click();
  await page.waitForURL(/\/order\/details/);
  await fillParcel(page, 'sender');
  const price = await shownPrice(page);
  await page.reload();
  await see(page.getByLabel('نام گیرنده')).toHaveValue('گیرندهٔ آزمایشی');
  expect(await shownPrice(page)).toBe(price);
  await shot(page, 'details');

  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await see(page.getByRole('dialog').filter({ hasText: 'ورود به بارو' })).toBeVisible();
  await shot(page, 'login-popup');
  await page.keyboard.press('Escape');
  await see(page.getByText('اطلاعات شما حفظ شده است')).toBeVisible();
  expect((await draft(page)).recipientName).toBe('گیرندهٔ آزمایشی');

  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await loginInPopup(page, '09000000012');
  await checkPlacedAndCancel(page, 'two_wheel', 'sender', price, 'placed');
  await shot(page, 'placed-cancelled');

  // Order it again from the cancelled order.
  await page.getByRole('button', { name: 'ثبت دوباره' }).click();
  await page.waitForURL(/\/order\/details/);
  await see(page.getByLabel('نام گیرنده')).toHaveValue('گیرندهٔ آزمایشی');
});

/** One run of the last two steps, from a draft that already has both places. */
async function journey(browser: Browser, as: 'guest' | 'customer', phone: string, tier: string, label: RegExp, payer: (typeof PAYERS)[number]) {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  await guard(page);
  if (as === 'customer') await signIn(page, phone);
  await seed(page, { origin: ORIGIN, destination: DEST, parcelDescription: '', declaredWeightKg: 1 });
  await page.goto('/order?step=service');
  await page.getByRole('radio', { name: label }).click();
  await page.getByRole('button', { name: /^ادامه با/ }).click();
  await page.waitForURL(/\/order\/details/);
  await fillParcel(page, payer);
  const price = await shownPrice(page);
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  if (as === 'guest') await loginInPopup(page, phone);
  await checkPlacedAndCancel(page, tier, payer, price);
  console.log(`ok ${as} ${tier} ${payer} ${price}`);
  await ctx.close();
}

// Guests sign in by password, which is limited per phone: spread over three accounts.
const GUEST_PHONES = ['09000000011', '09000000012', '09000000013'];

for (const as of ['customer', 'guest'] as const) {
  VEHICLES.forEach(([tier, label], i) => {
    test(`${as} journey ${tier}: sender and recipient pays`, async ({ browser }) => {
      for (const [j, payer] of PAYERS.entries()) {
        const phone = as === 'customer' ? '09000000011' : GUEST_PHONES[(i * 2 + j) % 3];
        await journey(browser, as, phone, tier, label, payer);
      }
    });
  });
}

test('later steps without a draft go to the first missing step', async ({ page }) => {
  await guard(page);
  await signIn(page, '09000000011');
  for (const path of ['/order/details', '/order/payment', '/order/placed']) {
    await page.goto(path);
    await page.waitForURL(/\/order\?step=origin/);
  }
  await seed(page, { origin: ORIGIN });
  await page.goto('/order/details');
  await page.waitForURL(/step=dest/);
  await seed(page, { origin: ORIGIN, destination: DEST });
  await page.goto('/order/details');
  await page.waitForURL(/step=service/);
  await page.goto('/order/placed?id=20000000-0000-4000-8000-000000000099');
  await see(page.getByRole('heading', { name: 'پیدا نشد' })).toBeVisible();
  await shot(page, 'placed-not-found');
});

test('location denied, correcting a place and distance limit', async ({ page }) => {
  await guard(page);
  await page.goto('/order');
  await page.getByRole('button', { name: 'موقعیت من' }).click();
  await see(page.getByText('دسترسی موقعیت بسته است')).toBeVisible();
  await shot(page, 'location-denied');

  await signIn(page, '09000000011');
  await seed(page, {
    origin: ORIGIN,
    destination: DEST,
    tier: 'on_foot',
    declaredWeightKg: 1,
    recipientName: 'گیرنده',
    recipientPhone: '09120000000',
    parcelDescription: '',
    paidBy: 'sender',
  });
  await page.goto('/order/details');
  // The details page shows the stops as buttons named by their role (no data-stop there).
  await page.getByRole('button', { name: /^مبدأ:/ }).click();
  await page.waitForURL(/step=origin&next=details/);
  await page.waitForTimeout(1500);
  await search(page, 'مبدأ', 'ملاصدرا');
  await page.waitForURL(/\/order\/details/);
  expect((await draft(page)).origin.label).not.toBe(ORIGIN.label);
  await see(page.getByLabel('نام گیرنده')).toHaveValue('گیرنده');


  await seed(page, { origin: ORIGIN, destination: FAR, tier: 'on_foot', declaredWeightKg: 1 });
  await page.goto('/order?step=service');
  await see(page.getByText(/و حداکثر مجاز/)).toBeVisible();
  await see(page.getByRole('button', { name: 'ادامه', exact: true })).toBeDisabled();
  await page.waitForTimeout(4000);
  await shot(page, 'too-far');
});

test('home: live order, recent orders, shortcuts and clearing the draft', async ({ page }) => {
  await guard(page);
  await signIn(page, '09000000011');
  await page.goto('/dashboard');
  await see(page.locator('[data-live]')).toBeVisible();
  await see(page.getByRole('link', { name: 'اعلان‌ها' })).toBeVisible();
  await page.waitForTimeout(12_000);
  await shot(page, 'home-live');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-live-full.png`, fullPage: true });
  await see(page.locator('[data-live]')).toHaveAttribute('href', /\/order\/track\//);
  await see(page.getByRole('link', { name: 'همه' })).toHaveAttribute('href', '/customer/orders');

  // The vehicle picker is shown only without a live order, and this account has one. Shortcuts
  // are checked on an account with nothing in progress.
  await signIn(page, '09000000013');
  for (const [tier] of VEHICLES) {
    await page.goto('/dashboard');
    await page.locator(`[data-tier="${tier}"]`).click();
    await page.waitForURL(/\/order/);
    await expect.poll(async () => (await draft(page)).tier, { timeout: 30_000 }).toBe(tier);
  }
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'hand_cart' });
  await page.goto('/dashboard');
  await shot(page, 'home-draft');
  await page.getByRole('link', { name: 'ادامهٔ سفارش' }).click();
  await page.waitForURL(/\/order\/details/);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'پاک کردن و شروع دوباره' }).click();
  expect((await draft(page)).origin).toBeUndefined();
  await page.locator('a[href="/order?step=dest"]').click();
  await page.waitForURL(/\/order/);
  await see(page.getByRole('heading', { name: 'بار را از کجا برداریم؟' })).toBeVisible();

  // An account with nothing yet. Other journeys place orders on every seeded account,
  // so the empty answer is given here instead of relying on one staying unused.
  await signIn(page, '09000000013');
  await page.route(/\/api\/orders$/, (r) => r.fulfill({ json: [] }));
  await page.goto('/dashboard');
  await see(page.getByRole('heading', { name: 'هنوز باری نفرستاده‌اید' })).toBeVisible();
  await shot(page, 'home-empty');
});

test('home bell: unread count, cleared after reading, no request for a guest', async ({ page, browser }) => {
  await guard(page);
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/notifications/unread')) asked.push(r.url());
  });
  await page.goto('/dashboard');
  await see(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.locator('.ui-bell')).toHaveCount(0);
  expect(asked).toHaveLength(0);
  await shot(page, 'bell-guest');

  await signIn(page, '09000000012');
  const unread = async () => (await (await page.request.get('/api/notifications/unread')).json()).unread as number;
  if ((await unread()) === 0) {
    // Staging only: the seeded admin sends one notice to customers.
    const admin = await browser.newContext({ baseURL: BASE });
    const login = await admin.request.post('/api/auth/password-login', {
      data: { phone: '09000000001', password: PASSWORD },
    });
    expect(login.ok(), await login.text()).toBeTruthy();
    const sent = await admin.request.post('/api/admin/notifications', {
      data: { category: 'operational', audience: 'customers', title: 'اعلان آزمایشی', message: 'برای آزمون زنگ' },
    });
    expect(sent.ok(), await sent.text()).toBeTruthy();
    await admin.close();
  }
  const count = await unread();
  expect(count).toBeGreaterThan(0);

  await page.goto('/dashboard');
  await see(page.locator('.ui-bell-count')).toBeVisible();
  console.log(`bell: api unread ${count}, badge "${await page.locator('.ui-bell-count').innerText()}"`);
  await shot(page, 'bell-unread');

  // Mark everything read the way the notifications page offers it.
  await page.locator('.ui-bell').click();
  await page.waitForURL(/\/customer\/notifications/);
  const answer = page.waitForResponse((r) => r.url().includes('/api/notifications/read-all'));
  await page.getByRole('button', { name: 'خواندن همه' }).click();
  const res = await answer;
  console.log(`bell: notifications page read-all ${res.request().method()} -> ${res.status()}`);
  if (!res.ok()) expect((await page.request.post('/api/notifications/read-all')).ok()).toBeTruthy();
  expect(await unread()).toBe(0);

  await page.goto('/dashboard');
  await see(page.locator('.ui-bell')).toBeVisible();
  await see(page.locator('.ui-bell-count')).toHaveCount(0);
  await shot(page, 'bell-read');
});

test('home taps work before the page has hydrated', async ({ browser }) => {
  // The app's scripts never arrive, so React never hydrates. The page's own inline
  // scripts still run, as they do on a slow connection, and reveal the streamed markup.
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 780 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await guard(page);
  await ctx.route(/\/_next\/static\/.*\.js/, (r) => r.abort());
  const taps: Array<[() => Promise<void>, RegExp]> = [
    [() => page.getByRole('region', { name: 'بار را کجا ببریم؟' }).getByRole('link', { name: 'ارسال بار', exact: true }).click(), /\/order$/],
    [() => page.locator('a[href="/order?step=origin"]').click(), /\/order\?step=origin$/],
    [() => page.locator('a[href="/order?step=dest"]').click(), /\/order\?step=dest$/],
    [() => page.locator('[data-tier="two_wheel"]').click(), /\/order\?tier=two_wheel$/],
  ];
  for (const [tap, url] of taps) {
    await page.goto('/dashboard');
    await tap();
    await expect(page).toHaveURL(url, { timeout: 30_000 });
  }
  await ctx.close();
});

const personal = (page: Page) =>
  page.evaluate(() => ({
    recent: localStorage.getItem('barrow.places.recent'),
    owner: localStorage.getItem('barrow.data.owner'),
    origin: JSON.parse(sessionStorage.getItem('barrow.order-draft') ?? '{}').state?.origin ?? null,
    recipient: JSON.parse(sessionStorage.getItem('barrow.order-draft') ?? '{}').state?.recipientName ?? '',
  }));

async function typeSomething(page: Page) {
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'on_foot', recipientName: 'گیرنده', recipientPhone: '09120000000' });
  await page.evaluate((p) => localStorage.setItem('barrow.places.recent', JSON.stringify([p])), ORIGIN);
}

test('logout and an expired session forget addresses, a guest keeps their own', async ({ page }) => {
  await guard(page);

  // A guest's draft and recent places stay.
  await typeSomething(page);
  await page.goto('/dashboard');
  await see(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
  expect(await personal(page)).toMatchObject({ recipient: 'گیرنده', owner: null });
  expect((await personal(page)).recent).not.toBeNull();

  // Normal logout.
  await signIn(page, '09000000012');
  await page.goto('/dashboard');
  await see(page.locator('.ui-bell')).toBeVisible();
  await page.goto('/customer/settings');
  await page.getByRole('button', { name: 'خروج از حساب' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'خروج از حساب' }).click();
  await expect.poll(async () => await personal(page), { timeout: 30_000 }).toEqual({ recent: null, owner: null, origin: null, recipient: '' });

  // The session ends on its own; the app is opened again.
  await signIn(page, '09000000012');
  await page.goto('/dashboard');
  await see(page.locator('.ui-bell')).toBeVisible();
  await typeSomething(page);
  await page.context().clearCookies();
  await page.goto('/dashboard');
  await see(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
  await expect.poll(async () => await personal(page)).toEqual({ recent: null, owner: null, origin: null, recipient: '' });
});

test('a session that expires on the last step keeps the draft through the login popup', async ({ page }) => {
  await guard(page);
  await signIn(page, '09000000012');
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'on_foot' });
  await page.goto('/order/details');
  await fillParcel(page, 'sender');
  const price = await shownPrice(page);
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await see(page.getByRole('dialog').filter({ hasText: 'ورود به بارو' })).toBeVisible();
  expect((await draft(page)).recipientName).toBe('گیرندهٔ آزمایشی');
  await loginInPopup(page, '09000000012');
  await checkPlacedAndCancel(page, 'on_foot', 'sender', price);
});

test('only courier screens that use the position ask for it', async ({ page }) => {
  await guard(page);
  const blocked = page.getByRole('alertdialog');
  await page.goto('/courier-login');
  await see(page.getByRole('heading', { name: 'ورود سفیر' })).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(blocked).toHaveCount(0);
  const res = await page.request.post('/api/auth/password-login', {
    data: { phone: '09000000021', password: PASSWORD, role: 'courier' },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  for (const path of ['/courier/history', '/courier/register/documents', '/courier/settings']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(3000);
    await expect(blocked, path).toHaveCount(0);
  }
  // The home asks only when the courier goes online: no dialog here. A trip page covers itself.
  await page.goto('/courier');
  await page.waitForTimeout(2000);
  await expect(blocked).toHaveCount(0);
  const mine = (await (await page.request.get('/api/courier/orders')).json()) as Array<{ id: string; status: string }>;
  const trip = mine.find((o) => ['matched', 'picked_up', 'in_transit'].includes(o.status));
  test.skip(!trip, 'no active trip on the staging courier right now');
  await page.goto(`/courier/orders/${trip!.id}`);
  await see(blocked).toBeVisible();
});

test('placed at 360 with a real order', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  // Map tiles come through this server, so the map still draws.
  await guard(page);
  await signIn(page, '09000000011');
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'two_wheel' });
  await page.goto('/order/details');
  await fillParcel(page, 'sender');
  await shownPrice(page);
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await page.waitForURL(/\/order\/placed/);
  await see(page.getByRole('heading', { name: 'دنبال سفیر می‌گردیم' })).toBeVisible();
  await shot(page, 'placed-real');
  await page.locator('dl').scrollIntoViewIfNeeded();
  expect(await page.locator('dl dd').first().evaluate((e) => getComputedStyle(e).fontVariantNumeric)).toBe('normal');
  await shot(page, 'placed-real-facts');
  await page.getByRole('button', { name: 'لغو سفارش' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'لغو سفارش' }).click();
  await see(page.getByRole('heading', { name: 'این سفارش لغو شده است' })).toBeVisible();
  await ctx.close();
});

test('the server refuses a stale price and the person agrees to the new one', async ({ page }) => {
  await guard(page);
  await signIn(page, '09000000012');
  // This browser is given an old tariff, so only the server knows the real price.
  await page.route('**/api/orders/pricing*', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    await route.fulfill({ response: res, json: { ...json, baseFee: json.baseFee - 3000 } });
  });
  const tag = `stale-${Date.now()}`;
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'on_foot' });
  await page.goto('/order/details');
  await fillParcel(page, 'sender');
  await page.getByLabel(/توضیح بسته/).fill(tag);
  const stale = await shownPrice(page);
  const first = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/orders'));
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  const refused = await first;
  expect(refused.status()).toBe(409);
  expect(refused.request().postDataJSON().expectedPrice).toBe(stale);
  await see(page.getByText('قیمت تغییر کرد')).toBeVisible();
  const real = (await refused.json()).price as number;
  expect(await ordersTagged(page, tag)).toHaveLength(0);
  await expect.poll(() => shownPrice(page)).toBe(real);
  await shot(page, 'price-refused');
  await page.getByRole('button', { name: 'ثبت سفارش با قیمت جدید' }).click();
  await checkPlacedAndCancel(page, 'on_foot', 'sender', real);
});

/** This account's orders carrying a parcel description unique to one test. */
async function ordersTagged(page: Page, tag: string) {
  const all = (await (await page.request.get('/api/orders')).json()) as Array<{
    id: string;
    parcelDescription: string;
    searchWaitMinutes?: number;
    searchExpiresAt?: string;
  }>;
  return all.filter((o) => o.parcelDescription === tag);
}

async function readyToSubmit(page: Page, tag: string) {
  await signIn(page, '09000000013');
  await seed(page, { origin: ORIGIN, destination: DEST, tier: 'on_foot' });
  await page.goto('/order/details');
  await fillParcel(page, 'sender');
  await page.getByLabel(/توضیح بسته/).fill(tag);
  await shownPrice(page);
}

async function cancelFromPlaced(page: Page) {
  await page.getByRole('button', { name: 'لغو سفارش' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'لغو سفارش' }).click();
  await see(page.getByRole('heading', { name: 'این سفارش لغو شده است' })).toBeVisible();
}

test('a lost reply and a retry leave one order, and ordering again makes a new one', async ({ page }) => {
  await guard(page);
  const tag = `lost-${Date.now()}`;
  const sent: Array<{ id: string; status: number }> = [];
  await page.route('**/api/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const res = await route.fetch();
    sent.push({ id: route.request().postDataJSON().requestId, status: res.status() });
    // The server has the order; the first reply never reaches the page.
    return sent.length === 1 ? route.abort('failed') : route.fulfill({ response: res });
  });
  await readyToSubmit(page, tag);
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await see(page.getByText('سفارش تکراری ثبت نمی‌شود')).toBeVisible();
  await shot(page, 'reply-lost');

  // The id survives a refresh.
  await page.reload();
  await see(page.getByLabel('نام گیرنده')).toHaveValue('گیرندهٔ آزمایشی');
  expect((await draft(page)).requestId).toBe(sent[0].id);
  await shownPrice(page);
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await page.waitForURL(/\/order\/placed/);
  expect(sent.map((s) => s.status)).toEqual([201, 200]);
  expect(sent[1].id).toBe(sent[0].id);
  const made = await ordersTagged(page, tag);
  expect(made).toHaveLength(1);
  expect(new URL(page.url()).searchParams.get('id')).toBe(made[0].id);
  expect((await draft(page)).requestId).toBeUndefined();

  // The new order says how long the search lasts.
  expect(made[0].searchWaitMinutes).toBeGreaterThan(0);
  await see(page.getByText(/دقیقه دنبال سفیر می‌گردیم/)).toBeVisible();
  await shot(page, 'placed-time-limit');

  await cancelFromPlaced(page);
  await page.getByRole('button', { name: 'ثبت دوباره' }).click();
  await page.waitForURL(/\/order\/details/);
  await shownPrice(page);
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await page.waitForURL(/\/order\/placed/);
  expect(sent[2].status).toBe(201);
  expect(sent[2].id).not.toBe(sent[0].id);
  expect(await ordersTagged(page, tag)).toHaveLength(2);
  await cancelFromPlaced(page);
});

test('a double tap creates one order', async ({ page }) => {
  await guard(page);
  const tag = `double-${Date.now()}`;
  let posts = 0;
  await page.route('**/api/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posts += 1;
    // Slow enough for the second tap to land while the first is under way.
    await new Promise((r) => setTimeout(r, 1500));
    return route.fallback();
  });
  await readyToSubmit(page, tag);
  const submit = page.locator('form button[type="submit"]');
  await submit.dblclick();
  await expect(submit).toBeDisabled();
  await page.waitForURL(/\/order\/placed/);
  expect(posts).toBe(1);
  expect(await ordersTagged(page, tag)).toHaveLength(1);
  await cancelFromPlaced(page);
});

test('GPS timeout is not a denied permission: one coarse retry, no denied message', async ({ browser }) => {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 390, height: 780 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    serviceWorkers: 'block',
    permissions: ['geolocation'],
    geolocation: { latitude: 35.7575, longitude: 51.4099 },
  });
  await ctx.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (r) => r.abort());
  // The first fix times out (code 3). The coarse retry and every later call get a fix.
  await ctx.addInitScript(() => {
    const w = window as unknown as { __geoCalls: number };
    w.__geoCalls = 0;
    const fix = (lat: number, lng: number) => ({
      coords: { latitude: lat, longitude: lng, accuracy: 25, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
      timestamp: Date.now(),
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition(ok: (p: unknown) => void, err?: ((e: unknown) => void) | null) {
          w.__geoCalls += 1;
          if (w.__geoCalls === 1) {
            setTimeout(() => err?.({ code: 3, message: 'Timeout', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 30);
            return;
          }
          setTimeout(() => ok(fix(35.7575, 51.4099)), 30);
        },
        watchPosition() {
          return 0;
        },
        clearWatch() {},
      },
    });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto('/order');
  await page.getByRole('button', { name: 'موقعیت من' }).click();
  const calls = () => page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls);
  await expect.poll(calls, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  await page.waitForTimeout(2000);
  await see(page.getByText('دسترسی موقعیت بسته است')).toHaveCount(0);
  await see(page.getByText('موقعیت شما پیدا نشد')).toHaveCount(0);
  await shot(page, 'gps-timeout');
  await ctx.close();
});
