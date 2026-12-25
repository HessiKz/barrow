/**
 * The incoming offer for couriers, against STAGING only. The offer endpoints are
 * mocked with the exact shapes of docs/redesign/DISPATCH.md; the courier is shown
 * as online and without an active order by patching the mocked /api/auth/me and
 * /api/courier/orders answers, so no staging state changes.
 *
 *   E2E_BASE_URL=http://localhost:13000 pnpm exec playwright test e2e/pages/courier-offer.spec.ts
 */
import fs from 'node:fs';
import { expect as baseExpect, test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 30_000 });
const BASE = process.env.E2E_BASE_URL ?? '';
const SHOTS = process.env.SHOTS ?? '/var/tmp/barrow-shots/v2/offer';
const HERE = { latitude: 35.7008, longitude: 51.3911 };
const VIEWPORTS: { width: number; height: number; tag: string }[] = [
  { width: 390, height: 844, tag: '390x844' },
  { width: 360, height: 640, tag: '360x640' },
  { width: 390, height: 700, tag: '390x700' },
];

test.skip(!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE), 'staging only');
test.describe.configure({ mode: 'default', timeout: 90_000 });
test.use({ baseURL: BASE });

fs.mkdirSync(SHOTS, { recursive: true });

type Reply = { status: number; body?: unknown };
type Api = {
  offer: () => Reply;
  accept: (r: Route) => Promise<void> | void;
  decline: (r: Route) => Promise<void> | void;
  offerHits: number;
  accepts: number;
  declines: number;
};

const ORDER_ID = '20000000-0000-4000-8000-0000000000aa';
const OFFER_ID = '40000000-0000-4000-8000-0000000000a1';

function order(tier: string, over: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    orderNumber: '900099',
    tier,
    status: 'placed',
    originAddress: 'میدان انقلاب، کوچهٔ آزادی، پلاک ۱۰',
    originLat: 35.7012,
    originLng: 51.4155,
    destinationAddress: 'بلوار کشاورز، خیابان قدس، پلاک ۲۵',
    destLat: 35.7068,
    destLng: 51.3986,
    walkingDistanceM: 1400,
    declaredWeightKg: 3,
    quotedPrice: 47000,
    paymentMethod: 'cash',
    paymentStatus: 'unpaid',
    paidBy: 'sender',
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function offer(tier = 'two_wheel', extra: Record<string, unknown> = {}, orderOver: Record<string, unknown> = {}) {
  return {
    id: OFFER_ID,
    order: order(tier, orderOver),
    etaSec: 240,
    etaSource: 'road',
    distanceM: 250,
    onMyWay: false,
    offeredAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30_000).toISOString(),
    remainingMs: 22_000,
    totalMs: 30_000,
    ...extra,
  };
}

function freshApi(): Api {
  return {
    offer: () => ({ status: 200, body: { mode: 'on', offer: null } }),
    accept: (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'matched', orderId: ORDER_ID }) }),
    decline: (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'declined' }) }),
    offerHits: 0,
    accepts: 0,
    declines: 0,
  };
}

async function courierContext(browser: Browser, viewport = VIEWPORTS[0], phone = '09000000021'): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    geolocation: HERE,
    permissions: ['geolocation'],
  });
  await ctx.route((url) => !url.href.startsWith(BASE), (r) => r.abort());
  const res = await ctx.request.post('/api/auth/password-login', {
    data: { phone, password: 'Staging123', role: 'courier' },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ctx;
}

/** Installs the mocks on the context. Later calls to `api` fields change the answers. */
async function install(ctx: BrowserContext, api: Api) {
  // Online and no active order, from the real answer with two fields changed.
  await ctx.route('**/api/auth/me', async (r) => {
    const res = await r.fetch();
    const json = (await res.json().catch(() => null)) as { courier?: { isOnline: boolean } } | null;
    // A dev-server compile can answer with a page instead of JSON: pass that through.
    if (!json) return r.fulfill({ response: res });
    if (json.courier) json.courier.isOnline = true;
    await r.fulfill({ response: res, json });
  });
  await ctx.route('**/api/courier/orders', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/api/courier/location', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await ctx.route('**/api/courier/offer', (r) => {
    api.offerHits += 1;
    const reply = api.offer();
    return r.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.body ?? {}) });
  });
  await ctx.route('**/api/courier/offers/*/accept', (r) => {
    api.accepts += 1;
    return api.accept(r);
  });
  await ctx.route('**/api/courier/offers/*/decline', (r) => {
    api.declines += 1;
    return api.decline(r);
  });
}

const acceptButton = (page: Page) => page.getByRole('button', { name: 'قبول سفارش' });
const refuseButton = (page: Page) => page.getByRole('button', { name: 'رد کردن' });
const dialog = (page: Page) => page.getByRole('dialog');

async function openCourier(ctx: BrowserContext, path = '/courier'): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(path, { timeout: 90_000 });
  return page;
}

/** Shows the screen for `api` and waits for it to be on screen. */
async function showOffer(browser: Browser, api: Api, viewport = VIEWPORTS[0]) {
  const ctx = await courierContext(browser, viewport);
  await install(ctx, api);
  const page = await openCourier(ctx);
  await expect(dialog(page)).toBeVisible({ timeout: 60_000 });
  return { ctx, page };
}

test('shows at 390x844, 360x640 and 390x700 with the main button always visible', async ({ browser }) => {
  for (const vp of VIEWPORTS) {
    const api = freshApi();
    api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 22_000 }) } });
    const { ctx, page } = await showOffer(browser, api, vp);
    await page.waitForTimeout(700);
    await expect(acceptButton(page)).toBeVisible();
    await expect(refuseButton(page)).toBeVisible();
    const box = await acceptButton(page).boundingBox();
    expect(box && box.y + box.height <= vp.height, `button inside ${vp.tag}`).toBeTruthy();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `no sideways scroll at ${vp.tag}`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/incoming-${vp.tag}.png` });
    await ctx.close();
  }
});

test('entrance frames', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('four_wheel', { remainingMs: 30_000 }) } });
  const ctx = await courierContext(browser);
  await install(ctx, api);
  const page = await openCourier(ctx);
  await expect(dialog(page)).toBeVisible({ timeout: 60_000 });
  // Screenshots take longer than the entrance, so the running animations are paused and stepped to fixed times.
  await page.evaluate(() => {
    const root = document.querySelector('[role="dialog"]');
    if (!root) return;
    for (const a of root.getAnimations({ subtree: true })) a.pause();
  });
  const frames = [0, 20, 40, 60, 90, 130, 200, 300];
  for (const [i, t] of frames.entries()) {
    await page.evaluate((ms) => {
      const root = document.querySelector('[role="dialog"]');
      for (const a of root?.getAnimations({ subtree: true }) ?? []) a.currentTime = ms;
    }, t);
    await page.screenshot({ path: `${SHOTS}/entrance-${String(i + 1).padStart(2, '0')}-${t}ms.png` });
  }
  await ctx.close();
});

test('four vehicles, long addresses and a seven digit fare', async ({ browser }) => {
  for (const tier of ['on_foot', 'two_wheel', 'hand_cart', 'four_wheel']) {
    const api = freshApi();
    api.offer = () => ({
      status: 200,
      body: {
        mode: 'on',
        offer: offer(tier, { onMyWay: true, etaSec: 720 }, {
          quotedPrice: 1234567,
          originAddress: 'تهران، بازار بزرگ، سرای آزادی، حجرهٔ شمارهٔ دوازده، پشت ساختمان قدیمی ورودی شمالی، طبقهٔ دوم، واحد ۳۰۴ و ۳۰۵',
          destinationAddress: 'تهران، مولوی، خیابان صاحب‌جمع، کوچهٔ بی‌نام، پلاک ۸۸، زنگ آخر، ساختمان سفید با درب آبی رنگ',
        }),
      },
    });
    const { ctx, page } = await showOffer(browser, api, VIEWPORTS[1]);
    await page.waitForTimeout(700);
    await expect(acceptButton(page)).toBeVisible();
    await expect(page.getByText('۱٬۲۳۴٬۵۶۷')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/vehicle-${tier}-360x640.png` });
    await ctx.close();
  }
});

test('double tap on accept sends one request; the offer stays while the accept is in flight', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('four_wheel', { remainingMs: 25_000 }) } });
  api.accept = async (r) => {
    // The offer is gone on the server while the request is in flight.
    api.offer = () => ({ status: 200, body: { mode: 'on', offer: null } });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'matched', orderId: ORDER_ID }) });
  };
  const { ctx, page } = await showOffer(browser, api);
  await acceptButton(page).dblclick();
  await page.waitForTimeout(600);
  expect(api.accepts).toBe(1);
  await expect(dialog(page)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/accept-in-flight.png` });
  await page.waitForURL(`**/courier/orders/${ORDER_ID}`, { timeout: 30_000 });
  expect(api.accepts).toBe(1);
  await ctx.close();
});

test('refuse closes at once with a toast, and the next offer comes', async ({ browser }) => {
  const api = freshApi();
  const second = { ...offer('hand_cart', {}, { quotedPrice: 136000 }), id: '40000000-0000-4000-8000-0000000000b2' };
  let current: unknown = offer('two_wheel');
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: current } });
  api.decline = (r) => {
    current = second;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'declined' }) });
  };
  const { ctx, page } = await showOffer(browser, api);
  await refuseButton(page).click();
  await expect(page.getByText('رد شد. پیشنهاد بعدی می‌آید.')).toBeVisible();
  await expect(page.getByText('۱۳۶٬۰۰۰')).toBeVisible({ timeout: 20_000 });
  expect(api.declines).toBe(1);
  await ctx.close();
});

test('404 and 500 show nothing and poll slowly', async ({ browser }) => {
  for (const status of [404, 500]) {
    const api = freshApi();
    api.offer = () => ({ status, body: { error: 'x' } });
    const ctx = await courierContext(browser);
    await install(ctx, api);
    const page = await openCourier(ctx);
    await page.waitForTimeout(4000);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText(/خطا|مشکلی|دوباره/)).toHaveCount(0);
    expect(api.offerHits, `${status}: slow polling`).toBeLessThanOrEqual(3);
    await ctx.close();
  }
});

test('a network failure on accept keeps the screen and allows another try', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 28_000 }) } });
  let first = true;
  api.accept = (r) => {
    if (first) {
      first = false;
      return r.abort('connectionfailed');
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'matched', orderId: ORDER_ID }) });
  };
  const { ctx, page } = await showOffer(browser, api);
  await acceptButton(page).click();
  await expect(page.locator('p[role="alert"]')).toContainText('ارتباط با سرور برقرار نشد');
  await expect(dialog(page)).toBeVisible();
  await expect(acceptButton(page)).toBeEnabled();
  await acceptButton(page).click();
  await page.waitForURL(`**/courier/orders/${ORDER_ID}`, { timeout: 30_000 });
  expect(api.accepts).toBe(2);
  await ctx.close();
});

test('time over closes the screen and says so', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('on_foot', { remainingMs: 1500 }) } });
  const { ctx, page } = await showOffer(browser, api);
  await expect(page.getByText('زمان این پیشنهاد تمام شد')).toBeVisible({ timeout: 10_000 });
  await expect(dialog(page)).toHaveCount(0);
  await ctx.close();
});

test('an offer cancelled on the server says so', async ({ browser }) => {
  const api = freshApi();
  let current: unknown = offer('two_wheel');
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: current } });
  const { ctx, page } = await showOffer(browser, api);
  current = { mode: 'on', offer: null };
  await expect(page.getByText('این سفارش لغو شد')).toBeVisible({ timeout: 15_000 });
  await expect(dialog(page)).toHaveCount(0);
  await ctx.close();
});

test('too late: an accept answered 409 offer_expired says what happened and never shows success', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 25_000 }) } });
  api.accept = (r) =>
    r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'offer expired', code: 'offer_expired' }) });
  const { ctx, page } = await showOffer(browser, api);
  await acceptButton(page).click();
  await expect(page.getByText('زمان این پیشنهاد تمام شد')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(page.url()).not.toContain(`/courier/orders/${ORDER_ID}`);
  await ctx.close();
});

test('not on the registration pages', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel') } });
  // 09000000025 is a courier whose KYC is really pending in the seed; the mocked me answer says online.
  const ctx = await courierContext(browser, VIEWPORTS[0], '09000000025');
  await install(ctx, api);
  const page = await openCourier(ctx, '/courier/kyc/pending');
  await page.waitForTimeout(3000);
  await expect(page).toHaveURL(/\/courier\/kyc\/pending$/);
  await expect(dialog(page)).toHaveCount(0);
  await ctx.close();
});

test('focus moves into the dialog; reduced motion gives a fade', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('hand_cart', { remainingMs: 25_000 }) } });
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    reducedMotion: 'reduce',
    geolocation: HERE,
    permissions: ['geolocation'],
  });
  await ctx.route((url) => !url.href.startsWith(BASE), (r) => r.abort());
  const login = await ctx.request.post('/api/auth/password-login', {
    data: { phone: '09000000021', password: 'Staging123', role: 'courier' },
  });
  expect(login.ok(), await login.text()).toBeTruthy();
  await install(ctx, api);
  const page = await openCourier(ctx);
  await expect(dialog(page)).toBeVisible({ timeout: 60_000 });
  const inside = await page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)));
  expect(inside, 'focus is inside the dialog').toBeTruthy();
  const anim = await page.evaluate(() => {
    const sky = document.querySelector('[role="dialog"] .ui-field-top');
    return sky ? getComputedStyle(sky).animationName : '';
  });
  expect(anim, 'sky fades under reduced motion').toContain('offer-fade');
  await ctx.close();
});

async function inViewport(locator: ReturnType<Page['getByText']>, vp: { width: number; height: number }) {
  const box = await locator.first().boundingBox();
  return Boolean(box && box.y >= 0 && box.y + box.height <= vp.height && box.x >= 0 && box.x + box.width <= vp.width);
}

test('360x640 with one-line addresses: fare, tags, both addresses, main button and refuse all in view', async ({ browser }) => {
  const vp = VIEWPORTS[1]!;
  const api = freshApi();
  api.offer = () => ({
    status: 200,
    body: {
      mode: 'on',
      offer: offer('two_wheel', { remainingMs: 25_000 }, {
        originAddress: 'میدان انقلاب، پلاک ۱۰',
        destinationAddress: 'بلوار کشاورز، پلاک ۲۵',
      }),
    },
  });
  const { ctx, page } = await showOffer(browser, api, vp);
  await page.waitForTimeout(700);
  for (const text of ['میدان انقلاب، پلاک ۱۰', 'بلوار کشاورز، پلاک ۲۵', '۲۵۰ متر تا مبدأ', '۴۷٬۰۰۰']) {
    expect(await inViewport(page.getByText(text, { exact: false }), vp), `${text} in view`).toBeTruthy();
  }
  expect(await inViewport(acceptButton(page), vp), 'main button in view').toBeTruthy();
  expect(await inViewport(refuseButton(page), vp), 'refuse in view').toBeTruthy();
  const scrolls = await page.getByTestId('offer-body').evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(scrolls, 'body does not scroll with one-line addresses').toBeLessThanOrEqual(40);
  await page.screenshot({ path: `${SHOTS}/incoming-360x640-one-line.png` });
  await ctx.close();
});

test('two-line addresses at 360x640: the body scrolls and a fade shows there is more', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({
    status: 200,
    body: {
      mode: 'on',
      offer: offer('four_wheel', { remainingMs: 25_000, onMyWay: true }, {
        originAddress: 'تهران، بازار بزرگ، سرای آزادی، حجرهٔ شمارهٔ دوازده، پشت ساختمان قدیمی ورودی شمالی',
        destinationAddress: 'تهران، مولوی، خیابان صاحب‌جمع، کوچهٔ بی‌نام، پلاک ۸۸، زنگ آخر، ساختمان سفید',
      }),
    },
  });
  const { ctx, page } = await showOffer(browser, api, VIEWPORTS[1]);
  await page.waitForTimeout(700);
  await expect(page.getByTestId('offer-fade')).toHaveCSS('opacity', '1');
  await expect(acceptButton(page)).toBeVisible();
  await expect(refuseButton(page)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/incoming-360x640-two-line.png` });
  await ctx.close();
});

test('the last five seconds: the number beats', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 4_000 }) } });
  const { ctx, page } = await showOffer(browser, api);
  const number = page.locator('[role="dialog"] b').filter({ hasText: /[۱-۵]/ }).first();
  await expect(number).toHaveClass(/beat/);
  await expect(number).toHaveCSS('animation-name', /offer-beat/);
  await ctx.close();
});

test('announcements: the start and the 10-second mark in the live region', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 12_000 }) } });
  const { ctx, page } = await showOffer(browser, api);
  const live = page.locator('p[role="status"]');
  await expect(live).toContainText('پیشنهاد سفارش رسید. ۱۲ ثانیه وقت دارید.');
  await expect(live).toContainText('۱۰ ثانیه مانده.', { timeout: 15_000 });
  await ctx.close();
});

test('the back gesture and Escape do not refuse', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 25_000 }) } });
  const { ctx, page } = await showOffer(browser, api);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await expect(dialog(page)).toBeVisible();
  await page.goto('/courier/orders', { timeout: 90_000 });
  await page.goBack({ timeout: 90_000 });
  await expect(dialog(page)).toBeVisible({ timeout: 60_000 });
  expect(api.declines, 'no refusal from Escape or back').toBe(0);
  expect(api.accepts).toBe(0);
  await ctx.close();
});

test('focus returns to where it was after the offer closes', async ({ browser }) => {
  const api = freshApi();
  const ctx = await courierContext(browser);
  await install(ctx, api);
  const page = await openCourier(ctx);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'probe';
    b.textContent = 'probe';
    document.body.appendChild(b);
    b.focus();
  });
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel', { remainingMs: 25_000 }) } });
  await expect(dialog(page)).toBeVisible({ timeout: 20_000 });
  await refuseButton(page).click();
  await expect(dialog(page)).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('probe');
  await ctx.close();
});

test('no offer while the courier has an active order', async ({ browser }) => {
  const api = freshApi();
  api.offer = () => ({ status: 200, body: { mode: 'on', offer: offer('two_wheel') } });
  const ctx = await courierContext(browser);
  await install(ctx, api);
  await ctx.route('**/api/courier/orders', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ ...order('two_wheel'), status: 'matched' }]) }),
  );
  const page = await openCourier(ctx);
  await page.waitForTimeout(4000);
  await expect(dialog(page)).toHaveCount(0);
  expect(api.offerHits, 'the offer is not even asked for').toBe(0);
  await ctx.close();
});

test('short phones: whole wheels, clear tags, a gap between the addresses, two lines each', async ({ browser }) => {
  for (const vp of [VIEWPORTS[1]!, VIEWPORTS[2]!]) {
    for (const tier of ['on_foot', 'two_wheel', 'hand_cart', 'four_wheel']) {
      const api = freshApi();
      api.offer = () => ({
        status: 200,
        body: {
          mode: 'on',
          offer: offer(tier, { onMyWay: true, etaSec: 720 }, {
            originAddress: 'تهران، بازار بزرگ، سرای آزادی، حجرهٔ شمارهٔ دوازده، پشت ساختمان قدیمی ورودی شمالی، طبقهٔ دوم، واحد ۳۰۴ و ۳۰۵',
            destinationAddress: 'تهران، مولوی، خیابان صاحب‌جمع، کوچهٔ بی‌نام، پلاک ۸۸، زنگ آخر، ساختمان سفید با درب آبی رنگ',
          }),
        },
      });
      const { ctx, page } = await showOffer(browser, api, vp);
      await page.waitForTimeout(900);
      const m = await page.evaluate(() => {
        const root = document.querySelector('[role="dialog"]')!;
        const box = (e: Element) => e.getBoundingClientRect();
        const sky = box(root.querySelector('.ui-field-top')!);
        const car = box(root.querySelector('.ui-scene svg')!);
        const stops = Array.from(root.querySelectorAll('.ui-route-stop'));
        const lines = Array.from(root.querySelectorAll<HTMLElement>('.ui-route-hit b')).map(
          (b) => b.clientHeight / parseFloat(getComputedStyle(b).lineHeight),
        );
        const tag = root.querySelector('.ui-badge')!;
        return {
          under: car.bottom - sky.bottom,
          gap: box(stops[1]!).top - box(stops[0]!).bottom,
          lines: Math.max(...lines),
          padding: parseFloat(getComputedStyle(tag).paddingLeft),
        };
      });
      expect(m.under, `${tier} ${vp.tag}: vehicle inside the sky`).toBeLessThanOrEqual(0.5);
      expect(m.gap, `${tier} ${vp.tag}: gap`).toBeGreaterThanOrEqual(7.5);
      expect(m.lines, `${tier} ${vp.tag}: address lines`).toBeLessThanOrEqual(2.1);
      expect(m.padding).toBe(12);
      await page.screenshot({ path: `${SHOTS}/short-${tier}-${vp.tag}.png` });
      await ctx.close();
    }
  }
});
