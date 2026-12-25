# Staging

Isolated test environment on the production host. Synthetic data only. Nothing here
touches ports 3000, 8080 or 5432.

| Part | Address |
| --- | --- |
| Web (`next start`, or `next dev` with `DEV=1`) | http://localhost:13000 |
| API | 127.0.0.1:18080 |
| Postgres 16 + PostGIS, own cluster | 127.0.0.1:55432, db `barrow_<checkout>_<hash>`, user `barrow` |
| ZarinPal stub (`request.json`, `verify.json`) | 127.0.0.1:18081 |

State lives in `/var/tmp/barrow-staging` (cluster, random `jwt_secret` and `db_password`,
uploads, logs, PIDs). Use `localhost`, not `127.0.0.1`, in the browser: cookies are per host.

## Commands

Every script takes the checkout to run. `/opt/barrow` itself is refused.

```bash
S=/opt/barrow/.claude/worktrees/redesign-osm/scripts/staging
C=/opt/barrow/.claude/worktrees/redesign-osm     # or /var/tmp/barrow-baseline (commit efb277d)

$S/reset-seed.sh $C          # drop db, run that checkout's migrations, seed, wipe uploads
$S/start.sh $C               # go build + next build (takes the heavy lock), then start
DEV=1 $S/start.sh $C         # no web build: `next dev` with hot reload (1536 MB heap)
SKIP_BUILD=1 $S/start.sh $C  # restart with the previous build (not after DEV=1)
$S/restart-api.sh $C             # after Go or migration changes: build, migrate, restart only the API
$S/status.sh $C
$S/stop.sh $C                # web, api, stub (recorded PIDs only); add --db to stop Postgres
```

- Do not wrap these in `flock /tmp/barrow-heavy.lock`; they lock their own heavy steps and would deadlock.
- `start.sh` takes a few minutes; run it in the background. It restores `apps/web/next-env.d.ts` after the build.
- Stop before rebuilding: the running web serves from the checkout's `.next`.
- Each checkout has its own database and upload directory, so run `reset-seed.sh` once per checkout.
- **Running again since the resume on 2026-12-24** (`DEV=1`). Several people test on it at once: do not stop, restart or `reset-seed` it.
- Web edits hot-reload. Go or migration changes need `restart-api.sh` (stop, `reset-seed` and `DEV=1` start only for new seed data).
- Do not run `next build` in the worktree while `next dev` runs: both write `apps/web/.next`.
- Dev mode compiles a route on first visit (tens of seconds; an API call made meanwhile can 404 once). Use long timeouts and reload. Do not judge performance in dev mode.
- `next dev` rewrites `apps/web/next-env.d.ts`; `stop.sh` restores it. Never commit it.
- One staging instance at a time. Stop it when you are done (memory).
- A checkout needs `pnpm install --frozen-lockfile --prefer-offline` first.
- Logs: `/var/tmp/barrow-staging/logs/{api,web,stub,web-build,migrate}.log`.

## Outbound network

- The web server may only reach loopback and public map tile hosts (`egress-guard.js`), always
  with a generic User-Agent.
- The API leaves only through a CONNECT proxy inside the stub. It allows `routing.openstreetmap.de`,
  plus `valhalla1.openstreetmap.de`, `photon.komoot.io` and `nominatim.openstreetmap.org` when the
  checkout reads `MAPS_USER_AGENT` (set to `staging-test/1.0`). The baseline hardcodes the project
  domain in its geocoder User-Agent, so on the baseline address search fails on purpose.
- A new map host must be added to `egress-guard.js` (web) or `start.sh` (API).
  Blocked attempts appear as `BLOCKED` in `logs/stub.log`.
- Browser traffic to other hosts is aborted and recorded by the scan scripts.

## Environment the API gets

`BARROW_ENV=staging` (needed for `OTP_DEV_CODE`), `ZARINPAL_LIVE=false`, `ZARINPAL_SANDBOX=1`,
`ZARINPAL_API_BASE` and `ZARINPAL_STARTPAY_BASE` pointing at the stub (the StartPay page has Pay and
Cancel links; the baseline ignores this and redirects to `sandbox.zarinpal.com`, which is aborted),
`MAPS_USER_AGENT`, and freshly generated VAPID keys (`/var/tmp/barrow-staging/vapid.env`).

## Logins

Password for all: `Staging123`. OTP code for any phone: `111111`. No SMS is sent.

| Phone | Who |
| --- | --- |
| 09000000001 | admin |
| 09000000011 | customer with orders, wallet, tickets |
| 09000000012 | second customer |
| 09000000013 | customer with nothing (empty states) |
| 09000000021 | courier approved, four_wheel |
| 09000000022 | courier approved, hand_cart |
| 09000000023 | courier approved, two_wheel (has a pending weight dispute) |
| 09000000024 | courier approved, on_foot |
| 09000000025 | courier, KYC pending |
| 09000000026 | courier, KYC rejected |
| 09000000027 | courier, needs in-person review |
| 09000000028 | courier, no profile |
| 09000000029 | courier, minor with guardian consent, pending |
| 09000000030 | courier approved with no orders |
| 09000000031 | courier, minor (on_foot), approved with verified guardian consent |

Courier logins send `"role":"courier"`; admin and customers send `"role":"customer"`.

Fixed ids: user `10000000-0000-4000-8000-0000000000NN` (NN = last two phone digits),
order `20000000-...-0000000000NN` (NN 1-15, number `900000NN`), ticket `30000000-...-0000000000NN` (1-6).
Orders: 1-4 placed (one per tier), 5 and 9 matched, 6 picked_up, 7 weight_dispute_pending,
8 in_transit, 10-11 delivered, 12 paid, 13-14 closed, 15 cancelled.

Checkouts that have the hardening columns (the worktree, not the baseline) also get:
16 price raised after payment (in_transit, courier 31), 17 payment `unknown` awaiting recheck
(courier 22), 18 payment `unknown` with rechecks exhausted (courier 21), 19 cancelled and paid
(refund due). Tickets 7 (`refund`) and 8 (`payment_check`). Orders expire over time;
`reset-seed.sh` makes them fresh again.

## Session in Playwright

The session cookie is `secure`, and Chromium accepts that on `http://localhost`, so no
workaround or code change is needed. (curl does not send it back; pass `-H 'Cookie: session=...'`.)

```js
const ctx = await browser.newContext({ baseURL: 'http://localhost:13000' });
await ctx.request.post('/api/auth/password-login', {
  data: { phone: '09000000011', password: 'Staging123', role: 'customer' },
});
const page = await ctx.newPage(); // already signed in
```

`apps/web/e2e/scan/lib.js` wraps this: `openPage(browser, 'customer')` returns a signed-in page
with external hosts blocked and errors logged.

Chromium is in `/root/.cache/ms-playwright` (`pnpm exec playwright install chromium`).

## Example: log in, grant geolocation, screenshot

Save as `apps/web/e2e/scan/example.js`, run from that directory with
`flock /tmp/barrow-heavy.lock node example.js` (the flock is required for every browser run).

```js
const { launch, openPage, settle } = require('./lib'); // launch() enables software WebGL for maps

(async () => {
  const browser = await launch();
  // signed in, mobile viewport, geolocation granted (35.7008, 51.3911), external hosts blocked
  const { ctx, page, log } = await openPage(browser, 'customer'); // 'courier', 'admin', ...
  await ctx.setGeolocation({ latitude: 35.7575, longitude: 51.41 }); // optional: move
  await page.goto('/dashboard', { timeout: 90000 });
  await settle(page);
  await page.screenshot({ path: '/var/tmp/barrow-shots/example.png' });
  console.log(log.console, log.http, log.external);
  await browser.close();
})();
```

`openPage` aborts non-loopback hosts in the browser. Map tiles in the worktree come through the
web server (`/api/maps/tiles/...`, localhost), so they still load, but slowly: wait about 25 s
on a map page before the screenshot (`mapcheck.js` does this for `/order`). Keep volume low.

## Scan

```bash
cd $C/apps/web/e2e/scan
export SCAN_OUT=/var/tmp/barrow-shots/after        # default: .../baseline
flock /tmp/barrow-heavy.lock node scan.js          # all pages; optional filter: node scan.js 'admin/'
flock /tmp/barrow-heavy.lock node journeys.js      # changes data: reset-seed afterwards
flock /tmp/barrow-heavy.lock node sheets.js "$SCAN_OUT"
```
