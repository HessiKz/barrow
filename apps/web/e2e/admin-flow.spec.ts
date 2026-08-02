import { test, expect } from '@playwright/test';

test('admin can view dashboard and orders', async ({ request, page }) => {
  const verifyRes = await request.post('/api/otp/verify', {
    data: { phone: '09120000002', code: '111111', purpose: 'registration', role: 'admin' },
  });
  const verifyData = await verifyRes.json();
  expect(verifyRes.status()).toBe(200);
  expect(verifyData.token).toBeTruthy();

  await page.context().addCookies([{
    name: 'session',
    value: verifyData.token,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
  }]);

  await page.goto('http://localhost:3000/admin', { timeout: 15000 });
  await page.waitForTimeout(500);
  const body = await page.locator('body').innerText();
  expect(body.length).toBeGreaterThan(30);
  expect(body).toContain('داشبورد');
  console.log('ADMIN DASHBOARD OK');

  await page.goto('http://localhost:3000/admin/orders', { timeout: 15000 });
  await page.waitForTimeout(500);
  const ordersBody = await page.locator('body').innerText();
  expect(ordersBody.length).toBeGreaterThan(30);
  expect(ordersBody).toContain('سفارش');
  console.log('ADMIN ORDERS OK');
});
