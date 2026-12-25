import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOTS_DIR = process.env.SHOTS_DIR || '/var/tmp/barrow-agy/shots/role-switch';

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  locale: 'fa-IR',
  timezoneId: 'Asia/Tehran',
  serviceWorkers: 'block',
  launchOptions: {
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  },
});

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
});

async function saveShot(page: Page, name: string) {
  try {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, name), fullPage: false });
  } catch {
    /* ignore if screenshot dir is not writable */
  }
}

async function apiPasswordLogin(page: Page, phone: string, role: 'customer' | 'courier') {
  const res = await page.context().request.post('/api/auth/password-login', {
    data: { phone, password: 'Staging123', role },
  });
  expect(res.ok(), `password login ${phone} (${role}) failed: ${res.status()}`).toBeTruthy();
}

async function uiPasswordLogin(page: Page, phone: string) {
  const pw = page.locator('input[type="password"]');
  await expect(async () => {
    if (!(await pw.isVisible())) {
      await page.getByRole('button', { name: 'ورود با رمز' }).click();
    }
    await expect(pw).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await page.locator('input[inputmode="numeric"]').fill(phone);
  await pw.fill('Staging123');
  await page.locator('button[type="submit"]').click();
}

test('customer can open /courier-login, keeps session on Back, and /courier/... sends ?next=', async ({ page }) => {
  test.setTimeout(90_000);
  await apiPasswordLogin(page, '09000000011', 'customer');

  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  const courierLink = page.locator('a[href="/courier-login"]');
  await expect(courierLink).toBeVisible({ timeout: 30_000 });
  await courierLink.click();

  await page.waitForURL('**/courier-login', { timeout: 20_000 });
  await expect(page.getByText('ورود سفیر')).toBeVisible({ timeout: 15_000 });
  // Stay on /courier-login — no bounce back to /dashboard.
  await page.waitForTimeout(800);
  expect(new URL(page.url()).pathname).toBe('/courier-login');
  await saveShot(page, '01-customer-on-courier-login.png');

  // Back returns to /dashboard and the customer session is still valid.
  await page.goBack();
  await page.waitForURL('**/dashboard', { timeout: 15_000 });
  const meBefore = await page.evaluate(() => fetch('/api/auth/me').then((r) => r.json()));
  expect(meBefore.phone).toBe('09000000011');
  expect(meBefore.role).toBe('customer');

  // Customer opening a protected courier path lands on /courier-login?next=... (not /dashboard, no loop).
  await page.goto('/courier/orders', { waitUntil: 'domcontentloaded' });
  await page.waitForURL((u) => u.pathname === '/courier-login' && u.searchParams.get('next') === '/courier/orders', {
    timeout: 20_000,
  });
  await expect(page.getByText('ورود سفیر')).toBeVisible();
  await saveShot(page, '02-customer-courier-orders-next.png');

  // Signing in as an approved courier completes the switch and honors ?next=/courier/orders.
  await uiPasswordLogin(page, '09000000021');
  await page.waitForURL('**/courier/orders', { timeout: 25_000 });
  await expect(page.getByText('در حال بارگذاری...')).toBeHidden({ timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
  await saveShot(page, '03-switched-to-courier-orders.png');

  // Same-side login page bounces the signed-in courier to /courier.
  await page.goto('/courier-login', { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/courier', { timeout: 20_000 });
});

test('courier can open /login, keeps session on Back, and switching to customer clears stale cache on slowed network', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await apiPasswordLogin(page, '09000000021', 'courier');

  // Warm courier React Query cache (profile + support tickets).
  await page.goto('/courier/profile', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('خروج از حساب')).toBeVisible({ timeout: 30_000 });
  await page.locator('a[href="/courier/settings"]').click();
  await page.waitForURL('**/courier/settings', { timeout: 20_000 });
  await page.locator('a[href="/courier/support"]').click();
  await page.waitForURL('**/courier/support', { timeout: 20_000 });
  await page.waitForTimeout(800);

  // Courier opens /login — must stay on /login without bouncing to /courier.
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('به بارو خوش آمدید')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  expect(new URL(page.url()).pathname).toBe('/login');
  await saveShot(page, '04-courier-on-sender-login.png');

  // Going back keeps the courier session active until a new sign-in succeeds.
  await page.goBack();
  await page.waitForURL('**/courier/support', { timeout: 15_000 });
  const meStillCourier = await page.evaluate(() => fetch('/api/auth/me').then((r) => r.json()));
  expect(meStillCourier.phone).toBe('09000000021');
  expect(meStillCourier.role).toBe('courier');

  // Switch to customer 09000000013 (empty account) under a slowed network.
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.route('**/api/tickets', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => undefined);
  });
  await uiPasswordLogin(page, '09000000013');
  await page.waitForURL('**/dashboard', { timeout: 25_000 });

  // Same-side login bounces signed-in customer back to /dashboard.
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/dashboard', { timeout: 20_000 });

  // Client-side navigation to support: verify no stale tickets from another account flash while delayed.
  await page.locator('a[href="/customer/settings"]').click();
  await page.waitForURL('**/customer/settings', { timeout: 20_000 });
  await page.locator('a[href="/customer/support"]').click();
  await page.waitForURL('**/customer/support', { timeout: 20_000 });
  await page.waitForTimeout(400);
  const immediateText = await page.locator('body').innerText();
  expect(immediateText).not.toContain('۹۰۰۰۰۰۱۹');
  expect(immediateText).not.toContain('تأخیر در تحویل');
  await page.waitForTimeout(1600);
  await saveShot(page, '05-switched-to-customer-support-clean.png');
});

test('logout and account switch purge stale tickets on slowed network while guest order draft survives sign-in', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await apiPasswordLogin(page, '09000000011', 'customer');

  // Populate customer 11's tickets in React Query via SPA navigation.
  await page.goto('/customer/settings', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('a[href="/customer/support"]')).toBeVisible({ timeout: 30_000 });
  await page.locator('a[href="/customer/support"]').click();
  await page.waitForURL('**/customer/support', { timeout: 20_000 });
  await expect(page.getByText('بازگشت وجه سفارش ۹۰۰۰۰۰۱۹')).toBeVisible({ timeout: 15_000 });

  // Logout from customer settings.
  await page.goBack();
  await page.waitForURL('**/customer/settings', { timeout: 15_000 });
  await page.getByRole('button', { name: 'خروج از حساب' }).click();
  await page.locator('.ui-modal button:has-text("خروج از حساب")').click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'ورود' })).toBeVisible({ timeout: 15_000 });

  // Sign in as customer 13 (empty) in the same SPA session (preserving QueryClient).
  await page.getByRole('button', { name: 'ورود' }).click();
  await uiPasswordLogin(page, '09000000013');
  await expect(page.getByRole('dialog', { name: 'ورود به بارو' })).toBeHidden({ timeout: 20_000 });

  // Slow down /api/tickets and navigate client-side to /customer/support: customer 11's tickets must NOT appear!
  await page.route('**/api/tickets', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => undefined);
  });
  await page.locator('a[href="/customer/settings"]').click();
  await page.waitForURL('**/customer/settings', { timeout: 20_000 });
  await page.locator('a[href="/customer/support"]').click();
  await page.waitForURL('**/customer/support', { timeout: 20_000 });
  await page.waitForTimeout(400);
  const bodyDuringLoad = await page.locator('body').innerText();
  expect(bodyDuringLoad).not.toContain('بازگشت وجه سفارش ۹۰۰۰۰۰۱۹');
  expect(bodyDuringLoad).not.toContain('تأخیر در تحویل');
  await saveShot(page, '06-customer-switch-slow-network.png');

  // Verify a guest's order draft survives sign-in (useDraftOwner claims it without wiping).
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.context().request.post('/api/auth/logout');
  await page.evaluate(() => {
    localStorage.removeItem('barrow.data.owner');
    sessionStorage.setItem(
      'barrow.order-draft',
      JSON.stringify({
        state: {
          origin: { label: 'میدان انقلاب', address: 'تهران، میدان انقلاب', lat: 35.7008, lng: 51.3911 },
          destination: { label: 'میدان آزادی', address: 'تهران، میدان آزادی', lat: 35.6997, lng: 51.338 },
          tier: 'two_wheel',
          parcelDescription: 'بسته تست مهمان',
          declaredWeightKg: 2,
          recipientName: 'مریم رضایی',
          recipientPhone: '09123456789',
          paymentMethod: 'online',
          paidBy: 'sender',
        },
        version: 1,
      }),
    );
  });
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('ادامهٔ سفارش')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'ورود' }).click();
  await uiPasswordLogin(page, '09000000013');
  await expect(page.getByRole('dialog', { name: 'ورود به بارو' })).toBeHidden({ timeout: 20_000 });
  await expect(page.getByText('ادامهٔ سفارش')).toBeVisible({ timeout: 10_000 });
  const draftAfterSignIn = await page.evaluate(() => JSON.parse(sessionStorage.getItem('barrow.order-draft') || '{}'));
  expect(draftAfterSignIn?.state?.origin?.label).toBe('میدان انقلاب');
  expect(draftAfterSignIn?.state?.parcelDescription).toBe('بسته تست مهمان');
  expect(draftAfterSignIn?.state?.ownerId).toBe('10000000-0000-4000-8000-000000000013');
});

test('courier logout replaces history, prevents Back into protected page, clears kyc-draft, and admin keeps behavior', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await apiPasswordLogin(page, '09000000021', 'courier');

  await page.goto('/courier', { waitUntil: 'load' });
  await expect(page.locator('a[href="/courier/profile"]').first()).toBeVisible({ timeout: 25_000 });
  await page.locator('a[href="/courier/profile"]').first().click();
  await page.waitForURL('**/courier/profile', { timeout: 20_000 });
  await expect(page.getByText('خروج از حساب')).toBeVisible({ timeout: 30_000 });

  // Seed a courier KYC draft in sessionStorage before logout.
  await page.evaluate(() => {
    sessionStorage.setItem(
      'barrow.courier.kyc.draft',
      JSON.stringify({
        fullName: 'سفیر محرمانه',
        nationalIdNumber: '0012345679',
        foreignNationalCode: '',
        tier: 'two_wheel',
      }),
    );
  });

  const historyBefore = await page.evaluate(() => history.length);
  await page.getByText('خروج از حساب').click();
  await page.waitForURL('**/courier-login**', { timeout: 20_000 });
  const historyAfter = await page.evaluate(() => history.length);
  expect(historyAfter).toBe(historyBefore);

  // KYC draft must be cleared on logout so the next person on this device does not see it.
  const kycAfter = await page.evaluate(() => sessionStorage.getItem('barrow.courier.kyc.draft'));
  expect(kycAfter).toBeNull();

  // Pressing Back must not land on /courier/profile and must never reveal stale courier data.
  await page.goBack().catch(() => undefined);
  await page.waitForTimeout(800);
  expect(new URL(page.url()).pathname).not.toBe('/courier/profile');
  const backBody = await page.locator('body').innerText();
  expect(backBody).not.toContain('09000000021');
  expect(backBody).not.toContain('۰۹۰۰۰۰۰۲۰۲۱');
  // A fresh server check on that protected route redirects to /courier-login?next=...
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/courier-login**', { timeout: 15_000 });
  expect(new URL(page.url()).pathname).toBe('/courier-login');
  await saveShot(page, '07-courier-after-logout-back.png');

  // Verify /courier/settings logout also uses replace and clears kyc-draft.
  await apiPasswordLogin(page, '09000000021', 'courier');
  await page.goto('/courier/settings', { waitUntil: 'load' });
  await expect(page.getByText('۰۹۰۰···۰۰۲۱')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('خروج از حساب')).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => {
    sessionStorage.setItem(
      'barrow.courier.kyc.draft',
      JSON.stringify({ fullName: 'تست تنظیمات', nationalIdNumber: '0012345679', foreignNationalCode: '', tier: 'on_foot' }),
    );
  });
  const settingsHistBefore = await page.evaluate(() => history.length);
  await page.getByText('خروج از حساب').click();
  await page.waitForURL('**/courier-login**', { timeout: 20_000 });
  const settingsHistAfter = await page.evaluate(() => history.length);
  expect(settingsHistAfter).toBe(settingsHistBefore);
  expect(await page.evaluate(() => sessionStorage.getItem('barrow.courier.kyc.draft'))).toBeNull();

  // Admin keeps existing redirect behaviour.
  await apiPasswordLogin(page, '09000000001', 'customer');
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await page.goto('/courier-login', { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/courier', { timeout: 20_000 });
});
