import { expect as baseExpect, test as base, type Page } from '@playwright/test';
import { signedIn } from './session';

// A dev server compiles and restarts under this host's memory limit; give it time.
const expect = baseExpect.configure({ timeout: 30_000 });

/**
 * Navigation must happen whatever the page transition does (components/motion/MotionProvider).
 * Staging only. Reads seeded data, changes nothing.
 */
const WAIT = { timeout: 45_000 };
base.describe.configure({ timeout: 150_000 });
const DONE_LIST = '/customer/orders?filter=done';
const DETAIL = /\/customer\/orders\/[0-9a-f-]{36}$/;

const test = base.extend({
  page: async ({ browser }, use) => {
    const ctx = await signedIn(browser, '09000000011', 'customer');
    await use(await ctx.newPage());
    await ctx.close();
  },
});

const firstRow = (page: Page) => page.getByLabel('فهرست سفارش‌ها').getByRole('link').first();
const dockHome = (page: Page) => page.locator('nav a[href="/dashboard"]').first();

async function openList(page: Page) {
  await page.goto(DONE_LIST, { timeout: 90_000 });
  await expect(firstRow(page)).toBeVisible(WAIT);
  // Let a dev server compile the next page first, so only the delays below are measured.
  const href = await firstRow(page).getAttribute('href');
  await page.goto(href ?? DONE_LIST, { timeout: 90_000 });
  await expect(page.getByRole('heading', { name: 'روند سفارش' })).toBeVisible(WAIT);
  await page.goto(DONE_LIST, { timeout: 90_000 });
  await expect(firstRow(page)).toBeVisible(WAIT);
  // Hydrated: the filter chips answer to clicks only then.
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

/** Holds back the server payload of matching routes, like a slow phone network. */
async function slowRoute(page: Page, path: RegExp, ms: number) {
  await page.route(
    (url) => url.searchParams.has('_rsc') && path.test(url.pathname),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue().catch(() => undefined);
    },
  );
}

/** A real finger does not wait for the screen to become clickable, unlike locator.click(). */
async function tap(page: Page, target: ReturnType<typeof firstRow>) {
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to tap');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const BROKEN_TRANSITIONS: Array<[string, () => void]> = [
  [
    'unsupported',
    () => {
      Object.defineProperty(document, 'startViewTransition', { value: undefined });
    },
  ],
  [
    'throws',
    () => {
      Object.defineProperty(document, 'startViewTransition', {
        value: () => {
          throw new DOMException('nope', 'InvalidStateError');
        },
      });
    },
  ],
  [
    'never runs its callback',
    () => {
      Object.defineProperty(document, 'startViewTransition', {
        value: () => ({ finished: new Promise(() => undefined), skipTransition: () => undefined }),
      });
    },
  ],
];

for (const [name, breakIt] of BROKEN_TRANSITIONS) {
  test(`a link still navigates when the view transition ${name}`, async ({ page }) => {
    await page.addInitScript(breakIt);
    await openList(page);
    await firstRow(page).click();
    await expect(page).toHaveURL(DETAIL, WAIT);
  });
}

test('a slow route still arrives, and plays its enter animation then', async ({ page }) => {
  // The attribute only lives for 400ms, so record it as it appears.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('.ui-page[data-enter]')) document.documentElement.dataset.sawEnter = 'yes';
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-enter'] });
  });
  await openList(page);
  await slowRoute(page, DETAIL, 2000);
  await firstRow(page).click();
  await expect(page).toHaveURL(DETAIL, WAIT);
  await expect(page.locator('html')).toHaveAttribute('data-saw-enter', 'yes', WAIT);
});

test('a second tap while the first page is loading wins', async ({ page }) => {
  await openList(page);
  await slowRoute(page, DETAIL, 3000);
  await tap(page, firstRow(page));
  await page.waitForTimeout(100);
  await tap(page, dockHome(page));
  await expect(page).toHaveURL(/\/dashboard$/, WAIT);
  await page.waitForTimeout(4000);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('back while the next page is loading stays back', async ({ page }) => {
  await page.goto('/dashboard', { timeout: 90_000 });
  await page.locator('nav a[href="/customer/orders"]').first().click();
  await expect(page).toHaveURL(/\/customer\/orders$/, WAIT);
  await expect(firstRow(page)).toBeVisible(WAIT);
  await slowRoute(page, /\/(customer\/orders|order\/track)\/[0-9a-f-]{36}$/, 3000);
  await tap(page, firstRow(page));
  await page.waitForTimeout(500);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/, WAIT);
  await page.waitForTimeout(4000);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('ordering again from a finished order goes forward', async ({ page }) => {
  await page.goto('/customer/orders/20000000-0000-4000-8000-000000000010', { timeout: 90_000 });
  await page.getByRole('button', { name: 'تکرار سفارش' }).click(WAIT);
  await expect(page).toHaveURL(/\/order(\?|$)/, WAIT);
  await expect(page.locator('html')).toHaveAttribute('data-nav', 'forward');
});
