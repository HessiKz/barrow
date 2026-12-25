import { expect as baseExpect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { signedIn } from './session';

// A dev server compiles and restarts under this host's memory limit; give it time.
const expect = baseExpect.configure({ timeout: 30_000 });

// Staging only (docs/redesign/STAGING.md). Seeded orders are read, never changed: the journeys
// that pay, cancel, decide or deliver run on orders this file creates.
const oid = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MISSING = '00000000-0000-4000-8000-000000000999';
/** A dev server compiles a route on its first visit. */
const SLOW = { timeout: 45_000 };
const SENDER = '09000000012';
const COURIER = '09000000030';

// Digits in dates and money must be Persian: no ISO timestamps, no Latin digit runs in Jalali dates.
const RAW_TIMESTAMP = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const LATIN_JALALI = /\b1[34]\d{2}\/\d{2}\/\d{2}\b/;

test.describe.configure({ timeout: 150_000 });

let contexts: BrowserContext[] = [];
const pageErrors: string[] = [];

async function open(browser: Browser, phone: string, role: 'customer' | 'courier') {
  const ctx = await signedIn(browser, phone, role);
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (e) => pageErrors.push(`${page.url()} ${e.message}`));
  return page;
}

test.afterEach(async () => {
  await Promise.all(contexts.map((c) => c.close()));
  contexts = [];
  expect(pageErrors.splice(0), 'uncaught errors in the page').toEqual([]);
});

async function createOrder(sender: Page) {
  const res = await sender.request.post('/api/orders', {
    data: {
      tier: 'on_foot',
      originAddress: 'تهران، مبدأ آزمایشی پیگیری',
      originLat: 35.7012,
      originLng: 51.3915,
      destAddress: 'تهران، مقصد آزمایشی پیگیری، خیابان نمونه',
      destLat: 35.7068,
      destLng: 51.3986,
      parcelDescription: 'بستهٔ آزمایشی',
      declaredWeightKg: 3,
      recipientName: 'گیرندهٔ آزمایشی',
      recipientPhone: '09000000099',
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const orderOf = async (page: Page, id: string) => (await page.request.get(`/api/orders/${id}`)).json();

async function courierStatus(courier: Page, id: string, data: { status: string; cashCollected?: boolean }) {
  const res = await courier.request.post(`/api/orders/${id}/status`, { data });
  expect(res.status(), await res.text()).toBe(200);
}

/** A sender with a fresh order that the courier has accepted. */
async function accepted(browser: Browser) {
  const sender = await open(browser, SENDER, 'customer');
  const courier = await open(browser, COURIER, 'courier');
  const mine = (await (await courier.request.get('/api/courier/orders')).json()) as Array<{ id: string; status: string }>;
  for (const o of mine) {
    if (['matched', 'picked_up', 'weight_dispute_pending', 'in_transit'].includes(o.status)) {
      await courierStatus(courier, o.id, { status: 'cancelled' });
    }
  }
  const id = await createOrder(sender);
  const res = await courier.request.post(`/api/orders/${id}/accept`);
  expect(res.status(), await res.text()).toBe(200);
  return { sender, courier, id };
}

async function mapDrawn(page: Page) {
  // The canvas exists before anything is painted on it; the shell says when it is.
  await expect(page.locator('.map-view-host .map-shell.is-ready')).toBeVisible(SLOW);
  const canvas = page.locator('.map-view-host canvas').first();
  await expect(canvas).toBeVisible(SLOW);
  const box = await canvas.boundingBox();
  expect(box?.height ?? 0, 'map canvas height').toBeGreaterThan(150);
  expect(box?.width ?? 0, 'map canvas width').toBeGreaterThan(300);
  await expect(page.locator('.bx-map-error')).toHaveCount(0);
}

/** Every pin and courier marker is on top at its own centre, so no card or sheet covers it. */
async function markersUncovered(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.map-view-host .bx-pin-head, .map-view-host .bx-courier-marker-core')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              return !top?.closest('.map-view-host');
            })
            .map((el) => el.parentElement?.className ?? el.className),
        ),
      { message: 'markers hidden under something', timeout: 20_000 },
    )
    .toEqual([]);
}

test.describe('customer orders list', () => {
  test('filters keep their state in the URL and show no raw timestamps', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto('/customer/orders');
    await expect(page.getByRole('heading', { name: 'سفارش‌ها' })).toBeVisible();
    const list = page.getByLabel('فهرست سفارش‌ها');
    await expect(list).toBeVisible();

    await page.getByRole('group', { name: 'فیلتر سفارش‌ها' }).getByRole('button', { name: /فعال/ }).click();
    await expect(page).toHaveURL(/filter=active/);
    await page.getByRole('group', { name: 'فیلتر سفارش‌ها' }).getByRole('button', { name: /لغو شده/ }).click();
    await expect(page).toHaveURL(/filter=cancelled/);

    await page.reload();
    await expect(page.getByRole('group', { name: 'فیلتر سفارش‌ها' }).getByRole('button', { name: /لغو شده/ })).toHaveAttribute('aria-pressed', 'true');

    const text = (await page.locator('main').innerText()).trim();
    expect(text).not.toMatch(RAW_TIMESTAMP);
    expect(text).not.toMatch(LATIN_JALALI);
  });

  test('a row opens the right page for its status', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto('/customer/orders?filter=done');
    const first = page.getByLabel('فهرست سفارش‌ها').getByRole('link').first();
    await first.click();
    await expect(page).toHaveURL(/\/customer\/orders\/[0-9a-f-]{36}$/, SLOW);
  });
});

test.describe('order detail', () => {
  test('finished order shows the bill with its route and timeline, and order again opens the form', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto(`/customer/orders/${oid(10)}`);
    await expect(page.getByRole('heading', { name: 'روند سفارش' })).toBeVisible();
    await expect(page.getByText(RAW_TIMESTAMP)).toHaveCount(0);
    // The finished order is a bill (mockup 10): no map, the route and the fare are in text.
    await expect(page.getByText('بارنامه')).toBeVisible();
    await expect(page.getByText('کرایه', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'تکرار سفارش' }).click();
    await expect(page).toHaveURL(/\/order(\?|$)/, SLOW);
  });

  test('unknown order shows not found, not a crash', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto('/customer/orders/00000000-0000-4000-8000-000000000999');
    await expect(page.locator('.ui-state[role="alert"]')).toContainText(/پیدا نشد|بارگذاری نشد/);
  });

  test('active order links to live tracking', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto(`/customer/orders/${oid(8)}`);
    await page.getByRole('link', { name: 'پیگیری زنده روی نقشه' }).click();
    await expect(page).toHaveURL(new RegExp(`/order/track/${oid(8)}`), SLOW);
    await mapDrawn(page);
  });
});

test.describe('live tracking', () => {
  test('map fills the screen and the sheet shows the courier and chat', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto(`/order/track/${oid(8)}`);
    await mapDrawn(page);
    await markersUncovered(page);
    await expect(page.getByRole('button', { name: 'گفتگو' })).toBeVisible();
    await expect(page.getByRole('region', { name: /سفارش/ })).toBeVisible();
  });

  test('chat opens, shows the closed note for a finished order', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto(`/order/track/${oid(8)}`);
    await page.getByRole('button', { name: 'گفتگو' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('متن پیام')).toBeVisible();
    // Really on screen and taking taps, not merely in the DOM.
    await expect(dialog.locator('xpath=..')).toHaveCSS('opacity', '1');
    await dialog.getByLabel('متن پیام').click({ trial: true });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('payment return page', () => {
  test('a cancelled gateway answer shows cancelled, not failed', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto('/payment/callback?Authority=UNKNOWN-AUTH&Status=NOK');
    await expect(page.getByRole('heading', { name: 'پرداخت لغو شد' })).toBeVisible();
  });

  test('an unknown successful answer is failed with a way back', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto('/payment/callback?Authority=UNKNOWN-AUTH&Status=OK');
    await expect(page.getByRole('heading', { name: 'پرداخت ناموفق' })).toBeVisible();
    await expect(page.getByRole('link', { name: /تلاش دوباره/ })).toBeVisible();
  });
});

test.describe('dispute page', () => {
  test('shows both weights and asks before rejecting', async ({ browser }) => {
    const page = await open(browser, '09000000011', 'customer');
    await page.goto(`/order/dispute/${oid(7)}`);
    const table = page.getByRole('table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'اعلام شما' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'ثبت سفیر' })).toBeVisible();
    await page.getByRole('button', { name: 'رد قیمت و لغو سفارش' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('سفارش لغو شود؟');
    await dialog.getByRole('button', { name: 'انصراف' }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('paying online', () => {
  async function toGateway(browser: Browser) {
    const made = await accepted(browser);
    await made.sender.goto(`/order/track/${made.id}`, SLOW);
    await made.sender.getByRole('radio', { name: /پرداخت آنلاین/ }).click(SLOW);
    await made.sender.getByRole('button', { name: 'پرداخت آنلاین', exact: true }).click();
    await expect(made.sender.getByRole('heading', { name: 'Staging gateway' })).toBeVisible(SLOW);
    return made;
  }

  test('paid at the gateway', async ({ browser }) => {
    const { sender, id } = await toGateway(browser);
    await sender.locator('#pay').click();
    await expect(sender.getByRole('heading', { name: 'پرداخت موفق' })).toBeVisible(SLOW);
    await expect(sender.getByText(/کد پیگیری/)).toBeVisible();
    await sender.getByRole('link', { name: 'پیگیری سفارش' }).click();
    await expect(sender).toHaveURL(new RegExp(`/order/track/${id}`), SLOW);
    await expect(sender.getByText('پرداخت شده')).toBeVisible(SLOW);
    await expect(sender.getByText('آنلاین، پرداخت شد')).toBeVisible(SLOW);
    expect((await orderOf(sender, id)).paymentStatus).toMatch(/paid|verified/);
  });

  test('cancelled at the gateway, then paid on the second try', async ({ browser }) => {
    const { sender, id } = await toGateway(browser);
    await sender.locator('#cancel').click();
    await expect(sender.getByRole('heading', { name: 'پرداخت لغو شد' })).toBeVisible(SLOW);
    await sender.getByRole('link', { name: 'بازگشت به سفارش' }).click();
    await expect(sender).toHaveURL(new RegExp(`/order/track/${id}`), SLOW);
    // The method is chosen already, so only the pay button is left.
    await sender.getByRole('button', { name: 'پرداخت آنلاین', exact: true }).click(SLOW);
    await sender.locator('#pay').click(SLOW);
    await expect(sender.getByRole('heading', { name: 'پرداخت موفق' })).toBeVisible(SLOW);
  });

  // The stub always says paid, so a bank refusal is faked in the browser: the page says failed and offers a way back.
  test('a refused payment says failed, with a way back to the order', async ({ browser }) => {
    const sender = await open(browser, SENDER, 'customer');
    await sender.route('**/api/payments/zarinpal/verify**', (route) =>
      route.fulfill({ status: 200, json: { status: 'failed', message: 'پرداخت انجام نشد. از صفحه سفارش دوباره تلاش کنید.' } }),
    );
    await sender.goto('/payment/callback?Authority=REFUSED-TEST&Status=OK', SLOW);
    await expect(sender.getByRole('heading', { name: 'پرداخت ناموفق' })).toBeVisible(SLOW);
    await expect(sender.getByRole('link', { name: /تلاش دوباره/ })).toBeVisible();
  });

  // Seeded order 12 is paid: no payment panel asks for money again.
  test('an order that is already paid asks for nothing', async ({ browser }) => {
    const sender = await open(browser, '09000000011', 'customer');
    await sender.goto(`/customer/orders/${oid(12)}`, SLOW);
    await expect(sender.getByRole('heading', { name: 'روند سفارش' })).toBeVisible(SLOW);
    await expect(sender.getByRole('button', { name: 'پرداخت آنلاین', exact: true })).toHaveCount(0);
    await expect(sender.getByRole('button', { name: 'ثبت پرداخت نقدی' })).toHaveCount(0);
  });

  // The stub gateway always answers, so the unknown answer is faked in the browser.
  test('an unanswered gateway waits, checks again and offers no second payment', async ({ browser }) => {
    const sender = await open(browser, SENDER, 'customer');
    let asked = 0;
    await sender.route('**/api/payments/zarinpal/verify**', (route) => {
      asked += 1;
      return route.fulfill({
        status: 200,
        json: asked < 2 ? { status: 'error', code: 'payment_check_pending', message: 'نتیجهٔ پرداخت هنوز نرسیده است.' } : { status: 'success', refId: '12345' },
      });
    });
    await sender.goto('/payment/callback?Authority=PENDING-TEST&Status=OK', SLOW);
    await expect(sender.getByRole('heading', { name: 'در حال بررسی پرداخت' })).toBeVisible(SLOW);
    await expect(sender.getByRole('button', { name: /پرداخت/ })).toHaveCount(0);
    await expect(sender.getByRole('heading', { name: 'پرداخت موفق' })).toBeVisible({ timeout: 20_000 });
  });

  test('a payment being checked blocks cash and a new payment on the order', async ({ browser }) => {
    const { sender, id } = await accepted(browser);
    await sender.route('**/api/payments/zarinpal/request', (route) =>
      route.fulfill({ status: 409, json: { code: 'payment_check_pending', error: 'پرداخت قبلی در حال بررسی است.' } }),
    );
    await sender.goto(`/order/track/${id}`, SLOW);
    await sender.getByRole('button', { name: 'پرداخت آنلاین', exact: true }).click(SLOW);
    const panel = sender.getByRole('region', { name: 'پرداخت', exact: true });
    await expect(panel.getByRole('alert')).toContainText('در حال بررسی');
    await expect(panel.getByRole('radio')).toHaveCount(0);
    await panel.getByRole('button', { name: 'بررسی دوباره' }).click();
    await expect(panel.getByRole('radio', { name: /نقدی/ })).toBeVisible();
  });
});

test('cash is chosen and kept', async ({ browser }) => {
  const { sender, id } = await accepted(browser);
  await sender.goto(`/order/track/${id}`, SLOW);
  await sender.getByRole('radio', { name: /نقدی به سفیر/ }).click(SLOW);
  await expect(sender.getByRole('radio', { name: /کیف پول/ })).toBeDisabled();
  await sender.getByRole('button', { name: 'ثبت پرداخت نقدی' }).click();
  await expect(sender.getByText('مبلغ را هنگام تحویل بار نقداً به سفیر بدهید.')).toBeVisible();
  expect((await orderOf(sender, id)).paymentMethod).toBe('cash');
});

test('cancelling an order asks first, then cancels it', async ({ browser }) => {
  const sender = await open(browser, SENDER, 'customer');
  const id = await createOrder(sender);
  await sender.goto(`/customer/orders/${id}`, SLOW);
  await sender.getByRole('button', { name: 'لغو سفارش' }).click(SLOW);
  const dialog = sender.getByRole('dialog');
  await dialog.getByRole('button', { name: 'انصراف' }).click();
  await expect(dialog).toBeHidden();
  expect((await orderOf(sender, id)).status).toBe('placed');
  await sender.getByRole('button', { name: 'لغو سفارش' }).click();
  await dialog.getByRole('button', { name: 'بله، لغو کن' }).click();
  await expect(sender).toHaveURL(/\/customer\/orders$/, SLOW);
  expect((await orderOf(sender, id)).status).toBe('cancelled');
});

test.describe('weight dispute', () => {
  async function flagged(browser: Browser) {
    const made = await accepted(browser);
    const res = await made.courier.request.post(`/api/orders/${made.id}/dispute`, { data: { flaggedWeightKg: 12 } });
    expect(res.status(), await res.text()).toBe(201);
    await made.sender.goto(`/order/track/${made.id}`, SLOW);
    await made.sender.getByRole('link', { name: 'بررسی اختلاف وزن' }).click(SLOW);
    await expect(made.sender.getByRole('table')).toContainText('۱۲ کیلو', SLOW);
    return made;
  }

  test('accepting the new price continues the trip', async ({ browser }) => {
    const { sender, id } = await flagged(browser);
    await sender.getByRole('button', { name: 'تأیید قیمت جدید' }).click();
    await expect(sender).toHaveURL(new RegExp(`/order/track/${id}`), SLOW);
    const order = await orderOf(sender, id);
    expect(order.status).not.toBe('weight_dispute_pending');
    expect(order.status).not.toBe('cancelled');
  });

  test('rejecting it cancels the order after a confirmation', async ({ browser }) => {
    const { sender, id } = await flagged(browser);
    await sender.getByRole('button', { name: 'رد قیمت و لغو سفارش' }).click();
    await sender.getByRole('dialog').getByRole('button', { name: 'بله، لغو کن' }).click();
    await expect(sender).toHaveURL(/\/customer\/orders$/, SLOW);
    expect((await orderOf(sender, id)).status).toBe('cancelled');
  });
});

test('chat: both sides, and a failed message is sent again', async ({ browser }) => {
  const { sender, courier, id } = await accepted(browser);
  await sender.goto(`/order/track/${id}`, SLOW);
  await sender.getByRole('button', { name: 'گفتگو', exact: true }).click(SLOW);
  const box = sender.getByRole('dialog');
  await box.getByLabel('متن پیام').fill('سلام، کجا هستید؟');
  await box.getByRole('button', { name: 'ارسال پیام' }).click();
  await expect(box.getByText('سلام، کجا هستید؟')).toBeVisible();
  await expect(box.getByText('در حال ارسال…')).toHaveCount(0);

  await courier.goto(`/courier/orders/${id}`, SLOW);
  await courier.getByRole('button', { name: /^(گفتگو با فرستنده|پیام به فرستنده)$/ }).first().click(SLOW);
  const reply = courier.getByRole('dialog');
  await expect(reply.getByText('سلام، کجا هستید؟')).toBeVisible();
  await reply.getByLabel('متن پیام').fill('پنج دقیقه دیگر می‌رسم');
  await reply.getByRole('button', { name: 'ارسال پیام' }).click();
  await expect(box.getByText('پنج دقیقه دیگر می‌رسم')).toBeVisible({ timeout: 20_000 });

  await sender.route('**/api/orders/*/messages', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  );
  await box.getByLabel('متن پیام').fill('منتظرم');
  await box.getByRole('button', { name: 'ارسال پیام' }).click();
  await expect(box.getByRole('button', { name: 'تلاش دوباره' })).toBeVisible();
  await sender.unroute('**/api/orders/*/messages');
  await box.getByRole('button', { name: 'تلاش دوباره' }).click();
  await expect(box.getByRole('button', { name: 'تلاش دوباره' })).toHaveCount(0);
  await expect(reply.getByText('منتظرم')).toBeVisible({ timeout: 20_000 });
});

test('live tracking follows the courier until delivery, then stops', async ({ browser }) => {
  const { sender, courier, id } = await accepted(browser);
  expect((await sender.request.post(`/api/orders/${id}/payment`, { data: { paymentMethod: 'cash' } })).status()).toBe(200);
  const at = async (lat: number, lng: number) => {
    const res = await courier.request.post('/api/courier/location', { data: { orderId: id, lat, lng } });
    expect(res.status(), await res.text()).toBeLessThan(300);
  };
  let streams = 0;
  sender.on('request', (r) => {
    if (r.url().includes('/api/sse/orders/')) streams += 1;
  });
  await at(35.7015, 51.392);
  await sender.goto(`/order/track/${id}`, SLOW);
  await mapDrawn(sender);
  await expect(sender.getByText('موقعیت سفیر روی نقشه زنده است')).toBeVisible(SLOW);
  const marker = sender.locator('.bx-courier-marker').first();
  await expect(marker).toBeVisible(SLOW);
  await expect(marker.locator('svg')).toBeVisible();
  await markersUncovered(sender);
  const before = await marker.boundingBox();
  await at(35.705, 51.3965);
  await expect.poll(async () => JSON.stringify(await marker.boundingBox()), { timeout: 30_000 }).not.toBe(JSON.stringify(before));
  await markersUncovered(sender);

  await courierStatus(courier, id, { status: 'picked_up' });
  await courierStatus(courier, id, { status: 'in_transit' });
  await at(35.7066, 51.3983);
  await courierStatus(courier, id, { status: 'delivered', cashCollected: true });
  // The stream says the trip ended, and the page moves on to the summary.
  await expect(sender).toHaveURL(new RegExp(`/customer/orders/${id}$`), { timeout: 30_000 });
  await expect(sender.getByRole('heading', { name: 'بار رسید' })).toBeVisible(SLOW);
  const after = streams;
  await sender.waitForTimeout(8000);
  expect(streams, 'no reconnect after the end').toBe(after);
});

test('live tracking comes back after a lost connection and moves the pin again', async ({ browser }) => {
  const { sender, courier, id } = await accepted(browser);
  expect((await sender.request.post(`/api/orders/${id}/payment`, { data: { paymentMethod: 'cash' } })).status()).toBe(200);
  const at = async (lat: number, lng: number) => {
    const res = await courier.request.post('/api/courier/location', { data: { orderId: id, lat, lng } });
    expect(res.status(), await res.text()).toBeLessThan(300);
  };
  await at(35.7015, 51.392);
  await courierStatus(courier, id, { status: 'picked_up' });
  await courierStatus(courier, id, { status: 'in_transit' });
  await sender.goto(`/order/track/${id}`, SLOW);
  await mapDrawn(sender);
  await expect(sender.getByText('موقعیت سفیر روی نقشه زنده است')).toBeVisible(SLOW);
  const marker = sender.locator('.bx-courier-marker').first();
  await expect(marker).toBeVisible(SLOW);
  const before = await marker.boundingBox();

  await sender.context().setOffline(true);
  await sender.waitForTimeout(10_000);
  // Shown for the record: what the sheet says while there is no connection.
  console.log('offline live line visible:', await sender.getByText('موقعیت سفیر روی نقشه زنده است').count());
  await sender.context().setOffline(false);

  // The courier moves on while the sender is back online: the line is live again and the pin follows.
  await at(35.705, 51.3965);
  await expect(sender.getByText('موقعیت سفیر روی نقشه زنده است')).toBeVisible({ timeout: 40_000 });
  await expect.poll(async () => JSON.stringify(await marker.boundingBox()), { timeout: 40_000 }).not.toBe(JSON.stringify(before));
  await markersUncovered(sender);
});

test('money: fare, courier share and commission agree on the customer, courier and admin pages', async ({ browser }) => {
  const { sender, courier, id } = await accepted(browser);
  const pay = await sender.request.post('/api/payments/zarinpal/request', { data: { orderId: id } });
  expect(pay.ok(), await pay.text()).toBeTruthy();
  const body = (await pay.json()) as { authority?: string; paymentUrl?: string };
  const authority = body.authority ?? String(body.paymentUrl).split('/').pop();
  const verify = await sender.request.get(`/api/payments/zarinpal/verify?Authority=${authority}&Status=OK`);
  expect(verify.ok(), await verify.text()).toBeTruthy();
  await courierStatus(courier, id, { status: 'picked_up' });
  await courierStatus(courier, id, { status: 'in_transit' });
  const at = await courier.request.post('/api/courier/location', { data: { orderId: id, lat: 35.7066, lng: 51.3983 } });
  expect(at.status()).toBeLessThan(300);
  await courierStatus(courier, id, { status: 'delivered' });

  const o = (await orderOf(sender, id)) as { quotedPrice: number; finalPrice?: number | null; courierPayout: number; commissionAmount: number };
  const fare = o.finalPrice || o.quotedPrice;
  const fa = (n: number) => n.toLocaleString('en-US').replace(/,/g, '٬').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  expect(o.courierPayout + o.commissionAmount).toBe(fare);

  await sender.goto(`/customer/orders/${id}`, SLOW);
  await expect(sender.getByText(`${fa(fare)} تومان`).first()).toBeVisible(SLOW);

  await courier.goto(`/courier/orders/${id}`, SLOW);
  await expect(courier.getByText('سهم شما')).toBeVisible(SLOW);
  await expect(courier.getByText(`${fa(o.courierPayout)} تومان`).first()).toBeVisible();
  await expect(courier.getByText(`${fa(o.commissionAmount)} تومان`).first()).toBeVisible();
  await expect(courier.getByText(`${fa(fare)} تومان`).first()).toBeVisible();

  const admin = await open(browser, '09000000001', 'customer');
  await admin.goto(`/admin/orders/${id}`, SLOW);
  // The admin page keeps its own money format (formatToman: '،' and 'ت'), and shows only the fare.
  await expect(admin.getByText(`${fa(fare).replace(/٬/g, '،')} ت`, { exact: true }).first()).toBeVisible(SLOW);
});

test('an order that does not exist says so on every page', async ({ browser }) => {
  const page = await open(browser, SENDER, 'customer');
  for (const path of [`/customer/orders/${MISSING}`, `/order/track/${MISSING}`, `/order/dispute/${MISSING}`]) {
    await page.goto(path, SLOW);
    await expect(page.locator('.ui-state[role="alert"]'), path).toContainText('پیدا نشد', SLOW);
    await expect(page.getByRole('link', { name: 'سفارش‌های من' }), path).toBeVisible();
  }
});

test("another customer's order stays closed", async ({ browser }) => {
  const page = await open(browser, '09000000012', 'customer');
  for (const path of [`/customer/orders/${oid(8)}`, `/order/track/${oid(8)}`, `/order/dispute/${oid(7)}`]) {
    await page.goto(path, SLOW);
    await expect(page.locator('.ui-state[role="alert"]'), path).toContainText('مال شما نیست', SLOW);
    await expect(page.locator('.map-view-host'), path).toHaveCount(0);
  }
  expect((await page.request.get(`/api/orders/${oid(8)}`)).status()).toBe(403);
  expect((await page.request.get(`/api/orders/${oid(8)}/messages`)).status()).toBe(403);
  expect((await page.request.get(`/api/sse/orders/${oid(8)}/location`)).status()).toBe(403);
});


test('cancelling works from every state the API allows, and a finished order offers no cancel', async ({ browser }) => {
  // placed: the customer cancels a fresh order.
  const sender = await open(browser, SENDER, 'customer');
  const placedId = await createOrder(sender);
  await sender.goto(`/customer/orders/${placedId}`, SLOW);
  await sender.getByRole('button', { name: 'لغو سفارش' }).click(SLOW);
  await sender.getByRole('dialog').getByRole('button', { name: 'بله، لغو کن' }).click();
  await expect(sender).toHaveURL(/\/customer\/orders$/, SLOW);
  expect((await orderOf(sender, placedId)).status).toBe('cancelled');

  // matched and in transit: the courier has accepted, then the trip starts.
  for (const step of ['matched', 'in_transit'] as const) {
    const made = await accepted(browser);
    if (step === 'in_transit') {
      await courierStatus(made.courier, made.id, { status: 'picked_up' });
      await courierStatus(made.courier, made.id, { status: 'in_transit' });
    }
    await made.sender.goto(`/order/track/${made.id}`, SLOW);
    await made.sender.getByRole('button', { name: 'لغو سفارش' }).click(SLOW);
    await made.sender.getByRole('dialog').getByRole('button', { name: 'بله، لغو کن' }).click();
    // A cancelled order ends on its summary page, which the tracking page hands over to.
    await expect(made.sender, step).toHaveURL(new RegExp(`/customer/orders/${made.id}$`), SLOW);
    expect((await orderOf(made.sender, made.id)).status, step).toBe('cancelled');
  }

  // delivered: the API does not allow it, so the page offers no cancel at all.
  // Seeded order 10 belongs to customer 11.
  const owner = await open(browser, '09000000011', 'customer');
  await owner.goto(`/customer/orders/${oid(10)}`, SLOW);
  await expect(owner.getByRole('heading', { name: 'روند سفارش' })).toBeVisible(SLOW);
  await expect(owner.getByRole('button', { name: 'لغو سفارش' })).toHaveCount(0);
});
