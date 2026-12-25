/**
 * PAGES.md group E items 1, 2, 7 and 8, STAGING only (scripts/staging, port 13000).
 * Seeded couriers: 026 rejected, 027 needs in-person review, 029 minor pending,
 * 021 approved, 030 approved with no orders. A fresh number runs the registration step.
 *
 *   E2E_BASE_URL=http://localhost:13000 pnpm exec playwright test -c ../playwright.config.ts e2e/pages/courier-account-pages.spec.ts
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? '';
const PASSWORD = 'Staging123';
const OTP = '111111';

test.skip(!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE), 'staging only');
test.describe.configure({ mode: 'serial', timeout: 900_000 });
test.use({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function loginAs(browser: Browser, phone: string): Promise<BrowserContext> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
  const res = await ctx.request.post('/api/auth/password-login', { data: { phone, password: PASSWORD, role: 'courier' } });
  expect(res.ok(), `login ${phone} ${res.status()}`).toBeTruthy();
  return ctx;
}

async function settled(page: Page) {
  await page.waitForFunction(() => !document.querySelector('.ui-skeleton'), undefined, { timeout: 60_000 }).catch(() => undefined);
}

async function open(page: Page, path: string) {
  await page.goto(path, { timeout: 120_000, waitUntil: 'domcontentloaded' });
  await settled(page);
}

// Item 1: every review result shares the layout of mockup 23; rejected is on night.
test('item 1: review results share one layout; rejected is night with reasons and one fix button', async ({ browser }) => {
  test.setTimeout(600_000);
  const rejected = await loginAs(browser, '09000000026');
  const page = await rejected.newPage();
  await open(page, '/courier/kyc/rejected');
  const field = page.locator('.ui-field-top');
  await expect(field).toHaveClass(/is-night/);
  await expect(field.getByRole('heading', { name: 'درخواست شما تأیید نشد' })).toBeVisible();
  await expect(field.locator('.ui-scene')).toBeVisible();
  await expect(page.getByRole('button', { name: 'اصلاح اطلاعات و ثبت دوباره' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'دلیل بررسی‌کننده' })).toBeVisible();
  await page.screenshot({ path: '/var/tmp/barrow-shots/v2/courier-account/item1-rejected-390.png' });
  await rejected.close();

  const visit = await loginAs(browser, '09000000027');
  const p2 = await visit.newPage();
  await open(p2, '/courier/kyc/pending');
  const f2 = p2.locator('.ui-field-top');
  await expect(f2).not.toHaveClass(/is-night/);
  await expect(f2.getByRole('heading', { name: 'برای تأیید نیاز به مراجعه حضوری است' })).toBeVisible();
  await expect(f2.locator('.ui-scene')).toBeVisible();
  await visit.close();
});

// Item 2: the registration bar names only the current step; the road is there at 390 and 360.
test('item 2: registration steps name only the current step and fit at 360', async ({ browser }) => {
  test.setTimeout(600_000);
  const phone = `0903${String(Date.now()).slice(-7)}`;
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 360, height: 800 }, isMobile: true, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
  await ctx.request.post('/api/otp/request', { data: { phone, purpose: 'login', role: 'courier' } });
  await ctx.request.post('/api/otp/verify', { data: { phone, code: OTP, purpose: 'login', role: 'courier' } });
  const page = await ctx.newPage();
  await open(page, '/courier/register/kyc');
  const bar = page.locator('.ui-field-bar .ui-bar-sub');
  await expect(bar).toContainText('اطلاعات هویتی');
  await expect(bar).toContainText('قدم ۱ از ۳');
  await expect(page.getByText('مانده:')).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: 'پیشرفت مسیر' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: '/var/tmp/barrow-shots/v2/courier-account/item2-identity-360.png', fullPage: true });
  await ctx.close();
});

// Item 7: one spelling, "تأیید", and Persian digits on these pages.
test('item 7: spelling تأیید and Persian digits on the account pages', async ({ browser }) => {
  test.setTimeout(600_000);
  const ctx = await loginAs(browser, '09000000021');
  const page = await ctx.newPage();
  const bad: string[] = [];
  for (const path of ['/courier/profile', '/courier/settings', '/courier/support', '/courier/notifications', '/courier/terms', '/courier/about']) {
    await open(page, path);
    const text = await page.locator('main').innerText();
    if (text.includes('تایید')) bad.push(`${path}: تایید without hamza`);
    const latin = text.match(/[0-9]+/g);
    if (latin) bad.push(`${path}: Latin digits ${latin.join(' ')}`);
  }
  await ctx.close();
  expect(bad, bad.join(' | ')).toEqual([]);
});

// Item 8: bank, phone, password, support and notifications, as in group C.
test('item 8: support form validates, notifications load, bank page loads', async ({ browser }) => {
  test.setTimeout(600_000);
  const ctx = await loginAs(browser, '09000000030');
  const page = await ctx.newPage();
  await open(page, '/courier/support/new');
  await page.waitForLoadState('load', { timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'ارسال تیکت' }).click();
  await expect(page.getByText('موضوع را حداقل در سه حرف بنویسید')).toBeVisible();
  await expect(page.getByText('متن پیام را بنویسید')).toBeVisible();

  await open(page, '/courier/notifications');
  await expect(page.getByRole('heading', { name: 'اعلان‌ها' })).toBeVisible();
  await expect(page.getByText('خطا').first()).toHaveCount(0);

  await open(page, '/courier/settings/bank');
  await expect(page.locator('main')).toBeVisible();
  await expect(page.getByText('بارگذاری نشد')).toHaveCount(0);
  await ctx.close();
});
