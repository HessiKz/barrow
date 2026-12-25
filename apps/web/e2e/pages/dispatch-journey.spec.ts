/**
 * Dispatch end to end against STAGING only, with real offers (nothing mocked). It switches
 * the shared staging to mode `on`, so run it only when nobody else is testing there:
 *
 *   DISPATCH_JOURNEY=preflight ... checks sign-in and positions only, and never leaves mode `off`.
 *   DISPATCH_JOURNEY=1 E2E_BASE_URL=http://localhost:13000 pnpm exec playwright test e2e/pages/dispatch-journey.spec.ts --workers=1
 *
 * Three on-foot couriers of its own stand about 20 km from the seeded ones, out of dispatch
 * range of each other's orders. Mode, offer and search times are restored at the end.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { expect as baseExpect, test, type APIResponse, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DISPATCH_OFFERED, DISPATCH_OPEN, DISPATCH_SEARCHING } from '../../src/lib/orders/dispatch-text';
import { signedIn } from './session';

// The staging dev server restarts itself when its memory fills, which stalls pages for a while.
const expect = baseExpect.configure({ timeout: 90_000 });
const BASE = process.env.E2E_BASE_URL ?? '';

const PREFLIGHT = process.env.DISPATCH_JOURNEY === 'preflight';
test.skip(!['1', 'preflight'].includes(process.env.DISPATCH_JOURNEY ?? '') || !/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE), 'staging only, on request');
test.describe.configure({ mode: 'serial', timeout: 420_000 });
test.use({ baseURL: BASE });

// ---- the staging database, and nothing else --------------------------------

const CHECKOUT = path.resolve(__dirname, '../../../..');

/** The name scripts/staging/env.sh gives the database of this checkout. */
function database(): string {
  const base = path.basename(CHECKOUT).replace(/[^a-zA-Z0-9]/g, '_').toLowerCase().slice(0, 30);
  const sum = execFileSync('cksum', { input: CHECKOUT }).toString().split(' ')[0];
  return `barrow_${base}_${sum}`;
}

/** Host and port are fixed: this machine also runs the live database. */
function sql(query: string): string {
  const password = fs.readFileSync('/var/tmp/barrow-staging/db_password', 'utf8').trim();
  return execFileSync(
    '/usr/pgsql-16/bin/psql',
    ['-h', '127.0.0.1', '-p', '55432', '-U', 'barrow', '-d', database(), '-v', 'ON_ERROR_STOP=1', '-Atc', query],
    { env: { ...process.env, PGPASSWORD: password, PGSERVICE: undefined, PGHOSTADDR: undefined } },
  )
    .toString()
    .trim();
}

function setDispatch(mode: 'off' | 'on', offerSeconds = 60, searchSeconds = 120, maxRounds = 4) {
  sql(`UPDATE dispatch_config SET mode='${mode}', offer_seconds=${offerSeconds}, search_seconds=${searchSeconds}, max_rounds=${maxRounds}`);
}

const restore = () => setDispatch('off', 30, 120, 4);

// ---- actors ----------------------------------------------------------------

const SPOT = { latitude: 35.55, longitude: 51.2 };
/** Nearest first: the order in which they are offered. */
const COURIERS = [
  { phone: '09000000061', metres: 100 },
  { phone: '09000000062', metres: 400 },
  { phone: '09000000063', metres: 800 },
] as const;
const PHONES = COURIERS.map((c) => `'${c.phone}'`).join(',');
const OURS = `(SELECT id FROM users WHERE phone IN (${PHONES}))`;
const MARK = 'مبدأ سفر آزمون';

function seedCouriers() {
  for (const [i, c] of COURIERS.entries()) {
    sql(`
      INSERT INTO users (phone, role, full_name, phone_verified, password_hash)
      VALUES ('${c.phone}', 'courier', 'سفیر آزمون ${i + 1}', true, crypt('Staging123', gen_salt('bf', 10)))
      ON CONFLICT DO NOTHING;
      INSERT INTO terms_acceptances (user_id, terms_version_id, ip_address)
      SELECT u.id, t.id, '127.0.0.1' FROM users u, terms_versions t
      WHERE u.phone='${c.phone}' AND t.role='courier' AND t.is_published
        AND NOT EXISTS (SELECT 1 FROM terms_acceptances a WHERE a.user_id=u.id AND a.terms_version_id=t.id);
      INSERT INTO courier_profiles (user_id, tier, kyc_status, national_id_number, national_id_photo_url, national_id_back_url,
        birth_cert_photo_url, selfie_photo_url, liveness_video_url, in_person_verified, approved_at)
      SELECT id, 'on_foot', 'approved', '001234567${i + 1}', 'x', 'x', 'x', 'x', 'x', true, now() FROM users WHERE phone='${c.phone}'
      ON CONFLICT DO NOTHING;
      INSERT INTO courier_vehicles (courier_id, tier, title, is_active)
      SELECT id, 'on_foot', 'پیاده', true FROM users u WHERE u.phone='${c.phone}'
        AND NOT EXISTS (SELECT 1 FROM courier_vehicles v WHERE v.courier_id=u.id)`);
  }
}

/** Every test starts with free couriers, no offers behind them and no order waiting near them. */
function clean() {
  sql(`
    UPDATE orders SET status='cancelled', cancelled_at=now()
      WHERE origin_address LIKE '${MARK}%' AND status NOT IN ('delivered','closed','cancelled');
    DELETE FROM dispatch_offers WHERE courier_id IN ${OURS};
    UPDATE courier_profiles SET is_online=true, online_since=now(), last_seen_at=now() WHERE user_id IN ${OURS}`);
}

let sender: BrowserContext;
let senderPage: Page;
let couriers: Page[] = [];
const contexts: BrowserContext[] = [];

/** The staging dev server restarts itself now and then: wait that out. */
async function visit(page: Page, url: string) {
  await expect(async () => {
    await page.goto(url, { timeout: 90_000 });
  }).toPass({ timeout: 180_000, intervals: [5_000, 10_000] });
}

/** What the two sides see, and how long it took: for the run's report. */
const SHOTS = '/var/tmp/barrow-shots/v2/dispatch';
const snap = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const timing = (run: string, id: string) =>
  console.log(
    `TIMING ${run}: ` +
      sql(`SELECT 'first offer ' || COALESCE(round(extract(epoch FROM min(f.offered_at) - o.created_at)::numeric,1)::text,'-') || ' s, accepted ' ||
        COALESCE(round(extract(epoch FROM o.matched_at - o.created_at)::numeric,1)::text,'-') || ' s after the order'
        FROM orders o LEFT JOIN dispatch_offers f ON f.order_id=o.id WHERE o.id='${id}' GROUP BY o.id`),
  );

/** A request cut off by a restart of the dev server is sent again; the API takes repeats. */
async function post(ctx: BrowserContext, url: string, data: Record<string, unknown>) {
  let res: APIResponse | undefined;
  await expect(async () => {
    res = await ctx.request.post(url, { data });
    expect(res.status()).toBeLessThan(500);
  }).toPass({ timeout: 180_000, intervals: [5_000, 10_000] });
  return res!;
}

async function openCouriers(browser: Browser) {
  couriers = [];
  for (const c of COURIERS) {
    const ctx = await signedIn(browser, c.phone, 'courier');
    contexts.push(ctx);
    // A phone's GPS keeps sending fixes. An emulated position is sent once, and a later
    // request for a fresh one then times out, so it is sent again every few seconds.
    let fix = 0;
    const report = () =>
      ctx.setGeolocation({ latitude: SPOT.latitude + c.metres / 111_000 + (fix++ % 2) * 0.00001, longitude: SPOT.longitude });
    await report();
    const gps = setInterval(() => void report().catch(() => undefined), 5_000);
    ctx.once('close', () => clearInterval(gps));
    const page = await ctx.newPage();
    await visit(page, '/courier');
    couriers.push(page);
  }
  // Each page reports its position before an order is placed.
  await expect
    .poll(() => sql(`SELECT count(*) FROM courier_profiles WHERE user_id IN ${OURS} AND location_at > now() - interval '1 minute'`), { timeout: 60_000 })
    .toBe('3');
}

async function place(label: string): Promise<string> {
  const res = await post(sender, '/api/orders', {
    // One order, however often the request has to be sent.
    requestId: randomUUID(),
    tier: 'on_foot',
    originAddress: `${MARK} ${label}`,
    originLat: SPOT.latitude,
    originLng: SPOT.longitude,
    destAddress: 'مقصد سفر آزمون',
    destLat: SPOT.latitude + 0.004,
    destLng: SPOT.longitude + 0.004,
    declaredWeightKg: 1,
    recipientName: 'گیرندهٔ آزمون',
    recipientPhone: '09120000001',
    paidBy: 'sender',
  });
  expect([200, 201], await res.text()).toContain(res.status());
  const body = (await res.json()) as { id?: string; order?: { id: string } };
  const id = body.id ?? body.order!.id;
  await visit(senderPage, `/order/placed?id=${id}`);
  return id;
}

const offerOn = (page: Page) => page.getByRole('dialog').filter({ hasText: 'یک بار برای شما' });
const accept = (page: Page) => offerOn(page).getByRole('button', { name: 'قبول سفارش' }).click();
const refuse = (page: Page) => offerOn(page).getByRole('button', { name: 'رد کردن' }).click();
const senderSees = (text: string) => expect(senderPage.getByText(text)).toBeVisible();
const state = (id: string) =>
  sql(`SELECT o.status || ' ' || COALESCE(u.phone,'-') FROM orders o LEFT JOIN users u ON u.id=o.courier_id WHERE o.id='${id}'`);

async function hold(page: Page, name: string) {
  const button = page.getByRole('button', { name });
  await button.scrollIntoViewIfNeeded();
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(1900);
  await page.mouse.up();
}

/** Takes an order that is open to everyone, through the list and the order's own page. */
async function takeFromList(page: Page, id: string, label: string) {
  await visit(page, '/courier/radar');
  await expect(page.getByText(`${MARK} ${label}`).first()).toBeVisible();
  await visit(page, `/courier/orders/${id}`);
  await page.getByRole('button', { name: 'قبول سفارش' }).click();
  await expect.poll(() => state(id)).toContain('matched');
}

async function deliver(page: Page, id: string) {
  await visit(page, `/courier/orders/${id}`);
  await hold(page, 'بار را تحویل گرفتم');
  await expect.poll(() => state(id)).toContain('picked_up');
  await hold(page, 'حرکت به مقصد');
  await expect.poll(() => state(id)).toContain('in_transit');
  const res = await post(page.context(), `/api/orders/${id}/status`, { status: 'delivered', cashCollected: true });
  expect(res.status(), await res.text()).toBe(200);
  await expect.poll(() => state(id)).toContain('delivered');
  await senderPage.waitForURL(`**/customer/orders/${id}`, { timeout: 60_000 });
}

test.beforeAll(async ({ browser }) => {
  // A crash or an interrupted run must not leave staging in mode `on`.
  process.once('exit', restore);
  seedCouriers();
  sender = await signedIn(browser, '09000000012', 'customer');
  senderPage = await sender.newPage();
});

test.beforeEach(async ({ browser }) => {
  clean();
  if (!PREFLIGHT) setDispatch('on');
  await openCouriers(browser);
});

test.afterEach(async ({}, info) => {
  restore();
  if (info.status !== info.expectedStatus) {
    for (const [i, page] of [...couriers, senderPage].entries()) {
      await snap(page, `fail-${i + 1}`).catch(() => undefined);
    }
  }
  for (const ctx of contexts.splice(0)) await ctx.close();
});

test.afterAll(async () => {
  restore();
  clean();
  sql(`UPDATE courier_profiles SET is_online=false WHERE user_id IN ${OURS}`);
  await sender?.close();
});

test.describe('preflight', () => {
  test.skip(!PREFLIGHT, 'preflight only');

  test('preflight: the three couriers sign in and report their position', async () => {
    for (const page of couriers) await expect(page.getByRole('dialog')).toHaveCount(0);
    await visit(senderPage, '/order/placed?id=20000000-0000-4000-8000-000000000001');
  });
});

test.describe('journey', () => {
  test.skip(PREFLIGHT, 'preflight only');

  test('1: offered, refused, the next courier accepts and delivers', async () => {
    const [first, second] = couriers as [Page, Page];
    const id = await place('یک');

    await expect(offerOn(first)).toBeVisible();
    await senderSees(DISPATCH_OFFERED);
    await snap(first, '1-offer');
    await snap(senderPage, '1-sender-offered');
    await expect(offerOn(second)).toHaveCount(0);
    await refuse(first);

    await expect(offerOn(second)).toBeVisible();
    await senderSees(DISPATCH_OFFERED);
    await accept(second);
    await second.waitForURL(`**/courier/orders/${id}`, { timeout: 60_000 });
    await senderPage.waitForURL(`**/order/track/${id}`, { timeout: 180_000 });
    timing('1', id);
    await snap(second, '1-accepted');
    await snap(senderPage, '1-sender-accepted');
    await deliver(second, id);
    await snap(second, '1-delivered');
  });

  test('2: the courier gives it back before pickup and the next one delivers', async () => {
    const [first, second] = couriers as [Page, Page];
    const id = await place('دو');

    await expect(offerOn(first)).toBeVisible();
    await accept(first);
    await first.waitForURL(`**/courier/orders/${id}`, { timeout: 60_000 });
    await senderPage.waitForURL(`**/order/track/${id}`, { timeout: 180_000 });

    await first.getByRole('button', { name: 'لغو سفارش' }).click();
    await expect(first.getByText('این سفارش را پس می‌دهید؟')).toBeVisible();
    await expect(first.getByText('سفارش به سفیر دیگری داده می‌شود. فرستنده لازم نیست دوباره ثبت کند.')).toBeVisible();
    await snap(first, '2-hand-back');
    await first.getByRole('button', { name: 'پس می‌دهم' }).click();
    await expect(first.getByText('سفارش پس داده شد')).toBeVisible();

    await expect(offerOn(second)).toBeVisible();
    await expect(senderPage.getByText(DISPATCH_OFFERED)).toBeVisible();
    await expect(senderPage.getByText('منتظر اولین موقعیت سفیر…')).toHaveCount(0);
    await snap(senderPage, '2-sender-searching-again');
    await expect(offerOn(first)).toHaveCount(0);
    await accept(second);
    await expect.poll(() => state(id)).toBe(`matched ${COURIERS[1].phone}`);
    timing('2 (second courier)', id);
    await deliver(second, id);
  });

  test('3: no answer, then the open list', async () => {
    setDispatch('on', 30, 300, 2);
    const [first, second, third] = couriers as [Page, Page, Page];
    const id = await place('سه');

    await expect(offerOn(first)).toBeVisible();
    await expect(first.getByText('زمان این پیشنهاد تمام شد')).toBeVisible({ timeout: 90_000 });
    await expect(offerOn(second)).toBeVisible();
    await expect(second.getByText('زمان این پیشنهاد تمام شد')).toBeVisible({ timeout: 90_000 });

    await senderSees(DISPATCH_OPEN);
    await expect(offerOn(third)).toHaveCount(0);
    expect(sql(`SELECT open_reason FROM order_dispatch WHERE order_id='${id}'`)).toBe('max_rounds');
    await snap(senderPage, '3-sender-open');
    await snap(third, '3-third-before-list');
    await takeFromList(third, id, 'سه');
    await snap(third, '3-taken');
    timing('3', id);
  });

  test('4: switching off in the middle closes the offer and leaves the order on the open list', async () => {
    setDispatch('on', 60, 120, 4);
    const [first, second] = couriers as [Page, Page];
    const id = await place('چهار');

    await expect(offerOn(first)).toBeVisible();
    await senderSees(DISPATCH_OFFERED);
    setDispatch('off', 60, 120, 4);

    await expect(offerOn(first)).toHaveCount(0);
    await snap(first, '4-after-off');
    await expect(first.getByText('این سفارش لغو شد')).toHaveCount(0);
    await expect(senderPage.getByText(DISPATCH_OFFERED)).toHaveCount(0);
    await expect(senderPage.getByText(DISPATCH_SEARCHING)).toHaveCount(0);
    await expect.poll(() => sql(`SELECT status FROM dispatch_offers WHERE order_id='${id}'`)).toBe('cancelled');
    await snap(senderPage, '4-sender-after-off');
    await takeFromList(second, id, 'چهار');
    timing('4', id);
  });
});
