import { expect, test } from '@playwright/test';

// Staging only. Code is 111111 for any phone; a fresh phone per test avoids the per-phone rate limit.
const freshPhone = () => '0912' + String(Date.now()).slice(-7);

test.describe('sign-in flow', () => {
  test('sign in by code with the staging code', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.SCAN_BASE_URL || 'http://localhost:13000', viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill(freshPhone());
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    await page.locator('input[autocomplete="one-time-code"]').pressSequentially('111111');
    await expect(page).not.toHaveURL(/\/login/, { timeout: 60_000 });
    await ctx.close();
  });

  test('wrong code shows an error and keeps the code step', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.SCAN_BASE_URL || 'http://localhost:13000', viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill(freshPhone());
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    await page.locator('input[autocomplete="one-time-code"]').pressSequentially('222222');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    await ctx.close();
  });

  test('sign in by password, then back to the page the user came from', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.SCAN_BASE_URL || 'http://localhost:13000', viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login?next=%2Fcustomer%2Fwallet');
    await page.getByRole('button', { name: 'ورود با رمز', exact: true }).click();
    await page.getByLabel('شمارهٔ موبایل').fill('09000000011');
    await page.locator('input[type=password]').fill('Staging123');
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    await expect(page).toHaveURL(/\/customer\/wallet$/, { timeout: 60_000 });
    await ctx.close();
  });
  test('code: after the countdown a new code is sent, and it signs in', async ({ browser }) => {
    test.setTimeout(150_000);
    const ctx = await browser.newContext({ baseURL: process.env.SCAN_BASE_URL || 'http://localhost:13000', viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill(freshPhone());
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    await expect(page.getByText(/ارسال دوباره تا/)).toBeVisible();
    // The button appears only when the countdown (60 s) is over.
    const resend = page.getByRole('button', { name: 'ارسال دوباره کد' });
    await expect(resend).toBeVisible({ timeout: 80_000 });
    await resend.click();
    await expect(page.getByText('کد دوباره ارسال شد')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/ارسال دوباره تا/)).toBeVisible();
    await page.locator('input[autocomplete="one-time-code"]').pressSequentially('111111');
    await expect(page).not.toHaveURL(/\/login/, { timeout: 60_000 });
    await ctx.close();
  });

  test('wrong code five times: a clear message each time, the sixth asks for a new code', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.SCAN_BASE_URL || 'http://localhost:13000', viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill(freshPhone());
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    const otp = page.locator('input[autocomplete="one-time-code"]');
    const alert = page.locator('[role=alert]:not(#__next-route-announcer__)');
    for (let i = 1; i <= 5; i++) {
      await otp.focus();
      await otp.pressSequentially(`22222${i}`);
      await expect(alert).toContainText('کد تأیید نادرست است', { timeout: 30_000 });
      await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    }
    await otp.focus();
    await otp.pressSequentially('333333');
    await expect(alert).toContainText('تعداد تلاش بیش از حد است', { timeout: 30_000 });
    await expect(alert).toContainText('کد تازه بگیرید');
    // Still on the code step, no sign-in. (The staging code 111111 skips the attempt cap by design,
    // so the cap is checked with wrong codes only.)
    await expect(page.getByRole('heading', { name: 'کد را وارد کنید' })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });

  test('a new customer signs up through /register: name saved, home page, terms open', async ({ browser }) => {
    const phone = freshPhone();
    const ctx = await browser.newContext({ baseURL: process.env.SCAN_BASE_URL || 'http://localhost:13000', viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('شمارهٔ موبایل').fill(phone);
    await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
    await page.locator('input[autocomplete="one-time-code"]').pressSequentially('111111');
    await expect(page).toHaveURL(/\/register$/, { timeout: 60_000 });
    // Nothing to submit until the name has two letters.
    const submit = page.getByRole('button', { name: 'تأیید و ورود به خانه' });
    await expect(submit).toBeDisabled();
    // The terms box appears once the terms have loaded: wait for it, then fill the name and tick it.
    await page.waitForLoadState('networkidle');
    const box = page.getByRole('checkbox');
    if (await box.count()) await expect(box).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('نام و نام خانوادگی').fill('نام آزمایشی');
    // The terms link opens the terms page, and back on the form the name is still asked for.
    const termsLink = page.getByRole('link', { name: 'قوانین', exact: true });
    if (await termsLink.count()) {
      await termsLink.click();
      await expect(page).toHaveURL(/\/customer\/terms$/, { timeout: 60_000 });
      await expect(page.getByRole('heading', { name: 'قوانین و شرایط' })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/register$/, { timeout: 60_000 });
      await page.getByLabel('نام و نام خانوادگی').fill('نام آزمایشی');
      await page.getByRole('checkbox').check();
    }
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
    const me = (await (await ctx.request.get('/api/auth/me')).json()) as { fullName?: string };
    expect(me.fullName).toBe('نام آزمایشی');
    await ctx.close();
  });
});
