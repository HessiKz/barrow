import { test, expect, request as apiRequest, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { e2eBaseUrl } from '../base-url';
import { signedIn } from './session';

/**
 * The admin panel on staging: every page opens, and the main actions work. Accounts it
 * creates are deleted again; settings are put back. See docs/redesign/STAGING.md.
 */
const ADMIN = '09000000001';
const uid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const oid = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tid = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const freshPhone = () => `0903${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;

const PAGES: [string, string][] = [
  ['/admin', 'داشبورد'],
  ['/admin/orders', 'سفارش‌ها'],
  [`/admin/orders/${oid(8)}`, 'جزئیات سفارش'],
  ['/admin/map', 'نقشه زنده'],
  [`/admin/map/${uid(21)}`, 'موقعیت سفیر'],
  ['/admin/disputes', 'اختلاف وزن'],
  ['/admin/couriers', 'سفیران'],
  [`/admin/couriers/${uid(21)}`, 'جزئیات پیک'],
  ['/admin/kyc', 'درخواست‌های احراز هویت'],
  ['/admin/customers', 'فرستندگان'],
  ['/admin/pricing', 'قیمت‌گذاری'],
  ['/admin/commissions', 'پورسانت'],
  ['/admin/payments', 'پرداخت‌ها'],
  ['/admin/wallets', 'کیف پول‌ها'],
  ['/admin/chats', 'چت سفارش‌ها'],
  ['/admin/support', 'تیکت‌ها'],
  [`/admin/support/${tid(3)}`, 'مکالمه تیکت'],
  ['/admin/notifications', 'اعلان‌ها'],
  ['/admin/terms', 'قوانین'],
  ['/admin/users', 'کاربران سیستم'],
  ['/admin/settings', 'تنظیمات سیستم'],
  ['/admin/profile', 'پروفایل و خروج'],
];

let admin: BrowserContext;
let page: Page;
let errors: string[];

test.beforeAll(async ({ browser }) => {
  admin = await signedIn(browser, ADMIN, 'customer');
});
test.afterAll(async () => {
  await admin.close();
});
test.beforeEach(async () => {
  test.setTimeout(170_000);
  page = await admin.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(async () => {
  await page.close();
  expect(errors).toEqual([]);
});

/** The dev server compiles a route on first visit, so the waits are long. */
async function open(path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }).catch(async () => {
    await page.waitForTimeout(5_000);
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  });
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
  await expect(page.getByText('در حال بارگذاری…')).toHaveCount(0, { timeout: 45_000 });
}

for (const [part, pages] of [PAGES.slice(0, 6), PAGES.slice(6, 11), PAGES.slice(11, 17), PAGES.slice(17)].entries()) {
  test(`every page opens, part ${part + 1}`, async () => {
    for (const [path, title] of pages) {
      await open(path);
      await expect(page.locator('main').getByText(title, { exact: true }).first(), path).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('main .admin-empty.is-error'), path).toHaveCount(0);
    }
  });
}

test('order: from the list to its detail', async () => {
  await open('/admin/orders');
  await page.getByPlaceholder('جستجوی شماره، نام یا موبایل...').fill('90000008');
  await page.getByRole('link', { name: fa('90000008') }).click();
  await expect(page).toHaveURL(new RegExp(oid(8)), { timeout: 60_000 });
  await expect(page.getByText('اطلاعات سفارش')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole('cell', { name: fa('90000008') })).toBeVisible();
});

/** A new courier account that has sent (or, unfinished, only started) its registration. */
async function newCourier(finished: boolean): Promise<{ api: APIRequestContext; id: string; phone: string }> {
  const api = await apiRequest.newContext({ baseURL: e2eBaseUrl() });
  const phone = freshPhone();
  const ok = async (path: string, data: unknown) => {
    const res = await api.post(path, { data, timeout: 90_000 });
    expect(res.ok(), `${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
    return res.json();
  };
  await ok('/api/otp/request', { phone, purpose: 'login', role: 'courier' });
  await ok('/api/otp/verify', { phone, code: '111111', purpose: 'login', role: 'courier' });
  await ok('/api/courier/kyc/identity', { fullName: 'آزمون پنل مدیریت', tier: 'on_foot', nationalIdNumber: '0012345679', birthDate: '1990-01-01' });
  if (finished) {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    for (const kind of ['national_id', 'national_id_back', 'birth_cert', 'selfie', 'liveness']) {
      const video = kind === 'liveness';
      await ok('/api/courier/kyc/upload', { kind, filename: video ? 'a.webm' : 'a.png', contentType: video ? 'video/webm' : 'image/png', dataBase64: png });
    }
    await ok('/api/courier/kyc/submit', {});
  }
  const me = await (await api.get('/api/auth/me')).json();
  return { api, id: me.id ?? me.user?.id, phone };
}

async function kycStatus(api: APIRequestContext) {
  const profile = await (await api.get('/api/courier/profile')).json();
  return profile.kycStatus ?? profile.courier?.kycStatus;
}

async function openRequest(phone: string) {
  await page.locator('.kyc-row', { hasText: phone }).click({ timeout: 45_000 });
  await expect(page.locator('.kyc-detail')).toBeVisible();
}

test('kyc: approve, reject with a reason, and refuse an unfinished registration', async () => {
  test.setTimeout(360_000); // three registrations through the API before the first page
  const made = [await newCourier(true), await newCourier(true), await newCourier(false)];
  const [approve, reject, unfinished] = made;
  try {
    await open('/admin/kyc');
    await openRequest(unfinished.phone);
    // The toast lasts under three seconds and the route compiles on first use: wait for the answer first.
    let response = saved('/decision');
    await page.getByRole('button', { name: 'تایید احراز هویت' }).click();
    expect((await response).ok()).toBeFalsy();
    await expect(page.locator('.kyc-toast.bad')).toContainText('ثبت‌نام خود را تکمیل نکرده');
    await page.getByRole('button', { name: 'بستن' }).click();

    await openRequest(approve.phone);
    response = saved('/decision');
    await page.getByRole('button', { name: 'تایید احراز هویت' }).click();
    expect((await response).status()).toBe(200);
    await expect(page.locator('.kyc-toast.ok')).toContainText('تایید شد');
    expect(await kycStatus(approve.api)).toBe('approved');

    await openRequest(reject.phone);
    await page.getByRole('button', { name: 'رد درخواست' }).click();
    const submit = page.getByRole('button', { name: 'ثبت رد شدن' });
    await expect(submit).toBeDisabled();
    await page.locator('.kyc-dialog textarea').fill('عکس کارت ملی ناخوانا است');
    response = saved('/decision');
    await submit.click();
    expect((await response).status()).toBe(200);
    await expect(page.locator('.kyc-toast.ok')).toContainText('رد شد');
    expect(await kycStatus(reject.api)).toBe('rejected');
  } finally {
    for (const courier of made) {
      // Soft, so a failed clean-up never hides the failure that came before it.
      const gone = await admin.request.delete(`/api/admin/users/${courier.id}`).then((r) => r.ok(), () => false);
      expect.soft(gone, `delete ${courier.phone}`).toBeTruthy();
      await courier.api.dispose();
    }
  }
});

test('ticket: reply and close', async ({ browser }) => {
  const customer = await signedIn(browser, '09000000012', 'customer');
  const subject = `آزمون پاسخ ${Date.now()}`;
  const made = await customer.request.post('/api/tickets', { data: { subject, message: 'متن آزمایشی', kind: 'support' }, timeout: 90_000 });
  expect(made.ok(), await made.text()).toBeTruthy();
  await customer.close();

  await open('/admin/support');
  await page.getByRole('link', { name: subject }).click();
  const box = page.getByPlaceholder('پاسخ خود را بنویسید...');
  await box.fill('پاسخ پشتیبانی آزمایشی');
  await page.getByRole('button', { name: 'ارسال پاسخ' }).click();
  await expect(page.locator('.chat-bubble.admin', { hasText: 'پاسخ پشتیبانی آزمایشی' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'بستن تیکت' }).click();
  await expect(page.getByRole('button', { name: 'بستن تیکت' })).toHaveCount(0, { timeout: 45_000 });
});

const saved = (path: string) =>
  page.waitForResponse((r) => r.url().includes(path) && r.request().method() !== 'GET', { timeout: 60_000 });

test('commission, tariff and settings save', async () => {
  await open('/admin/commissions');
  const rules = (await (await admin.request.get('/api/admin/commissions')).json()).items;
  const current = rules.find((r: { tier: string; isActive: boolean }) => r.tier === 'on_foot' && r.isActive);
  const form = page.locator('.filter-bar');
  await form.locator('select').nth(0).selectOption('on_foot');
  await form.locator('select').nth(1).selectOption(current.commissionType);
  await form.locator('input').fill(String(current.commissionValue));
  let response = saved('/api/admin/commissions');
  await form.getByRole('button', { name: 'ذخیره' }).click();
  expect((await response).status()).toBeLessThan(300);

  await open('/admin/pricing');
  response = saved('/api/admin/pricing');
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).first().click();
  expect((await response).status()).toBeLessThan(300);
  await expect(page.getByText('ذخیره شد.')).toBeVisible();

  await open('/admin/settings');
  const row = page.getByText('حداکثر تلاش مجدد احراز هویت', { exact: true }).locator('..');
  const before = (await (await admin.request.get('/api/admin/settings')).json()).max_kyc_retries as string;
  const next = String(Number(before) + 1);
  for (const value of [next, before]) {
    await row.getByRole('button', { name: 'ویرایش' }).click();
    await row.locator('input').fill(value);
    response = saved('/api/admin/settings');
    await row.getByRole('button', { name: 'ذخیره' }).click();
    expect((await response).status()).toBe(200);
    await expect(row.getByText(value, { exact: true })).toBeVisible();
  }
});

test('users: filter by role, block, unblock, delete', async () => {
  const api = await apiRequest.newContext({ baseURL: e2eBaseUrl() });
  const phone = freshPhone();
  await api.post('/api/otp/request', { data: { phone, purpose: 'login', role: 'customer' }, timeout: 90_000 });
  const res = await api.post('/api/otp/verify', { data: { phone, code: '111111', purpose: 'login', role: 'customer' }, timeout: 90_000 });
  expect(res.ok()).toBeTruthy();
  await api.dispose();

  await open('/admin/users');
  await page.getByRole('button', { name: 'فرستنده', exact: true }).click();
  const row = page.locator('tr', { hasText: fa(phone) });
  await row.getByRole('button', { name: 'غیرفعال‌سازی' }).click({ timeout: 45_000 });
  await expect(row.getByText('غیرفعال', { exact: true })).toBeVisible({ timeout: 45_000 });
  await row.getByRole('button', { name: 'فعال‌سازی', exact: true }).click();
  await expect(row.getByText('فعال', { exact: true })).toBeVisible({ timeout: 45_000 });
  page.once('dialog', (d) => d.accept());
  await row.getByRole('button', { name: 'حذف' }).click();
  await expect(row).toHaveCount(0, { timeout: 45_000 });
});
