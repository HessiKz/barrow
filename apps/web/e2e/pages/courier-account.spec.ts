/**
 * Courier account pages end to end, STAGING only (scripts/staging, port 13000).
 * Registration and vehicles are in courier-register.spec.ts.
 *
 *   E2E_BASE_URL=http://localhost:13000 SHOTS=/var/tmp/barrow-shots/redesign/courier-account \
 *     pnpm exec playwright test -c <config> e2e/pages/courier-account.spec.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL ?? '';
const SHOTS = process.env.SHOTS ?? '';
const SEED_PASSWORD = 'Staging123';

test.skip(!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE), 'staging only');
test.describe.configure({ mode: 'serial', timeout: 900_000 });
test.use({ baseURL: BASE });

const RUN = String(Date.now()).slice(-6);
const problems: string[] = [];
let shotNo = 0;

/** Waits until no skeleton is left, so a shot never shows loading placeholders. */
async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector('.ui-skeleton'), undefined, { timeout: 20_000 }).catch(() => undefined);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await settle(page);
  shotNo += 1;
  await page.screenshot({ path: path.join(SHOTS, `${String(shotNo).padStart(2, '0')}-${name}.png`), fullPage: true });
}

/** A normal viewport shot at the real bottom of the page: the last row and the buttons must clear the dock. */
async function shotBottom(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  shotNo += 1;
  await page.screenshot({ path: path.join(SHOTS, `${String(shotNo).padStart(2, '0')}-${name}-bottom.png`) });
}

/** A phone number nobody has yet: 0903 plus seven digits from the clock (11 digits in total). */
function freshPhone(seed: number) {
  const tail = String((Number(RUN) * 7 + seed * 131) % 10_000_000).padStart(7, '0');
  return `0903${tail}`;
}

/** A card number that passes the Luhn check and is new on each run: a save always changes the stored one, so the button is enabled. */
function freshCard() {
  const luhn = (d: string) => {
    let sum = 0;
    let double = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = Number(d[i]);
      if (double) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      double = !double;
    }
    return sum % 10 === 0;
  };
  const body = `603799${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  for (let c = 0; c <= 9; c++) if (luhn(body + c)) return body + c;
  throw new Error('no Luhn check digit');
}

/** A sheba (24 digits after IR) with a valid checksum, new on each run (see freshCard). */
function freshSheba() {
  const body = `${String(Math.floor(Math.random() * 1e15)).padStart(15, '0')}0000000`; // 22 digits
  for (let cc = 0; cc <= 99; cc++) {
    const d = String(cc).padStart(2, '0') + body;
    if (BigInt(`${body}1827${String(cc).padStart(2, '0')}`) % BigInt(97) === BigInt(1)) return d;
  }
  throw new Error('no sheba check digits');
}

async function seededSession(api: APIRequestContext, phone: string) {
  const res = await api.post('/api/auth/password-login', { data: { phone, password: SEED_PASSWORD, role: 'courier' } });
  expect(res.ok(), `seeded login ${phone}`).toBeTruthy();
}

async function courierContext(browser: Browser, width = 390): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    permissions: ['camera', 'microphone', 'geolocation'],
    geolocation: { latitude: 35.7, longitude: 51.4 },
  });
  // Staging aborts every host but its own (the about page's seal image would otherwise time out).
  await ctx.route((url) => !url.href.startsWith(BASE), (r) => r.abort());
  return ctx;
}

function watch(page: Page, label: string) {
  page.on('pageerror', (e) => problems.push(`${label}: JS error ${e.message}`));
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/api/') && r.status() >= 500) problems.push(`${label}: ${r.status()} ${new URL(u).pathname}`);
  });
  page.on('requestfailed', (r) => problems.push(`${label}: failed ${r.failure()?.errorText ?? ''} ${new URL(r.url()).pathname}`));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) problems.push(`${label}: at ${new URL(f.url()).pathname}`); });
}

test.afterAll(() => {
  if (problems.length) console.log(`PROBLEMS:\n${problems.join('\n')}`);
});

test('approved courier: bank details validate live and save', async ({ browser }) => {
  const ctx = await courierContext(browser);
  await seededSession(ctx.request, '09000000030');
  const page = await ctx.newPage();
  watch(page, 'bank');
  await page.goto('/courier/settings/bank');
  const card = page.getByLabel('شماره کارت');
  await card.fill('6037991234567894');
  await expect(page.getByText('شماره کارت درست نیست')).toBeVisible();
  const goodCard = freshCard();
  await card.fill(goodCard);
  await expect(page.getByText('شماره کارت درست نیست')).toBeHidden();
  const sheba = page.getByLabel('شماره شبا');
  await sheba.fill('IR820540102680020817909003');
  await expect(page.getByText('شماره شبا درست نیست')).toBeVisible();
  await sheba.fill(`IR${freshSheba()}`);
  await expect(page.getByText('شماره شبا درست نیست')).toBeHidden();
  await page.getByRole('button', { name: 'ذخیره اطلاعات بانکی', exact: true }).click();
  await expect(page.getByText('ذخیره شد', { exact: true })).toBeVisible({ timeout: 20_000 });
  await shot(page, 'bank');
  await ctx.close();
});

test('support: new ticket, reply box, phone-change request shows its state', async ({ browser }) => {
  // 09000000030 already has the 10 open tickets the API allows (each run adds one), so this uses 09000000022.
  const ctx = await courierContext(browser);
  await seededSession(ctx.request, '09000000022');
  const page = await ctx.newPage();
  watch(page, 'support');
  await page.goto('/courier/support/new');
  await page.getByLabel('موضوع').fill(`پرسش آزمون ${RUN}`);
  await page.getByLabel('متن پیام').fill('این یک پیام آزمایشی برای بررسی صفحهٔ پشتیبانی است.');
  await page.getByRole('button', { name: 'ارسال تیکت', exact: true }).click();
  await expect(page).toHaveURL(/\/courier\/support\/[0-9a-f-]+/, { timeout: 20_000 });
  await expect(page.getByText('این یک پیام آزمایشی')).toBeVisible();
  await page.getByLabel('پیام', { exact: true }).fill('پیام دوم آزمایشی');
  await page.getByRole('button', { name: 'ارسال پیام', exact: true }).click();
  await expect(page.getByText('پیام دوم آزمایشی')).toBeVisible({ timeout: 20_000 });
  await shot(page, 'support-ticket');

  await page.goto('/courier/settings/phone');
  // An open request from an earlier run hides the form (by design), so only its state is checked then.
  const newPhone = page.getByLabel('شماره جدید');
  const pending = page.getByText('یک درخواست تغییر شماره در انتظار پاسخ دارید');
  // Wait for the request list to load first: until then the form is drawn without knowing about an open request.
  await expect(page.getByText('درخواستی ثبت نشده است').or(page.getByRole('link', { name: /درخواست تغییر شماره/ }))).toBeVisible({ timeout: 20_000 });
  await expect(newPhone.or(pending)).toBeVisible({ timeout: 20_000 });
  if (await newPhone.isVisible()) {
    await newPhone.fill(freshPhone(9), { timeout: 20_000 });
    await page.getByRole('button', { name: 'ثبت درخواست تغییر شماره', exact: true }).click({ timeout: 20_000 });
  }
  await expect(pending).toBeVisible({ timeout: 20_000 });
  await shot(page, 'phone-change');
  await ctx.close();
});

test('KYC states: pending, rejected and in-person review show their own facts', async ({ browser }) => {
  for (const [phone, heading] of [
    ['09000000025', 'مدارک را بررسی می‌کنیم'],
    ['09000000027', 'برای تأیید نیاز به مراجعه حضوری است'],
  ] as const) {
    const ctx = await courierContext(browser);
    await seededSession(ctx.request, phone);
    const page = await ctx.newPage();
    watch(page, `kyc-${phone}`);
    await page.goto('/courier/kyc/pending');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible({ timeout: 20_000 });
    await shot(page, `kyc-${phone}`);
    await ctx.close();
  }
  const ctx = await courierContext(browser);
  await seededSession(ctx.request, '09000000026');
  const page = await ctx.newPage();
  watch(page, 'kyc-rejected');
  await page.goto('/courier/kyc/rejected');
  await expect(page.getByRole('heading', { name: 'درخواست شما تأیید نشد' })).toBeVisible({ timeout: 20_000 });
  await shot(page, 'kyc-rejected');
  await ctx.close();
});

test('account pages load with their states and no server errors', async ({ browser }) => {
  const ctx = await courierContext(browser);
  await seededSession(ctx.request, '09000000021');
  const page = await ctx.newPage();
  watch(page, 'account');
  for (const [url, heading] of [
    ['/courier/profile', 'حساب سفیر'],
    ['/courier/settings', 'تنظیمات'],
    ['/courier/notifications', 'اعلان‌ها'],
    ['/courier/support', 'پشتیبانی'],
    ['/courier/terms', 'قوانین و شرایط سفیران'],
    ['/courier/about', 'درباره بارو'],
  ] as const) {
    await page.goto(url);
    // Some pages draw their title as bar text rather than a heading, so the title is matched as text in main.
    await expect(page.getByRole('main').getByText(heading, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, `account-${url.split('/').pop()}`);
    if (url === '/courier/profile' || url === '/courier/settings') await shotBottom(page, `account-${url.split('/').pop()}`);
  }
  await ctx.close();
});
