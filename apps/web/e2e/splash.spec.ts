/**
 * The opening animation (components/brand/Splash.tsx) against staging: plays once per
 * open, inside 1.5 s, never on admin or payment, and never stays in the way.
 */
import { expect, test, type Page } from '@playwright/test';
import { e2eBaseUrl } from './base-url';

test.use({
  baseURL: e2eBaseUrl(),
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'fa-IR',
});

type Log = { states: (string | null)[]; ended: string | null; total: number };

/** Notes every state of the opening and how long its own timeline is. */
async function watch(page: Page) {
  await page.context().route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
  await page.addInitScript(() => {
    const log: Log = { states: [], ended: null, total: 0 };
    (window as unknown as { __splash: Log }).__splash = log;
    new MutationObserver(() => {
      const now = document.documentElement?.getAttribute('data-splash') ?? null;
      if (log.states.at(-1) !== now) log.states.push(now);
    }).observe(document, { attributes: true, attributeFilter: ['data-splash'], subtree: true, childList: true });
    addEventListener('animationstart', () => {
      const root = document.querySelector('.bx-splash');
      if (!root || log.total) return;
      log.total = Math.max(...root.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().endTime)));
    });
    addEventListener('animationend', (e) => {
      if (e.animationName === 'bx-splash-out' || e.animationName === 'bx-splash-fade') log.ended = e.animationName;
    });
  });
}
const read = (page: Page) => page.evaluate(() => (window as unknown as { __splash: Log }).__splash);
const gone = async (page: Page) => {
  await expect(page.locator('html')).not.toHaveAttribute('data-splash', /.*/, { timeout: 5_000 });
  await expect(page.locator('.bx-splash')).toBeHidden();
};

test('plays on the first open, ends within 1.5 s and hands over a working page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && /hydrat|did not match|Minified React/i.test(m.text())) errors.push(m.text());
  });
  await watch(page);
  await page.goto('/dashboard');
  await expect.poll(async () => (await read(page)).ended).toBe('bx-splash-out');
  await gone(page);
  const log = await read(page);
  expect(log.states.filter(Boolean)).toEqual(['on', 'open']);
  expect(log.total).toBeGreaterThan(900);
  expect(log.total).toBeLessThanOrEqual(1500);
  const paused = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'paused').length);
  expect(paused).toBe(0);
  await page.getByText('از کجا؟').first().tap();
  await expect(page).not.toHaveURL(/\/dashboard$/);
  expect(errors).toEqual([]);
});

test('does not play again on reload or while moving through the app', async ({ page }) => {
  await watch(page);
  await page.goto('/dashboard');
  await expect.poll(async () => (await read(page)).ended).toBe('bx-splash-out');
  await page.reload();
  await expect(page.getByText('از کجا؟').first()).toBeVisible();
  expect((await read(page)).states.filter(Boolean)).toEqual([]);
  await page.goto('/login');
  expect((await read(page)).states.filter(Boolean)).toEqual([]);
});

test('stays away from the payment result and the admin panel', async ({ page }) => {
  await watch(page);
  const html = await (await page.request.get('/login')).text();
  for (const path of ['/payment/x', '/admin', '/admin/orders', '/dev/x']) {
    await page.route(`**${path}`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
    await page.goto(path, { waitUntil: 'commit' });
    await page.waitForSelector('.bx-splash', { state: 'attached' });
    expect(await page.evaluate(() => sessionStorage.getItem('app.opened')), path).toBeNull();
    await expect(page.locator('.bx-splash'), path).toBeHidden();
  }
});

test('reduced motion: a still logo that fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watch(page);
  await page.goto('/dashboard');
  await expect.poll(async () => (await read(page)).ended).toBe('bx-splash-fade');
  await gone(page);
  expect((await read(page)).total).toBeLessThanOrEqual(800);
});

test('never blocks the app when storage is closed', async ({ page }) => {
  await watch(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('closed'); } });
  });
  await page.goto('/login');
  expect((await read(page)).states.filter(Boolean)).toEqual([]);
  await expect(page.locator('.bx-splash')).toBeHidden();
});
