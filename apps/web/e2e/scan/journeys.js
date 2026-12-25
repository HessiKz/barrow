// Click through the main journeys on staging and record what actually happens.
// This CHANGES DATA: run scripts/staging/reset-seed.sh before and after.
//   node journeys.js [filter-regex]
// Address search is stubbed in the browser (the baseline geocoder cannot be used
// from staging), so these runs say nothing about the real geocoder.
const fs = require('fs');
const path = require('path');
const { launch, OUT, uid, oid, tid, openPage, settle, shot } = require('./lib');

const filter = new RegExp(process.argv[2] || '.');
const results = [];
let browser;
const open = new Map();

async function as(role) {
  if (!open.has(role)) {
    const o = await openPage(browser, role, role === 'admin' ? 'desktop' : 'mobile');
    await o.ctx.route('**/api/maps/search**', (r) => r.fulfill({
      json: { results: [{ label: 'برج آزادی (آزمایشی)', address: 'تهران', lat: 35.7008, lng: 51.3911 }] },
    }));
    // Software-rendered maps in other tabs make pages slow.
    o.page.setDefaultTimeout(30000);
    open.set(role, o);
  }
  return open.get(role);
}

/** One step: act, screenshot, then note what the server says. */
async function step(journey, role, name, fn) {
  const { page, log } = await as(role);
  const before = log.http.length;
  const rec = { journey, role, name, ok: true };
  try {
    const note = await fn(page);
    if (note !== undefined) rec.note = note;
  } catch (e) {
    rec.ok = false;
    rec.note = e.message.split('\n')[0].slice(0, 200);
    if (process.env.JOURNEY_DEBUG) console.log(e.message.slice(0, 1500));
  }
  await page.waitForTimeout(700);
  rec.url = page.url().replace(/^http:\/\/localhost:13000/, '');
  rec.http = log.http.slice(before);
  rec.dialogs = log.dialogs.splice(0);
  await shot(page, `journey-${journey}`, `${String(results.length).padStart(2, '0')}-${name}`, false).catch(() => {});
  results.push(rec);
  console.log(`${rec.ok ? 'ok  ' : 'FAIL'} ${journey}/${name} ${rec.url} ${rec.note ? JSON.stringify(rec.note).slice(0, 220) : ''} ${rec.http.join(' | ')}`);
  return rec.ok;
}

const go = async (page, url) => { await page.goto(url); await settle(page, 1200); };
const click = (page, text) => page.locator(`button:has-text("${text}"), a:has-text("${text}")`).first().click();
const api = async (page, url) => (await page.request.get(url)).json();
const orderState = async (page, id) => {
  const o = await api(page, `/api/orders/${id}`);
  return { status: o.status, method: o.paymentMethod, payment: o.paymentStatus, price: o.finalPrice || o.quotedPrice };
};
async function hold(page, text) {
  const b = page.locator(`button:has-text("${text}")`).first();
  await b.scrollIntoViewIfNeeded();
  const box = await b.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2600);
  await page.mouse.up();
  await page.waitForTimeout(1200);
}

const journeys = {
  async order() {
    const J = 'order';
    let orderId;
    await step(J, 'customer2', 'origin', async (p) => { await go(p, '/order'); await p.locator('.order-cta').click(); });
    await step(J, 'customer2', 'destination-search', async (p) => {
      await p.locator('[aria-label="جستجوی مقصد"]').click();
      await p.locator('.bx-psearch input').fill('آزادی');
      await p.locator('.bx-psearch-item').first().click();
      await p.waitForTimeout(800);
      await p.locator('.order-cta').click();
    });
    await step(J, 'customer2', 'service', async (p) => {
      await p.locator('[role=option]').last().click();
      const price = await p.locator('.order-cta-price').innerText();
      await p.locator('.order-cta').click();
      await settle(p, 800);
      return { price };
    });
    await step(J, 'customer2', 'details-submit', async (p) => {
      await p.fill('#parcel-desc', 'بستهٔ آزمایشی سفر');
      await p.fill('#recipient-name', 'گیرنده آزمایشی');
      await p.fill('#recipient-phone', '09000000090');
      await p.fill('#parcel-weight', '3');
      const [res] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith('/api/orders') && r.request().method() === 'POST'),
        click(p, 'ثبت سفارش'),
      ]);
      const body = await res.json();
      orderId = body.id;
      await settle(p, 1500);
      return { status: res.status(), price: body.quotedPrice, tier: body.tier, meters: body.walkingDistanceM, error: body.error };
    });
    if (!orderId) return;
    await step(J, 'customer2', 'pay-before-match', async (p) => { await go(p, `/order/track/${orderId}`); return orderState(p, orderId); });

    const courier = { on_foot: 'courier-empty', two_wheel: 'courier-bike', hand_cart: 'courier-cart', four_wheel: 'courier' };
    const tier = (await api((await as('customer2')).page, `/api/orders/${orderId}`)).tier;
    const c = courier[tier];
    await step(J, c, 'radar-accept', async (p) => {
      await go(p, '/courier/radar');
      const online = p.locator('button:has-text("آنلاین شو")');
      if (await online.count()) await online.first().click();
      await p.waitForTimeout(2000);
      // The radar shows one order at a time; page to the newest synthetic one.
      for (let i = 0; i < 6; i++) {
        if ((await p.locator('body').innerText()).includes('بستهٔ آزمایشی سفر')) break;
        const next = p.locator('[aria-label="سفارش بعدی"]');
        if (!(await next.count()) || (await next.isDisabled())) break;
        await next.click();
      }
      await click(p, 'قبول سفارش');
      await settle(p, 1500);
      return orderState(p, orderId);
    });
    await step(J, 'customer2', 'pay-online', async (p) => {
      await go(p, `/order/track/${orderId}`);
      // The page leaves for the gateway at once, so read the reply on the way through.
      let body;
      await p.route('**/api/payments/zarinpal/request', async (route) => {
        const res = await route.fetch();
        body = await res.json();
        await route.fulfill({ response: res });
      });
      await click(p, 'پرداخت آنلاین');
      await p.waitForTimeout(2500);
      await p.unroute('**/api/payments/zarinpal/request');
      const authority = body.authority || String(body.paymentUrl || '').split('/').pop();
      await p.waitForTimeout(1500);
      await go(p, `/payment/callback?Authority=${authority}&Status=OK`);
      await p.waitForTimeout(1500);
      return { gateway: body.paymentUrl?.slice(0, 40), error: body.error, ...(await orderState(p, orderId)) };
    });
    await step(J, c, 'pick-up', async (p) => { await go(p, `/courier/orders/${orderId}`); await hold(p, 'تحویل گرفتم'); return orderState(p, orderId); });
    await step(J, c, 'report-weight', async (p) => {
      await go(p, `/courier/orders/${orderId}/dispute`);
      await p.locator('input.bx-auth-input').first().fill('12');
      await p.locator('.bx-page button, button.bx-btn').last().click();
      await settle(p, 1200);
      return orderState(p, orderId);
    });
    await step(J, 'customer2', 'accept-new-price', async (p) => {
      await go(p, `/order/dispute/${orderId}`);
      await p.locator('button.bx-btn:not(.bx-btn-ghost)').first().click();
      await settle(p, 1500);
      return orderState(p, orderId);
    });
    await step(J, c, 'start-transit', async (p) => { await go(p, `/courier/orders/${orderId}`); await hold(p, 'حرکت به مقصد'); return orderState(p, orderId); });
    await step(J, c, 'chat', async (p) => {
      await click(p, 'گفتگو');
      await p.locator('.bx-chatpop-card input, .bx-chatpop-card textarea').first().fill('پیام آزمایشی سفیر');
      await p.keyboard.press('Enter');
      await p.waitForTimeout(1500);
      const data = await api(p, `/api/orders/${orderId}/messages`);
      return { messages: (data.messages || data.items || data).length };
    });
    await step(J, c, 'deliver', async (p) => {
      await go(p, `/courier/orders/${orderId}/deliver`);
      await click(p, 'تأیید تحویل و پایان');
      await settle(p, 1500);
      return orderState(p, orderId);
    });
    await step(J, 'customer2', 'after-delivery', async (p) => { await go(p, `/order/track/${orderId}`); return orderState(p, orderId); });
    await step(J, c, 'earnings', async (p) => { await go(p, '/courier/earnings'); return api(p, '/api/wallet'); });
  },

  async cash() {
    const J = 'cash-wallet-cancel';
    await step(J, 'customer', 'wallet-pay-offered', async (p) => {
      await go(p, `/order/track/${oid(5)}`);
      return { walletButtons: await p.locator('button:has-text("کیف پول")').count() };
    });
    await step(J, 'customer', 'choose-cash', async (p) => { await click(p, 'نقدی'); await settle(p, 1200); return orderState(p, oid(5)); });
    await step(J, 'customer', 'cancel-placed-order', async (p) => {
      await go(p, `/order/track/${oid(1)}`);
      await click(p, 'لغو');
      await p.waitForTimeout(600);
      await p.locator('.bx-sheet button').filter({ hasText: 'لغو' }).first().click();
      await settle(p, 1200);
      return orderState(p, oid(1));
    });
  },

  async register() {
    const J = 'courier-registration';
    const R = 'courier-none';
    await step(J, R, 'identity', async (p) => {
      await go(p, '/courier/register/kyc');
      await p.fill('#c-name', 'سفیر تازه آزمایشی');
      await p.locator('#c-birth, #c-birth button').first().click();
      await p.waitForTimeout(600);
      await click(p, 'تایید تاریخ تولد');
      await p.fill('#c-nid', '0499370899');
      await p.locator('.bx-reg-tier').last().click();
      await click(p, 'ادامه');
      await settle(p, 1500);
      return { error: await p.locator('.bx-auth-error').allInnerTexts() };
    });
    const capture = async (p, opener, shots) => {
      await click(p, opener);
      for (let i = 0; i < shots; i++) {
        await p.waitForTimeout(1500);
        await p.locator('.bx-cam-shutter').click();
        await p.waitForTimeout(800);
        await p.locator('.bx-cam-btn.primary').click();
      }
      await p.waitForTimeout(3000);
    };
    await step(J, R, 'selfie', async (p) => { await capture(p, 'باز کردن دوربین دایره‌ای', 1); });
    await step(J, R, 'id-documents', async (p) => { await capture(p, 'شروع اسکن سه‌مرحله‌ای', 3); });
    await step(J, R, 'liveness-video', async (p) => {
      await click(p, 'شروع ضبط مربعی');
      await p.waitForTimeout(1500);
      await p.locator('.bx-cam-shutter').click();
      await p.waitForTimeout(12000);
      await p.locator('.bx-cam-shutter.is-rec').click();
      await p.waitForTimeout(1500);
      await p.locator('.bx-cam-btn.primary').click();
      await p.waitForTimeout(5000);
    });
    await step(J, R, 'vehicle-photo', async (p) => {
      if (await p.locator('button:has-text("ثبت عکس وسیله")').count()) await capture(p, 'ثبت عکس وسیله', 1);
      return { meters: await p.locator('.bx-slot').allInnerTexts().then((t) => t.map((x) => x.split('\n').slice(-1)[0])) };
    });
    await step(J, R, 'terms-submit', async (p) => {
      await click(p, 'ادامه');
      await settle(p, 1500);
      await p.locator('.bx-reg-check input').check();
      await p.locator('.bx-auth-cta:visible').last().click();
      await settle(p, 2000);
      const prof = await api(p, '/api/courier/profile');
      return { kyc: prof.kycStatus, complete: prof.registrationComplete, error: await p.locator('.bx-auth-error').allInnerTexts() };
    });
  },

  async kyc() {
    const J = 'admin-kyc';
    const pick = async (p, name) => { await go(p, '/admin/kyc'); await p.getByText(name).first().click(); await p.waitForTimeout(1500); };
    const status = async (p, n) => (await api(p, `/api/admin/couriers/${uid(n)}`)).kycStatus;
    await step(J, 'admin', 'open-pending', async (p) => {
      await pick(p, 'کاوه در انتظار');
      return { brokenImages: await p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).length) };
    });
    await step(J, 'admin', 'approve', async (p) => { await click(p, 'تایید احراز هویت'); await settle(p, 1500); return { kyc: await status(p, 25) }; });
    await step(J, 'admin', 'reject', async (p) => {
      await pick(p, 'نوجوان در انتظار');
      await p.waitForTimeout(1000);
      await p.locator('button.kyc-btn.danger').first().click();
      await p.locator('.kyc-dialog textarea, .kyc-dialog input').first().fill('مدارک ناخواناست');
      await click(p, 'ثبت رد شدن');
      await settle(p, 1500);
      return { kyc: await status(p, 29) };
    });
  },

  async admin() {
    const J = 'admin-config';
    await step(J, 'admin', 'pricing-save', async (p) => {
      await go(p, '/admin/pricing');
      const input = p.locator('input[type=number]').first();
      const before = await input.inputValue();
      await input.fill(String(Number(before) + 1000));
      await click(p, 'ذخیره');
      await settle(p, 1500);
      await go(p, '/admin/pricing');
      return { before, after: await p.locator('input[type=number]').first().inputValue() };
    });
    await step(J, 'admin', 'commission-save', async (p) => {
      await go(p, '/admin/commissions');
      await p.locator('input[type=number]').first().fill('18');
      await click(p, 'ذخیره');
      await settle(p, 1500);
    });
    await step(J, 'admin', 'settings-save', async (p) => {
      await go(p, '/admin/settings');
      await click(p, 'ویرایش');
      await p.locator('input.input').first().fill('1');
      await p.locator('button.btn-primary').first().click();
      await settle(p, 1200);
      return { note: 'max_order_distance_km set to 1; see order-over-limit' };
    });
    await step(J, 'customer', 'order-over-limit', async (p) => {
      const res = await p.request.post('/api/orders', {
        data: { tier: 'on_foot', originAddress: 'الف', originLat: 35.70, originLng: 51.39, destAddress: 'ب', destLat: 35.80, destLng: 51.50, parcelDescription: 'آزمایش محدودیت', declaredWeightKg: 1, recipientName: 'گیرنده', recipientPhone: '09000000090' },
      });
      return { status: res.status(), note: 'about 15 km with limit 1 km' };
    });
    await step(J, 'admin', 'broadcast', async (p) => {
      await go(p, '/admin/notifications');
      await p.locator('input.input').first().fill('اعلان آزمایشی سفر');
      await p.locator('textarea').first().fill('متن آزمایشی');
      await click(p, 'ارسال');
      await settle(p, 1500);
    });
    await step(J, 'customer', 'broadcast-received', async (p) => {
      await go(p, '/customer/notifications');
      return { shown: (await p.locator('body').innerText()).includes('اعلان آزمایشی سفر') };
    });
    await step(J, 'admin', 'publish-terms', async (p) => {
      await go(p, '/admin/terms');
      await p.locator('input.input').first().fill('2.0');
      await p.locator('textarea').first().fill('قوانین نسخهٔ دوم آزمایشی');
      await click(p, 'انتشار');
      await settle(p, 1500);
    });
    await step(J, 'customer', 'new-terms-visible', async (p) => {
      await go(p, '/customer/terms');
      return { shown: (await p.locator('body').innerText()).includes('نسخهٔ دوم') };
    });
    await step(J, 'admin', 'cancel-order', async (p) => {
      await go(p, `/admin/orders/${oid(2)}`);
      await p.locator('button.danger').first().click();
      await settle(p, 1500);
      return { ...(await orderState(p, oid(2))), confirmAsked: false };
    });
    await step(J, 'admin', 'deactivate-user', async (p) => {
      await go(p, '/admin/users');
      const row = p.locator('tr', { hasText: '09000000012' }).or(p.locator('tr', { hasText: '۰۹۰۰۰۰۰۰۰۱۲' })).first();
      await row.locator('button').first().click();
      await settle(p, 1200);
      return { row: (await row.innerText()).replace(/\s+/g, ' ') };
    });
    await step(J, 'customer2', 'deactivated-user-still-in', async (p) => ({
      me: (await p.request.get('/api/auth/me')).status(), orders: (await p.request.get('/api/orders')).status(),
      note: 'existing session after deactivation',
    }));
  },

  async tickets() {
    const J = 'tickets-payout';
    let ticketId;
    await step(J, 'customer', 'new-ticket', async (p) => {
      await go(p, '/customer/support/new');
      await p.locator('select').selectOption('other');
      await p.locator('input:visible').first().fill('تیکت آزمایشی سفر');
      await p.locator('textarea').first().fill('متن تیکت آزمایشی برای بررسی');
      const [res] = await Promise.all([
        p.waitForResponse((r) => r.url().includes('/api/tickets') && r.request().method() === 'POST'),
        click(p, 'ارسال تیکت'),
      ]);
      ticketId = (await res.json()).id;
      await settle(p, 1000);
    });
    await step(J, 'admin', 'reply', async (p) => {
      await go(p, `/admin/support/${ticketId}`);
      await p.locator('textarea').fill('پاسخ آزمایشی مدیر');
      await p.locator('button.btn-primary').last().click();
      await settle(p, 1200);
    });
    await step(J, 'customer', 'sees-reply', async (p) => {
      await go(p, `/customer/support/${ticketId}`);
      return { shown: (await p.locator('body').innerText()).includes('پاسخ آزمایشی مدیر') };
    });
    await step(J, 'courier', 'save-bank', async (p) => {
      await go(p, '/courier/settings/bank');
      await p.locator('button').filter({ hasText: 'ذخیره' }).first().click();
      await settle(p, 1200);
    });
    let payoutId;
    await step(J, 'courier', 'request-payout', async (p) => {
      await go(p, '/courier/settings/bank');
      const wallet = (await api(p, '/api/wallet')).balance;
      const [res] = await Promise.all([
        p.waitForResponse((r) => r.url().includes('/api/courier/payout')),
        click(p, 'درخواست تسویه حساب'),
      ]);
      const body = await res.json();
      payoutId = body.id;
      return { wallet, ...body };
    });
    await step(J, 'courier', 'request-payout-again', async (p) => {
      const res = await p.request.post('/api/courier/payout', { data: {} });
      return { status: res.status(), note: 'second request while the first is open' };
    });
    await step(J, 'admin', 'resolve-payout', async (p) => {
      await go(p, `/admin/support/${payoutId || tid(3)}`);
      await p.locator('button.btn-primary').first().click();
      await settle(p, 1500);
    });
    await step(J, 'courier', 'balance-after-payout', async (p) => ({ balance: (await api(p, '/api/wallet')).balance }));
    await step(J, 'admin', 'resolve-phone-change', async (p) => {
      await go(p, `/admin/support/${tid(4)}`);
      await p.locator('button.btn-primary').first().click();
      await settle(p, 1500);
    });
  },

  async account() {
    const J = 'account';
    await step(J, 'customer-empty', 'edit-name', async (p) => {
      await go(p, '/customer/settings');
      return { buttons: await p.locator('button:visible').allInnerTexts(), inputs: await p.locator('input:visible').count() };
    });
    await step(J, 'courier', 'availability-toggle', async (p) => {
      await go(p, '/courier');
      await p.locator('[role=switch], input[type=checkbox], button[aria-pressed]').first().click();
      await settle(p, 1200);
      return { online: (await api(p, '/api/courier/profile')).isOnline };
    });
    await step(J, 'courier', 'add-vehicle', async (p) => {
      await go(p, '/courier/vehicles');
      await click(p, 'افزودن');
      await p.waitForTimeout(600);
      await p.locator('.bx-sheet button').filter({ hasText: /ثبت|ذخیره|افزودن/ }).last().click();
      await settle(p, 1200);
      return { vehicles: await api(p, '/api/courier/vehicles').then((d) => (d.vehicles || d.items || d).length) };
    });
    await step(J, 'guest', 'otp-login', async (p) => {
      await go(p, '/login');
      await p.locator('input[type=tel]').first().fill('09000000077');
      await click(p, 'ارسال کد');
      await p.waitForTimeout(1500);
      // The referral field sits above the code boxes, so target a box.
      await p.locator('input[maxlength="1"]').first().click();
      await p.keyboard.type('111111');
      await settle(p, 2500);
      return { me: (await p.request.get('/api/auth/me')).status() };
    });
  },
};

(async () => {
  browser = await launch();
  for (const [name, run] of Object.entries(journeys)) {
    if (!filter.test(name)) continue;
    await run().catch((e) => console.log('journey aborted', name, e.message.split('\n')[0]));
    for (const o of open.values()) await o.ctx.close();
    open.clear();
  }
  fs.writeFileSync(path.join(OUT, `journeys-${(process.argv[2] || 'all').replace(/\W+/g, '_')}.json`), JSON.stringify(results, null, 1));
  await browser.close();
})();
