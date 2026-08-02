import { test, expect } from '@playwright/test';

test('courier can login and view dashboard', async ({ page }) => {
  await page.goto('/courier-login');
  await expect(page.getByPlaceholder(/۰۹/)).toBeVisible();
  await page.getByPlaceholder(/۰۹/).fill('09120000001');
  await page.getByRole('button', { name: 'ارسال کد' }).click();
  await page.waitForSelector('.otp-box', { timeout: 5000 });
  const o = page.locator('.otp-box');
  for (let i = 0; i < 6; i++) await o.nth(i).fill('1');
  await page.getByRole('button', { name: /تأیید و ادامه/ }).click();
  await page.waitForURL('**/courier', { timeout: 10000 });
  await page.waitForTimeout(500);
  const body = await page.locator('body').innerText();
  expect(body.length).toBeGreaterThan(30);
  console.log('COURIER DASHBOARD OK:', body.slice(0, 40), '...');
});
