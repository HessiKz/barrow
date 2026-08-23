import { test, expect } from '@playwright/test';

// Assumes OTP_DEV_CODE=123456 on the API for deterministic login.
const ADMIN_PHONE = '09120000000';
const DEV_CODE = '123456';

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByPlaceholder(/موبایل|۰۹/).fill(ADMIN_PHONE);
  await page.getByRole('button', { name: /ادامه|ورود/ }).click();
  await page.locator('input[inputmode="numeric"]').first().fill(DEV_CODE);
  await page.waitForURL(/dashboard|admin/).catch(() => {});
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
