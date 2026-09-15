import { test, expect } from '@playwright/test';

// Assumes OTP_DEV_CODE=111111 on the API for deterministic login.
const ADMIN_PHONE = '09120000000';
const DEV_CODE = '111111';

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/login');
  // Dev bundle hydrates late on cold loads; give it a beat, then drive the
  // phone -> OTP steps with a bounded retry (a pre-hydration click is a no-op).
  await page.waitForLoadState('networkidle').catch(() => {});
  const cells = page.locator('.bx-auth-otp input');
  for (let attempt = 0; attempt < 4 && (await cells.count()) === 0; attempt++) {
    await page.locator('#login-phone').fill(ADMIN_PHONE);
    await page.getByRole('button', { name: /ارسال کد/ }).click();
    await cells.first().waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  }
  await expect(cells.first()).toBeVisible();
  // Six single-digit boxes; each cell keeps only the last typed digit and the
  // 6th entry auto-submits, so fill them one by one.
  for (const [i, digit] of [...DEV_CODE].entries()) {
    await cells.nth(i).fill(digit);
  }
  await page.waitForURL(/dashboard|admin/);
}

test('admin reviews and approves a pending courier', async ({ page }) => {
  await adminLogin(page);
  await page.goto('/admin/kyc');

  // Skeleton or empty state resolves into rows.
  const firstRow = page.locator('.kyc-row').first();
  await expect(firstRow.or(page.locator('.kyc-empty'))).toBeVisible({ timeout: 10_000 });

  if (await page.locator('.kyc-empty').isVisible()) return; // nothing to approve

  await firstRow.click();
  await expect(page.locator('.kyc-detail')).toBeVisible();
  await expect(page.locator('.kyc-doc').first()).toBeVisible();

  await page.getByRole('button', { name: 'تایید احراز هویت' }).click();
  await expect(page.locator('.kyc-toast.ok')).toContainText('تایید شد');
});

test('reject requires a reason of at least 3 characters', async ({ page }) => {
  await adminLogin(page);
  await page.goto('/admin/kyc');

  const firstRow = page.locator('.kyc-row').first();
  await expect(firstRow.or(page.locator('.kyc-empty'))).toBeVisible({ timeout: 10_000 });
  if (await page.locator('.kyc-empty').isVisible()) return;

  await firstRow.click();
  await page.getByRole('button', { name: 'رد درخواست' }).click();

  const submit = page.getByRole('button', { name: 'ثبت رد شدن' });
  await expect(submit).toBeDisabled();
  await page.locator('.kyc-dialog textarea').fill('عکس کارت ملی ناخوانا است');
  await expect(submit).toBeEnabled();
});
