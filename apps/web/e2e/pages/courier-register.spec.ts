/**
 * A new courier, from the first screen to an order, on STAGING only (scripts/staging, port 13000).
 * Every test makes its own courier and can be run alone (-g). The camera and microphone are
 * Chromium's fake devices, so nothing here says how a real phone behaves.
 */
import { expect as baseExpect, request as apiRequest, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { e2eBaseUrl } from '../base-url';
import { signedIn } from './session';

// The staging dev server compiles each route on its first visit.
const expect = baseExpect.configure({ timeout: 40_000 });
const BASE = e2eBaseUrl();
const HERE = { latitude: 35.7012, longitude: 51.3915 };
const ADMIN = '09000000001';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const KINDS = ['national_id', 'national_id_back', 'birth_cert', 'selfie', 'liveness'];

test.describe.configure({ mode: 'default', timeout: 240_000 });
test.use({
  baseURL: BASE,
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

const freshPhone = () => `0903${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;

/** A national ID with a correct check digit. */
function nationalId() {
  const head = String(100_000_000 + Math.floor(Math.random() * 899_999_998));
  const sum = [...head].reduce((s, d, i) => s + Number(d) * (10 - i), 0) % 11;
  return head + String(sum < 2 ? sum : 11 - sum);
}

async function ok(api: APIRequestContext, path: string, data?: unknown) {
  const res = await api.post(path, { data, timeout: 90_000 });
  expect(res.ok(), `${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
  return res.json();
}

async function json(api: APIRequestContext, path: string) {
  // The dev server answers with an HTML page while it compiles a route.
  for (let i = 0; ; i += 1) {
    const res = await api.get(path, { timeout: 90_000 });
    if (res.headers()['content-type']?.includes('json') || i >= 5) return res.json();
    await new Promise((r) => setTimeout(r, 3_000));
  }
}

/** A new account that has signed in as a courier and done nothing else. */
async function newAccount(phone = freshPhone()) {
  const api = await apiRequest.newContext({ baseURL: BASE });
  await ok(api, '/api/otp/request', { phone, purpose: 'login', role: 'courier' });
  await ok(api, '/api/otp/verify', { phone, code: '111111', purpose: 'login', role: 'courier' });
  const me = await json(api, '/api/auth/me');
  return { api, phone, id: (me.id ?? me.user?.id) as string };
}
type Courier = Awaited<ReturnType<typeof newAccount>>;

/** Registers through the API, for tests about what happens afterwards. */
async function register(c: Courier, tier = 'on_foot') {
  await ok(c.api, '/api/courier/kyc/identity', { fullName: 'سفیر آزمون ثبت‌نام', tier, nationalIdNumber: nationalId(), birthDate: '1991-03-05' });
  for (const kind of tier === 'on_foot' ? KINDS : [...KINDS, 'vehicle']) {
    const video = kind === 'liveness';
    await ok(c.api, '/api/courier/kyc/upload', { kind, filename: video ? 'a.webm' : 'a.png', contentType: video ? 'video/webm' : 'image/png', dataBase64: PNG });
  }
  const terms = await json(c.api, '/api/terms?role=courier');
  await ok(c.api, '/api/courier/kyc/submit', { termsVersionId: terms.id ?? '' });
}

async function withAdmin<T>(browser: Browser, run: (api: APIRequestContext, ctx: BrowserContext) => Promise<T>) {
  // The staging dev server restarts itself when it runs low on memory: wait out the few seconds.
  let ctx: BrowserContext | undefined;
  for (let i = 0; !ctx; i += 1) {
    ctx = await signedIn(browser, ADMIN, 'customer').catch(async (e: unknown) => {
      if (i >= 4 || !String(e).includes('ECONNREFUSED')) throw e;
      await new Promise((r) => setTimeout(r, 5_000));
      return undefined;
    });
  }
  try {
    return await run(ctx.request, ctx);
  } finally {
    await ctx.close();
  }
}

const decide = (browser: Browser, id: string, decision: string, reason?: string) =>
  withAdmin(browser, (api) => ok(api, `/api/admin/kyc/${id}/decision`, { decision, reason }));

async function remove(browser: Browser, ...couriers: Courier[]) {
  await withAdmin(browser, async (api) => {
    for (const c of couriers) await api.delete(`/api/admin/users/${c.id}`).catch(() => {});
    // Cleaning up must not replace the test's own failure.
  }).catch((e: unknown) => console.log('cleanup failed:', String(e).slice(0, 200)));
  await Promise.all(couriers.map((c) => c.api.dispose()));
}

/** A phone-sized browser carrying this courier's session. */
async function phoneFor(browser: Browser, c: Courier, permissions = ['camera', 'microphone', 'geolocation']) {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    serviceWorkers: 'block',
    geolocation: HERE,
    permissions,
    storageState: await c.api.storageState(),
  });
  await ctx.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
  await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal{display:none}';
      document.head.append(style);
    });
  });
  const page = await ctx.newPage();
  page.setDefaultNavigationTimeout(90_000);
  return { ctx, page };
}

async function addVehicle(page: Page, kind: RegExp, title: string) {
  await page.getByRole('button', { name: /^افزودن/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'وسیلهٔ جدید' });
  await sheet.getByRole('radio', { name: kind }).check({ force: true });
  await sheet.getByLabel('نام وسیله').fill(title);
  await sheet.getByRole('button', { name: 'ثبت وسیله', exact: true }).click();
  await expect(page).toHaveURL(/\/courier\/vehicles\/[0-9a-f-]{36}/, { timeout: 60_000 });
  await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
  return new URL(page.url()).pathname.split('/').pop()!;
}

type ListedVehicle = { id: string; tier: string; isActive: boolean };

test('vehicle: a new type takes no orders before it may, and activating shows at once', async ({ browser }) => {
  const c = await newAccount();
  await register(c);
  await decide(browser, c.id, 'approved');
  const { ctx, page } = await phoneFor(browser, c);
  const vehicles = () => json(c.api, '/api/courier/vehicles') as Promise<ListedVehicle[]>;
  const tier = async () => (await json(c.api, '/api/courier/profile')).tier as string;
  try {
    await page.goto('/courier/vehicles');
    // The vehicle they registered with is already in the garage and in use.
    await expect.poll(async () => (await vehicles()).map((v) => `${v.tier}:${v.isActive}`)).toEqual(['on_foot:true']);

    const bike = await addVehicle(page, /دوچرخه/, 'دوچرخهٔ آزمون');
    expect((await vehicles()).find((v) => v.id === bike)?.isActive).toBe(false);
    expect(await tier()).toBe('on_foot');

    // Registration asks every vehicle for a photo; so does switching to one.
    await page.getByRole('button', { name: 'فعال کردن', exact: true }).click();
    await expect(page.getByText('اول یک عکس از این وسیله اضافه کنید')).toBeVisible();
    expect(await tier()).toBe('on_foot');

    const photo = await c.api.post(`/api/courier/vehicles/${bike}/photos`, {
      multipart: { file: { name: 'v.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') } },
    });
    expect(photo.ok(), await photo.text()).toBeTruthy();
    await page.reload();
    await page.getByRole('button', { name: 'فعال کردن', exact: true }).click();
    await expect(page.getByText('این وسیله فعال است')).toBeVisible();
    await expect(page.getByRole('button', { name: 'فعال کردن', exact: true })).toHaveCount(0);
    expect((await vehicles()).filter((v) => v.isActive).map((v) => v.id)).toEqual([bike]);
    expect(await tier()).toBe('two_wheel');
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

test('unfinished registration: cannot go online and is told what is missing', async ({ browser }) => {
  const c = await newAccount();
  await ok(c.api, '/api/courier/kyc/identity', { fullName: 'سفیر نیمه‌کاره', tier: 'on_foot', nationalIdNumber: nationalId(), birthDate: '1991-03-05' });
  const { ctx, page } = await phoneFor(browser, c);
  try {
    const res = await c.api.put('/api/courier/availability', { data: { online: true } });
    expect(res.status()).toBe(403);
    // Home sends them back into registration, at the step that is missing, with each missing paper listed.
    await page.goto('/courier');
    await page.waitForURL('**/courier/register/documents', { timeout: 90_000 });
    for (const title of DOCS.slice(0, 5)) await expect(page.getByLabel(`${title}، هنوز ارسال نشده`, { exact: true })).toBeVisible();
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

/* ---------- the screens ---------- */

async function identityStep(page: Page, birthTyped: string, name = 'سفیر آزمون ثبت‌نام') {
  await page.goto('/courier/register/kyc');
  await page.getByLabel('نام و نام خانوادگی', { exact: true }).fill(name);
  await page.getByLabel('تاریخ تولد').click();
  const dialog = page.getByRole('dialog', { name: 'تاریخ تولد' });
  await dialog.getByLabel('تایپ تاریخ (سال/ماه/روز)').fill(birthTyped);
  await dialog.getByRole('button', { name: 'تأیید تاریخ' }).click();
  await page.getByRole('textbox', { name: 'کد ملی', exact: true }).fill(nationalId());
  await page.getByRole('radio', { name: /دوچرخه/ }).check({ force: true });
}

const DOCS = ['روی کارت ملی', 'پشت کارت ملی', 'صفحهٔ مشخصات شناسنامه', 'تصویر کاربری', 'ویدئوی احراز هویت', 'عکس وسیله'];
const VIDEO = DOCS[4];
const dialogOf = (page: Page, title: string) => page.getByRole('dialog', { name: title, exact: true });
const heading = (page: Page, title: string) => page.getByRole('heading', { name: title, level: 1 });

async function takePhoto(page: Page, title: string) {
  const dlg = dialogOf(page, title);
  await dlg.getByRole('button', { name: 'باز کردن دوربین' }).click();
  await dlg.getByRole('button', { name: 'گرفتن عکس', exact: true }).click();
  await dlg.getByRole('button', { name: 'استفاده از این', exact: true }).click();
  await expect(dlg).toBeHidden({ timeout: 60_000 });
}

/** Sends the named document from its screen, with the fake camera. */
async function send(page: Page, title: string) {
  await page.getByRole('button', { name: `گرفتن ${title}`, exact: true }).click();
  if (title !== VIDEO) return takePhoto(page, title);
  const dlg = dialogOf(page, title);
  await dlg.getByRole('button', { name: 'باز کردن دوربین' }).click();
  await dlg.getByRole('button', { name: 'شروع ضبط', exact: true }).click();
  const stop = dlg.getByRole('button', { name: 'پایان ضبط', exact: true });
  await expect(stop).toBeEnabled({ timeout: 25_000 });
  await stop.click();
  await dlg.getByRole('button', { name: 'استفاده از این', exact: true }).click();
  await expect(dlg).toBeHidden({ timeout: 60_000 });
}

async function sendAll(page: Page, titles: string[]) {
  for (const title of titles) {
    await expect(heading(page, title)).toBeVisible({ timeout: 60_000 });
    await send(page, title);
  }
}

async function acceptTerms(page: Page) {
  await page.getByRole('button', { name: 'ادامه به قوانین', exact: true }).click({ timeout: 60_000 });
  await page.getByRole('checkbox', { name: /می‌پذیرم/ }).check({ timeout: 60_000 });
  await page.getByRole('button', { name: 'ثبت نهایی درخواست', exact: true }).click();
  await expect(page).toHaveURL(/\/courier\/register\/sent/, { timeout: 60_000 });
}

/** Opens the request in the admin panel and returns once every picture in it has loaded. */
async function adminSees(admin: Page, phone: string, pictures: number) {
  await admin.setViewportSize({ width: 1440, height: 900 });
  // A dev server restart (memory threshold) drops the connection for a few seconds.
  await expect(async () => {
    await admin.goto('/admin/kyc', { timeout: 90_000 });
  }).toPass({ timeout: 120_000, intervals: [5_000] });
  await admin.locator('.kyc-row', { hasText: phone }).click({ timeout: 60_000 });
  const detail = admin.locator('.kyc-detail');
  await expect(detail.locator('img.kyc-doc-media')).toHaveCount(pictures);
  await expect
    .poll(() => detail.locator('img.kyc-doc-media').evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length))
    .toBe(pictures);
  await expect(detail.locator('video')).toHaveCount(1);
  await expect.poll(() => detail.locator('video').evaluate((v) => (v as HTMLVideoElement).readyState)).toBeGreaterThan(0);
  return detail;
}

test('adult: identity, documents, video and terms on the screens', async ({ browser }) => {
  // The longest path; the dev server compiles several routes on the way.
  test.setTimeout(480_000);
  const c = await newAccount();
  const { ctx, page } = await phoneFor(browser, c);
  try {
    await identityStep(page, '1370/05/12');
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    await sendAll(page, DOCS);
    await acceptTerms(page);
    await expect(page.getByRole('heading', { name: 'درخواست شما ثبت شد' })).toBeVisible();

    await withAdmin(browser, async (_api, adminCtx) => {
      const admin = await adminCtx.newPage();
      await adminSees(admin, c.phone, 5);
      await admin.getByRole('button', { name: 'تایید احراز هویت' }).click();
      await expect(admin.locator('.kyc-toast.ok')).toContainText('تایید شد');
    });

    const origin = `تهران، مبدأ ثبت‌نام ${c.phone}`;
    const sender = await signedIn(browser, '09000000012', 'customer');
    await ok(sender.request, '/api/orders', {
      tier: 'two_wheel', originAddress: origin, originLat: 35.7012, originLng: 51.3915,
      destAddress: 'تهران، مقصد آزمایشی، خیابان نمونه', destLat: 35.7068, destLng: 51.3986,
      parcelDescription: 'بستهٔ آزمایشی', declaredWeightKg: 3, recipientName: 'گیرندهٔ آزمایشی', recipientPhone: '09000000099',
    });
    await sender.close();

    await page.goto('/courier');
    await page.getByRole('button', { name: 'آنلاین شوم' }).click({ timeout: 60_000 });
    await expect(page.getByRole('heading', { name: 'آنلاین هستید' })).toBeVisible();
    await page.goto('/courier/radar');
    // Compile the accept route first: on the busy dev server the first hit can take over a minute.
    await c.api.post('/api/orders/00000000-0000-4000-8000-000000000000/accept', { timeout: 120_000 }).catch(() => {});
    await page.getByRole('button').filter({ hasText: c.phone.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) }).first().click({ timeout: 60_000 });
    await page.getByRole('button', { name: 'قبول سفارش' }).click();
    await expect(page).toHaveURL(/\/courier\/orders\/[0-9a-f-]{36}/, { timeout: 120_000 });
    const order = await json(c.api, `/api/orders/${new URL(page.url()).pathname.split('/').pop()}`);
    expect(order.status).toBe('matched');
  } finally {
    await ctx.close();
    await c.api.put('/api/courier/availability', { data: { online: false } }).catch(() => {});
  }
});

test('minor: the guardian step, and its details reach the admin', async ({ browser }) => {
  const c = await newAccount();
  const guardian = freshPhone();
  const { ctx, page } = await phoneFor(browser, c);
  try {
    await identityStep(page, '1388/05/12');
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    await page.getByLabel('نام و نام خانوادگی ولی یا سرپرست').fill('علی سرپرست');
    await page.getByLabel('موبایل ولی یا سرپرست').fill(guardian);
    await page.getByRole('button', { name: 'ارسال کد تأیید به سرپرست' }).click();
    await page.getByLabel('کد تأیید سرپرست').fill('111111');
    await expect(page.getByText('موبایل سرپرست تأیید شد')).toBeVisible();
    await page.getByRole('button', { name: 'گرفتن عکس رضایت‌نامه' }).click();
    await takePhoto(page, 'رضایت‌نامهٔ امضاشده');
    await expect(page.getByText('رضایت‌نامه ثبت شد')).toBeVisible();

    // A new sign-in on the same device: the tab's storage is gone, the guardian step is not.
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/courier/register/guardian');
    await expect(page.getByLabel('نام و نام خانوادگی ولی یا سرپرست')).toHaveValue('علی سرپرست');
    await expect(page.getByText('موبایل سرپرست تأیید شد')).toBeVisible();
    await expect(page.getByText('رضایت‌نامه ثبت شد')).toBeVisible();
    await page.getByRole('button', { name: 'ادامه به مدارک', exact: true }).click();
    await sendAll(page, DOCS);
    await acceptTerms(page);

    await withAdmin(browser, async (_api, adminCtx) => {
      const admin = await adminCtx.newPage();
      const detail = await adminSees(admin, c.phone, 5);
      await expect(detail.getByText('علی سرپرست')).toBeVisible();
      await expect(detail.getByText(guardian.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]))).toBeVisible();
      await expect(detail.getByRole('link', { name: /رضایت‌نامه/ })).toBeVisible();
    });
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

test('rejected: sees the reason, sends a new front photo, and the admin gets it', async ({ browser }) => {
  const c = await newAccount();
  await register(c);
  const before = (await json(c.api, '/api/courier/profile')).nationalIdPhotoUrl as string;
  const reason = 'عکس روی کارت ملی ناخوانا است';
  await decide(browser, c.id, 'rejected', reason);
  const { ctx, page } = await phoneFor(browser, c);
  try {
    await page.goto('/courier');
    await expect(page).toHaveURL(/\/courier\/kyc\/rejected/, { timeout: 60_000 });
    await expect(page.getByText(reason)).toBeVisible();
    await page.getByRole('link', { name: 'فقط مدارک را دوباره بفرستم' }).click();
    await page.getByRole('button', { name: /^روی کارت ملی/ }).click({ timeout: 60_000 });
    await page.getByRole('button', { name: 'گرفتن دوباره', exact: true }).click();
    await takePhoto(page, 'روی کارت ملی');
    await expect.poll(async () => (await json(c.api, '/api/courier/profile')).nationalIdPhotoUrl).not.toBe(before);
    for (let i = 0; i < 5; i += 1) {
      const next = page.getByRole('button', { name: 'مدرک بعدی' });
      if (!(await next.isVisible())) break;
      await next.click();
    }
    await acceptTerms(page);
    await page.goto('/courier/kyc/pending');
    await expect(page.getByRole('heading', { name: 'مدارک را بررسی می‌کنیم' })).toBeVisible();
    const after = (await json(c.api, '/api/courier/profile')).nationalIdPhotoUrl as string;
    await withAdmin(browser, async (_api, adminCtx) => {
      const admin = await adminCtx.newPage();
      await admin.setViewportSize({ width: 1440, height: 900 });
      // A dev server restart (memory threshold) drops the connection for a few seconds.
      await expect(async () => {
        await admin.goto('/admin/kyc', { timeout: 90_000 });
      }).toPass({ timeout: 120_000, intervals: [5_000] });
      await admin.locator('.kyc-row', { hasText: c.phone }).click({ timeout: 60_000 });
      await expect(admin.locator('.kyc-detail img.kyc-doc-media').first()).toHaveAttribute('src', after);
    });
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

test('leaving: reload, back and a new sign-in lose nothing and open the right step', async ({ browser }) => {
  const c = await newAccount();
  const { ctx, page } = await phoneFor(browser, c);
  try {
    // Typed, not yet sent.
    await page.goto('/courier/register/kyc');
    const name = page.getByLabel('نام و نام خانوادگی', { exact: true });
    await name.fill('سفیر نیمه‌راه');
    await page.getByRole('textbox', { name: 'کد ملی', exact: true }).fill('00123');
    await page.reload();
    await expect(name).toHaveValue('سفیر نیمه‌راه');
    await expect(page.getByRole('textbox', { name: 'کد ملی', exact: true })).toHaveValue('۰۰۱۲۳');

    await identityStep(page, '1370/05/12', 'سفیر نیمه‌راه');
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    await sendAll(page, DOCS.slice(0, 2));
    await page.goBack();
    await expect(name).toHaveValue('سفیر نیمه‌راه');
    await page.goForward();
    await expect(heading(page, DOCS[2])).toBeVisible();
    await page.reload();
    await expect(heading(page, DOCS[2])).toBeVisible();

    // A new sign-in: no storage of this browser survives, only the account.
    const api = (await newAccount(c.phone)).api;
    const later = await phoneFor(browser, { ...c, api });
    await later.page.goto('/courier');
    await expect(later.page).toHaveURL(/\/courier\/register\/documents/, { timeout: 90_000 });
    await expect(heading(later.page, DOCS[2])).toBeVisible();

    // All documents there, terms not accepted: it opens at the terms, not at "under review".
    for (const kind of ['birth_cert', 'selfie', 'liveness', 'vehicle']) {
      await ok(api, '/api/courier/kyc/upload', { kind, filename: 'a.png', contentType: 'image/png', dataBase64: PNG });
    }
    const last = await phoneFor(browser, { ...c, api });
    await last.page.goto('/courier');
    await expect(last.page).toHaveURL(/\/courier\/register\/terms/, { timeout: 90_000 });
    await last.page.getByRole('checkbox', { name: /می‌پذیرم/ }).check();
    await last.page.getByRole('button', { name: 'ثبت نهایی درخواست', exact: true }).click();
    await expect(last.page).toHaveURL(/\/courier\/register\/sent/, { timeout: 60_000 });
    await later.ctx.close();
    await last.ctx.close();
    await api.dispose();
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

test('slow profile answer: what is typed meanwhile stays', async ({ browser }) => {
  const c = await newAccount();
  await ok(c.api, '/api/courier/kyc/identity', { fullName: 'نام ذخیره‌شده', tier: 'on_foot', nationalIdNumber: nationalId() });
  const { ctx, page } = await phoneFor(browser, c);
  try {
    let answered = false;
    await page.route('**/api/courier/profile', async (route) => {
      await new Promise((r) => setTimeout(r, 6_000));
      await route.continue();
      answered = true;
    });
    await page.goto('/courier/register/kyc');
    const name = page.getByLabel('نام و نام خانوادگی', { exact: true });
    // While the answer is on its way there may be only the skeleton; type as soon as there is a field.
    await name.fill('نام تازه');
    const typedEarly = !answered;
    console.log(typedEarly ? 'SLOW typed before the profile answered' : 'SLOW the form waited for the profile');
    await expect.poll(() => answered).toBe(true);
    await page.waitForTimeout(1_000);
    await expect(name).toHaveValue('نام تازه');
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

/* ---------- camera and upload ---------- */

/** A courier standing on the documents step. */
async function onDocuments(browser: Browser, permissions?: string[]) {
  const c = await newAccount();
  await ok(c.api, '/api/courier/kyc/identity', { fullName: 'سفیر دوربین', tier: 'two_wheel', nationalIdNumber: nationalId(), birthDate: '1991-03-05' });
  const phone = await phoneFor(browser, c, permissions);
  await phone.page.goto('/courier/register/documents');
  await expect(heading(phone.page, DOCS[0])).toBeVisible({ timeout: 60_000 });
  return { c, ...phone };
}

const picker = (page: Page, title: string) => page.locator(`input[type=file][aria-label="انتخاب فایل برای ${title}"]`);

for (const [label, failure] of [['permission refused', 'NotAllowedError'], ['no camera', 'NotFoundError']] as const) {
  test(`camera: ${label}`, async ({ browser }) => {
    const { c, ctx, page } = await onDocuments(browser);
    try {
      await page.evaluate((name) => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('test', name));
      }, failure);
      await page.getByRole('button', { name: `گرفتن ${DOCS[0]}`, exact: true }).click();
      const dlg = dialogOf(page, DOCS[0]);
      await dlg.getByRole('button', { name: 'باز کردن دوربین' }).click();
      await expect(dlg.getByRole('heading', { name: label === 'no camera' ? 'دوربین در دسترس نیست' : 'دسترسی به دوربین داده نشد' })).toBeVisible();
      // A card may come from the gallery.
      await expect(dlg.getByRole('button', { name: 'انتخاب فایل از گالری' })).toBeVisible();
      await picker(page, DOCS[0]).setInputFiles({ name: 'card.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
      await dlg.getByRole('button', { name: 'استفاده از این' }).click();
      await expect(heading(page, DOCS[1])).toBeVisible({ timeout: 60_000 });
      // The face may not: only the phone's own camera.
      await page.getByRole('button', { name: /^تصویر کاربری/ }).click();
      await page.getByRole('button', { name: 'گرفتن تصویر کاربری', exact: true }).click();
      await expect(dialogOf(page, 'تصویر کاربری').getByRole('button', { name: 'انتخاب فایل از گالری' })).toHaveCount(0);
    } finally {
      await ctx.close();
      await remove(browser, c);
    }
  });
}

test('upload: wrong type, broken picture, too large', async ({ browser }) => {
  const { c, ctx, page } = await onDocuments(browser);
  try {
    await page.getByRole('button', { name: `گرفتن ${DOCS[0]}`, exact: true }).click();
    const dlg = dialogOf(page, DOCS[0]);
    for (const [file, message] of [
      [{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }, 'فقط فایل تصویر قابل قبول است.'],
      [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') }, 'این عکس باز نمی‌شود'],
      [{ name: 'a.png', mimeType: 'image/png', buffer: Buffer.alloc(25 * 1024 * 1024) }, 'فایل بیش از ۲۴ مگابایت است'],
    ] as const) {
      await picker(page, DOCS[0]).setInputFiles(file);
      await expect(dlg.getByRole('alert')).toContainText(message);
    }
    expect((await json(c.api, '/api/courier/profile')).nationalIdPhotoUrl).not.toContain('national_id_');
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

test('upload: connection lost, then retry', async ({ browser }) => {
  const { c, ctx, page } = await onDocuments(browser);
  try {
    // The first send dies on the way, the way it does when the signal drops; the next one gets through.
    let sends = 0;
    await page.route('**/api/courier/kyc/upload', async (route) => {
      sends += 1;
      if (sends > 1) return route.continue();
      await new Promise((r) => setTimeout(r, 3_000));
      return route.abort('internetdisconnected');
    });
    await page.getByRole('button', { name: `گرفتن ${DOCS[0]}`, exact: true }).click();
    const dlg = dialogOf(page, DOCS[0]);
    await dlg.getByRole('button', { name: 'باز کردن دوربین' }).click();
    await dlg.getByRole('button', { name: 'گرفتن عکس', exact: true }).click();
    await dlg.getByRole('button', { name: 'استفاده از این', exact: true }).click();
    await expect(page.getByRole('progressbar', { name: /در حال ارسال/ })).toBeVisible();
    await expect(page.getByText('ارتباط با سرور برقرار نشد').first()).toBeVisible();
    expect((await json(c.api, '/api/courier/profile')).nationalIdPhotoUrl).not.toContain('national_id_');
    await page.getByRole('button', { name: 'تلاش دوباره', exact: true }).click();
    await expect(heading(page, DOCS[1])).toBeVisible({ timeout: 60_000 });
    expect((await json(c.api, '/api/courier/profile')).nationalIdPhotoUrl).toContain('national_id_');
    expect(sends).toBe(2);
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});

test('identity: under 15 is refused, and the Jalali picker keeps month lengths', async ({ browser }) => {
  const c = await newAccount();
  const { ctx, page } = await phoneFor(browser, c);
  try {
    await page.goto('/courier/register/kyc');
    await page.getByLabel('تاریخ تولد').click();
    const dlg = page.getByRole('dialog', { name: 'تاریخ تولد' });
    const typed = dlg.getByLabel('تایپ تاریخ (سال/ماه/روز)');
    const confirm = dlg.getByRole('button', { name: 'تأیید تاریخ' });
    await typed.fill('1370/07/31');
    await expect(confirm).toBeDisabled();
    await typed.fill('1370/07/30');
    await expect(dlg.getByText('۳۰ مهر ۱۳۷۰')).toBeVisible();
    await typed.fill('1394/01/01');
    await confirm.click();
    await expect(page.getByText('ثبت‌نام برای افراد زیر ۱۵ سال امکان‌پذیر نیست.')).toBeVisible();
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    await expect(page).toHaveURL(/\/courier\/register\/kyc/);
  } finally {
    await ctx.close();
    await remove(browser, c);
  }
});
