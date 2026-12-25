import { expect, test, type Browser, type Page } from '@playwright/test';

// Staging only (docs/redesign/STAGING.md). Login codes are 111111 on staging, password Staging123.
// Logins are rate limited per phone (3 code requests an hour): run the SMS cases sparingly.
const BASE = process.env.SCAN_BASE_URL || 'http://localhost:13000';
const SHOTS = process.env.ACCOUNT_SHOTS || '/var/tmp/barrow-shots/redesign/account';

const RAW_TIMESTAMP = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const LATIN_JALALI = /\b1[34]\d{2}\/\d{2}\/\d{2}\b/;

async function signedIn(browser: Browser, phone: string, role: 'customer' | 'courier' = 'customer') {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fa-IR' });
  const res = await ctx.request.post('/api/auth/password-login', {
    data: { phone, password: 'Staging123', role },
  });
  if (!res.ok()) throw new Error(`login ${phone}: ${res.status()}`);
  const page = await ctx.newPage();
  return { ctx, page };
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('sign-in', () => {
  test('guest sees one calm form with the phone field first and both methods', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 360, height: 780 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'به بارو خوش آمدید' })).toBeVisible();
    await expect(page.getByLabel('شمارهٔ موبایل')).toBeFocused();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/login-360.png`, fullPage: true });

    // Referral is optional and collapsed until asked for.
    await expect(page.getByRole('button', { name: /کد معرف دارید/ })).toBeVisible();
    await expect(page.getByText('این شماره هنوز معرف ندارد')).toHaveCount(0);

    // Wrong password gives one generic message and no crash.
    await page.getByRole('button', { name: 'ورود با رمز', exact: true }).click();
    await page.getByLabel('شمارهٔ موبایل').fill('09000000011');
    await page.locator('input[type=password]').fill('wrong-password');
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await ctx.close();
  });

  test('courier login is the same form with courier words', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/courier-login');
    await expect(page.getByRole('heading', { name: 'ورود سفیر' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'ورود فرستنده' })).toBeVisible();
    await ctx.close();
  });

  test('a signed-in customer never sees the login sheet', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await ctx.close();
  });

  test('login has one title and a footer below the main button', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 360, height: 780 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'به بارو خوش آمدید' })).toBeVisible();
    // The brand name is no longer printed as a second title.
    await expect(page.locator('h1, h2')).toHaveCount(1);
    const main = await page.getByRole('button', { name: 'دریافت کد', exact: true }).boundingBox();
    const switchBox = await page.getByRole('link', { name: 'ورود سفیر' }).boundingBox();
    expect(main && switchBox && switchBox.y - (main.y + main.height)).toBeGreaterThanOrEqual(24);
    await noHorizontalOverflow(page);
    await ctx.close();
  });

  test('sms_busy leaves one primary action: sign in with password', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true });
    await ctx.route('**/api/otp/request', (r) =>
      r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'پیامک‌ها زیاد است. با رمز عبور وارد شوید.', code: 'sms_busy' }) }),
    );
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill('09001190001');
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)').filter({ hasText: 'با رمز عبور' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'دریافت کد', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'ورود با رمز عبور' }).click();
    await expect(page.locator('input[type=password]')).toBeVisible();
    await ctx.close();
  });

  test('a signed-in customer on a slow network never sees the login sheet', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    // Hold the session check for a few seconds: the sheet must stay closed the whole time.
    await page.route('**/api/auth/me', async (route) => {
      await new Promise((r) => setTimeout(r, 4000));
      await route.continue();
    });
    await page.goto('/customer/support/new');
    const seen: number[] = [];
    for (let i = 0; i < 8; i++) {
      seen.push(await page.getByRole('dialog').count());
      await page.waitForTimeout(400);
    }
    expect(Math.max(...seen)).toBe(0);
    await ctx.close();
  });

  test('code step: six cells, SMS autofill attribute, resend timer, back to the phone', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill('09129990005');
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    // Autofill of the SMS code needs this attribute on the real input.
    await expect(page.locator('input[autocomplete="one-time-code"]')).toHaveCount(1);
    await expect(page.locator('.ui-otp-cell')).toHaveCount(6);
    await expect(page.getByText(/ارسال دوباره تا/)).toBeVisible();
    await page.getByRole('button', { name: 'تغییر شماره' }).click();
    await expect(page.getByLabel('شمارهٔ موبایل')).toBeVisible();
    await ctx.close();
  });

  test('bad phone number is explained next to the field', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill('0912');
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.locator('[role=alert]').filter({ hasText: 'شماره موبایل معتبر نیست' })).toBeVisible();
    await ctx.close();
  });
});

test.describe('account', () => {
  test('settings: rows, name edit, logout asks first', async ({ browser }) => {
    test.setTimeout(120_000); // a dev-mode page compile takes most of the default 45 s
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/customer/settings');
    await expect(page.getByRole('heading', { name: 'حساب کاربری' })).toBeVisible();
    await expect(page.getByRole('link', { name: /شماره موبایل/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /پشتیبانی/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /قوانین و شرایط/ })).toBeVisible();
    await expect(page.locator('main').getByRole('link', { name: /کیف پول/ }).first()).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/settings-390.png`, fullPage: true });

    await page.getByRole('button', { name: 'ویرایش نام' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'انصراف' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'خروج از حساب' }).click();
    await expect(page.getByRole('dialog')).toContainText('از حساب خارج شوید؟');
    await page.getByRole('button', { name: 'انصراف' }).click();
    // Still signed in after cancelling.
    await page.goto('/customer/settings');
    await expect(page.getByRole('heading', { name: 'حساب کاربری' })).toBeVisible();
    await ctx.close();
  });

  test('support: list, new ticket, reply in the thread', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/customer/support');
    await expect(page.getByRole('heading', { name: 'پشتیبانی' })).toBeVisible();
    // Nothing is printed for the phone or hours unless an admin set them.
    await expect(page.getByText(/021/)).toHaveCount(0);
    const contact = await page.request.get('/api/support');
    const { phone, hours } = (await contact.json()) as { phone?: string; hours?: string };
    if (phone) await expect(page.getByRole('link', { name: /تماس تلفنی/ })).toHaveAttribute('href', /^tel:/);
    else await expect(page.getByRole('link', { name: /تماس تلفنی/ })).toHaveCount(0);
    if (!phone && !hours) await expect(page.getByText('ساعت پاسخ‌گویی')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'ثبت تیکت جدید' })).toBeVisible();

    await page.goto('/customer/support/new');
    const stamp = new Date().toISOString().slice(11, 19);
    await page.getByLabel('موضوع').fill(`تست صفحه ${stamp}`);
    await page.getByLabel('شرح مسئله').fill('این یک تیکت آزمایشی است.');
    await page.getByRole('button', { name: 'ارسال تیکت' }).click();
    // The first visit compiles the thread route in dev mode: allow for it.
    await expect(page).toHaveURL(/\/customer\/support\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    await expect(page.getByText('این یک تیکت آزمایشی است.')).toBeVisible({ timeout: 30_000 });

    // The thread has no dock: the composer sits at the bottom edge of the screen.
    await expect(page.locator('nav[aria-label="منوی اصلی"]')).toHaveCount(0);
    // The composer bar (the form), not the text field: its bottom edge sits on the screen edge.
    const composer = await page.locator('form').filter({ has: page.getByLabel('متن پیام') }).boundingBox();
    const viewport = page.viewportSize();
    expect(composer && viewport && Math.abs(composer.y + composer.height - viewport.height)).toBeLessThanOrEqual(2);
    await page.getByLabel('متن پیام').fill('پیام دوم آزمایشی');
    await page.getByRole('button', { name: 'ارسال پیام' }).click();
    await expect(page.getByText('پیام دوم آزمایشی')).toBeVisible();
    const text = (await page.locator('main').innerText()).trim();
    expect(text).not.toMatch(RAW_TIMESTAMP);
    await page.screenshot({ path: `${SHOTS}/ticket-thread-390.png`, fullPage: true });
    await ctx.close();
  });

  test('terms come from the API with version and date', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/customer/terms');
    await expect(page.getByRole('heading', { name: 'قوانین و شرایط' })).toBeVisible();
    // The version line only: the accepted line also contains the word «نسخه».
    const body = page.getByText(/منتشر شده در/);
    await expect(body.or(page.getByText('قوانین هنوز منتشر نشده است'))).toBeVisible();
    // Signed in: either accepted, or one button to accept the current version.
    const accepted = page.getByText('این نسخه را پذیرفته‌اید');
    const accept = page.getByRole('button', { name: 'می‌پذیرم' });
    await expect(accepted.or(accept).or(page.getByText('قوانین هنوز منتشر نشده است'))).toBeVisible();
    await ctx.close();
  });

  test('wallet is honest that it is unavailable and offers no top-up', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/customer/wallet');
    await expect(page.getByRole('heading', { name: 'کیف پول هنوز فعال نیست' })).toBeVisible();
    await expect(page.getByText('فعلاً کرایه را نقدی یا آنلاین می‌پردازید.')).toBeVisible();
    await expect(page.getByRole('button', { name: /افزایش|شارژ|پرداخت از کیف/ })).toHaveCount(0);
    // The sender wallet is a tab: no back arrow.
    await expect(page.getByRole('link', { name: 'بازگشت' })).toHaveCount(0);
    await ctx.close();
  });

  test('notifications are grouped by day and show no raw dates', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/customer/notifications');
    await expect(page.getByRole('heading', { name: 'اعلان‌ها' })).toBeVisible();
    const text = (await page.locator('main').innerText()).trim();
    expect(text).not.toMatch(RAW_TIMESTAMP);
    const readAll = page.getByRole('button', { name: 'خواندن همه' });
    if (await readAll.count()) {
      await readAll.click();
      await expect(readAll).toHaveCount(0);
    }
    await expect(page.locator('[data-read="false"]')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/notifications-390.png`, fullPage: true });
    await ctx.close();
  });

  test('notifications: mark one, then all, and the bell count follows', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    const bellLabel = async () => (await page.getByRole('link', { name: /^اعلان‌ها/ }).getAttribute('aria-label')) ?? '';
    await page.goto('/dashboard');
    await expect(page.getByRole('link', { name: /^اعلان‌ها/ })).toBeVisible();
    const start = await bellLabel();
    test.skip(!/خوانده/.test(start), 'no unread notifications on staging right now');

    await page.goto('/customer/notifications');
    const unread = page.locator('[data-read="false"]');
    await expect(unread.first()).toBeVisible();
    const before = await unread.count();
    // A row without a link stays on the page and marks itself read.
    const plain = page.locator('button[data-read="false"]').first();
    test.skip((await plain.count()) === 0, 'every unread notice links elsewhere; no plain row to mark');
    await plain.click();
    await expect(unread).toHaveCount(before - 1, { timeout: 15_000 });

    await page.goto('/dashboard');
    await expect.poll(bellLabel, { timeout: 15_000 }).not.toBe(start);

    await page.goto('/customer/notifications');
    await page.getByRole('button', { name: 'خواندن همه' }).click();
    await expect(page.locator('[data-read="false"]')).toHaveCount(0, { timeout: 15_000 });
    await page.goto('/dashboard');
    await expect.poll(bellLabel, { timeout: 15_000 }).not.toMatch(/خوانده/);
    await ctx.close();
  });

  test('phone change refuses the current number', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    await page.goto('/customer/settings/phone');
    await page.getByLabel('شماره موبایل جدید').fill('09000000011');
    await expect(page.getByRole('button', { name: 'ثبت درخواست تغییر شماره' })).toBeDisabled();
    await ctx.close();
  });

  test('support: admin reply reaches the customer; a closed ticket takes no message', async ({ browser }) => {
    const { ctx, page } = await signedIn(browser, '09000000011');
    const admin = await signedIn(browser, '09000000001');
    await page.goto('/customer/support/new');
    const stamp = new Date().toISOString().slice(11, 19);
    await page.getByLabel('موضوع').fill(`تیکت پاسخ ${stamp}`);
    await page.getByLabel('شرح مسئله').fill('پرسش آزمایشی برای پاسخ پشتیبانی.');
    await page.getByRole('button', { name: 'ارسال تیکت' }).click();
    await expect(page).toHaveURL(/\/customer\/support\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    const id = page.url().match(/support\/([0-9a-f-]{36})$/)?.[1] ?? '';

    // The admin answers through the admin API (the admin screens are not part of this test).
    // The page writes Persian digits: the reply text must match them.
    const reply = `پاسخ پشتیبانی ${toFa(stamp)}`;
    const sent = await admin.ctx.request.post(`/api/admin/tickets/${id}/messages`, { data: { message: reply } });
    expect(sent.status(), await sent.text()).toBeLessThan(300);

    // The thread refreshes every 15 s; a reload makes it immediate.
    await page.reload();
    await expect(page.getByText(reply)).toBeVisible({ timeout: 40_000 });
    await expect(page.getByLabel('متن پیام')).toBeVisible();

    const closed = await admin.ctx.request.post(`/api/admin/tickets/${id}/status`, { data: { status: 'closed' } });
    expect(closed.status(), await closed.text()).toBeLessThan(300);
    await page.reload();
    await expect(page.getByText('این تیکت بسته شده است.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('متن پیام')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'ارسال پیام' })).toHaveCount(0);
    // The server refuses a message too, not only the screen.
    const late = await page.request.post(`/api/tickets/${id}/messages`, { data: { message: 'پیام بعد از بسته شدن' } });
    expect(late.status()).toBeGreaterThanOrEqual(400);
    await ctx.close();
    await admin.ctx.close();
  });

  test('password: set, change, sign out; the new one signs in and the old one is refused', async ({ browser }) => {
    const phone = '0913' + String(Date.now()).slice(-7);
    const first = 'Alpha-2026x';
    const second = 'Bravo-2026y';
    const { ctx, page } = await newCustomer(browser, phone);

    await page.goto('/customer/settings');
    await page.getByText('رمز ورود', { exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('رمز عبور', { exact: true }).fill(first);
    await dialog.getByLabel('تکرار رمز جدید').fill(first);
    await dialog.getByRole('button', { name: 'ذخیره رمز' }).click();
    await expect(page.getByText('رمز عبور ذخیره شد')).toBeVisible();
    await expect(dialog).toHaveCount(0);

    // Changing it asks for the current one first.
    await page.getByText('رمز ورود', { exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('رمز فعلی').fill(first);
    await dialog.getByLabel('رمز جدید', { exact: true }).fill(second);
    await dialog.getByLabel('تکرار رمز جدید').fill(second);
    await dialog.getByRole('button', { name: 'به‌روزرسانی رمز' }).click();
    await expect(page.getByText('رمز عبور ذخیره شد')).toBeVisible();

    await page.goto('/customer/settings');
    await page.getByRole('button', { name: 'خروج از حساب' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'خروج از حساب' }).click();
    await expect.poll(async () => (await ctx.request.get('/api/auth/me')).ok(), { timeout: 20_000 }).toBe(false);
    await ctx.close();

    const signIn = async (password: string) => {
      const fresh = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fa-IR' });
      const p = await fresh.newPage();
      await p.goto('/login');
      await p.getByRole('button', { name: 'ورود با رمز', exact: true }).click();
      await p.getByLabel('شمارهٔ موبایل').fill(phone);
      await p.locator('input[type=password]').fill(password);
      await p.getByRole('button', { name: 'ورود', exact: true }).click();
      return { fresh, p };
    };

    const ok = await signIn(second);
    await expect(ok.p).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
    await ok.fresh.close();

    const old = await signIn(first);
    await expect(old.p.getByRole('alert')).toBeVisible();
    await expect(old.p).toHaveURL(/\/login/);
    await old.fresh.close();
  });

  test('phone change opens a ticket, and the number stays the same until support acts', async ({ browser }) => {
    const phone = '0914' + String(Date.now()).slice(-7);
    const next = '0915' + String(Date.now()).slice(-7);
    const { ctx, page } = await newCustomer(browser, phone);
    await page.goto('/customer/settings/phone');
    await expect(page.getByText(toFa(phone))).toBeVisible();
    await page.getByLabel('شماره موبایل جدید').fill(next);
    await page.getByRole('button', { name: 'ثبت درخواست تغییر شماره' }).click();
    await expect(page).toHaveURL(/\/customer\/support\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    const me = (await (await ctx.request.get('/api/auth/me')).json()) as { phone: string };
    expect(me.phone).toBe(phone);
    await ctx.close();
  });
});

/** A brand-new customer: code 111111, name on the register screen, straight to the home page. */
async function newCustomer(browser: Browser, phone: string) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
  await ctx.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('شمارهٔ موبایل').fill(phone);
  await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
  await page.locator('input[autocomplete="one-time-code"]').pressSequentially('111111');
  await expect(page).toHaveURL(/\/register$/, { timeout: 60_000 });
  const submit = page.getByRole('button', { name: 'تأیید و ورود به خانه' });
  // The terms box appears once the terms have loaded: wait for it, then fill the name and tick it.
  // The seed publishes the customer terms, so the box must appear; count() right after navigation raced the load.
  const terms = page.getByRole('checkbox');
  await expect(terms).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('نام و نام خانوادگی').fill('مشتری آزمایشی');
  await terms.check();
  await expect(submit).toBeEnabled({ timeout: 30_000 });
  await submit.click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
  return { ctx, page };
}

const toFa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
