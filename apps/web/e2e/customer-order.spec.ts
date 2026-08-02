import { test, expect } from '@playwright/test';

// Full customer order flow matching the EXACT design HTML:
// login → map (pick origin+dest+select tier) → details → payment → placed.
test('customer can place an order', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByPlaceholder(/۰۹/)).toBeVisible();

  // Phone step
  await page.getByPlaceholder(/۰۹/).fill('09123456789');
  await page.getByRole('button', { name: 'ارسال کد' }).click();

  // OTP step — 6 box inputs
  await expect(page.locator('.otp-box').first()).toBeVisible();
  const otpBoxes = page.locator('.otp-box');
  for (let i = 0; i < 6; i++) {
    await otpBoxes.nth(i).fill('1');
  }
  await page.getByRole('button', { name: 'تأیید و ادامه' }).click();
  await page.waitForURL('**/register', { timeout: 10000 });

  // Registration (screen 3)
  await expect(page.getByText(/تکمیل ثبت‌نام/)).toBeVisible();
  await page.getByRole('button', { name: /ثبت‌نام/ }).click();
  await page.waitForURL('**/order', { timeout: 10000 });

  // Order page (screen 4): map + address + tier selection
  await expect(page.getByText(/سفارش جدید/)).toBeVisible();

  // Pick origin on map
  const map = page.locator('.leaflet-container').first();
  await expect(map).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(2000);
  await map.click({ position: { x: 120, y: 130 } });
  await page.waitForTimeout(500);
  await map.click({ position: { x: 400, y: 200 } });
  await page.waitForTimeout(500);

  // Select a tier (پیاده)
  await page.getByText('پیاده').click();

  // The "تأیید و ادامه" button should now be enabled
  const confirmBtn = page.getByRole('button', { name: /تأیید و ادامه/ });
  await expect(confirmBtn).toBeEnabled();
  await confirmBtn.click();
  await page.waitForURL('**/order/details', { timeout: 10000 });

  // Package details (screen 5)
  await expect(page.getByText(/جزئیات بسته/)).toBeVisible();
  await page.getByPlaceholder(/مثال/).fill('یک جعبه کتاب');
  await page.getByRole('button', { name: /ادامه/ }).click();
  await page.waitForURL('**/order/payment', { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /ثبت سفارش/ }).click();
  await page.waitForURL('**/order/placed', { timeout: 15000 });

  // Placed (screen 7)
  await expect(page.getByText(/سفارش شما ثبت شد/)).toBeVisible();
  await expect(page.getByText(/PB-/)).toBeVisible();
});
