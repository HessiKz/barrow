// Shared helpers for the staging scan. Talks to loopback only: every other
// host is aborted and recorded. Run against scripts/staging, never production.
const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');

const BASE = process.env.SCAN_BASE_URL || 'http://localhost:13000';
if (!/^http:\/\/(localhost|127\.0\.0\.1):13000$/.test(BASE)) throw new Error(`refusing to scan ${BASE}`);
const OUT = process.env.SCAN_OUT || '/var/tmp/barrow-shots/baseline';
const PASSWORD = 'Staging123';

const uid = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const oid = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tid = (n) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const USERS = {
  guest: null,
  admin: [1, 'customer'],
  customer: [11, 'customer'],
  customer2: [12, 'customer'],
  'customer-empty': [13, 'customer'],
  courier: [21, 'courier'],
  'courier-cart': [22, 'courier'],
  'courier-bike': [23, 'courier'],
  'courier-foot': [24, 'courier'],
  'courier-pending': [25, 'courier'],
  'courier-rejected': [26, 'courier'],
  'courier-review': [27, 'courier'],
  'courier-none': [28, 'courier'],
  'courier-minor': [29, 'courier'],
  'courier-empty': [30, 'courier'],
};
const phoneOf = (n) => '090000000' + String(n).padStart(2, '0');

// Headless Chromium has no GPU: force software WebGL or maps render as errors.
// The fake camera and microphone feed the KYC capture screens.
const launch = () => chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

const states = {};
async function storageState(browser, role) {
  if (!USERS[role]) return undefined;
  if (!states[role]) {
    const ctx = await browser.newContext({ baseURL: BASE });
    const [n, as] = USERS[role];
    const res = await ctx.request.post('/api/auth/password-login', {
      data: { phone: phoneOf(n), password: PASSWORD, role: as },
    });
    if (!res.ok()) throw new Error(`login ${role}: ${res.status()} ${await res.text()}`);
    states[role] = await ctx.storageState();
    await ctx.close();
  }
  return states[role];
}

const VIEWPORTS = { mobile: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };

/** Fresh context (cold cache) plus a log of everything that went wrong. */
async function openPage(browser, role, vp = 'mobile', { geo = true } = {}) {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: VIEWPORTS[vp],
    deviceScaleFactor: 1,
    isMobile: vp === 'mobile',
    hasTouch: vp === 'mobile',
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    serviceWorkers: 'block',
    storageState: await storageState(browser, role),
    ...(geo ? { geolocation: { latitude: 35.7008, longitude: 51.3911 }, permissions: ['geolocation'] } : {}),
  });
  const log = { console: [], failed: [], http: [], external: [], requests: [], jsBytes: 0, bytes: 0, dialogs: [] };
  await ctx.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => {
    log.external.push(new URL(route.request().url()).hostname);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const short = (u) => u.replace(BASE, '').slice(0, 140);
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && /hydrat|React|key/i.test(m.text())))
      log.console.push(m.text().slice(0, 220));
  });
  page.on('pageerror', (e) => log.console.push('pageerror: ' + e.message.slice(0, 220)));
  page.on('dialog', async (d) => { log.dialogs.push(d.type() + ': ' + d.message()); await d.dismiss(); });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText || '';
    if (r.url().startsWith(BASE) && !/ERR_ABORTED/.test(why)) log.failed.push(`${short(r.url())} ${why}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) log.http.push(`${r.status()} ${r.request().method()} ${short(r.url())}`); });
  page.on('request', (r) => {
    if (r.url().startsWith(BASE + '/api/')) log.requests.push({ t: Date.now(), url: short(r.url()), method: r.method() });
  });
  page.on('requestfinished', async (r) => {
    try {
      const s = await r.sizes();
      log.bytes += s.responseBodySize;
      if (r.resourceType() === 'script') log.jsBytes += s.responseBodySize;
    } catch { /* context closed */ }
  });
  return { ctx, page, log };
}

async function settle(page, ms = 1800) {
  await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

/** DOM checks that run inside the page. */
function audit(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      for (let e = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
      }
      return true;
    };
    const describe = (el) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      const text = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().slice(0, 24);
      return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${text ? ` "${text}"` : ''}`;
    };
    const controls = [...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=switch]')]
      .filter((el) => visible(el) && !el.closest('.leaflet-control-attribution,.maplibregl-ctrl-attrib'));
    const unlabeled = controls.filter((el) => {
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title')) return false;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return !(el.labels && el.labels.length);
      return !el.textContent.trim() && !el.querySelector('img[alt]:not([alt=""]),svg[aria-label]');
    });
    const small = controls.filter((el) => {
      const r = el.getBoundingClientRect();
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') return false;
      if (el.tagName === 'INPUT' && ['checkbox', 'radio', 'file'].includes(el.type) && el.labels?.length) return false;
      return r.width < 40 || r.height < 40;
    });
    const text = document.body.innerText;
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return {
      finalPath: location.pathname,
      dir: document.documentElement.dir,
      title: document.title,
      overflowX: Math.max(0, document.documentElement.scrollWidth - vw),
      unlabeled: unlabeled.map(describe),
      small: small.map((el) => { const r = el.getBoundingClientRect(); return `${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`; }),
      latinDigits: [...new Set((text.match(/[^\n]{0,14}(?<![A-Za-z])[0-9]+(?![A-Za-z])[^\n]{0,8}/g) || []))].slice(0, 6),
      junk: [...new Set((text.match(/[^\n]{0,20}\b(undefined|NaN|null|Invalid Date|mock|TODO)\b[^\n]{0,20}/g) || []))].slice(0, 5),
      english: [...new Set((text.match(/\b[a-z]{3,}(_[a-z]+)*( [a-z]{3,})+\b|\b[a-z]+_[a-z_]+\b/g) || []))].slice(0, 6),
      textLength: text.trim().length,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadMs: nav ? Math.round(nav.loadEventEnd) : null,
      fcpMs: fcp ? Math.round(fcp.startTime) : null,
    };
  });
}

async function shot(page, role, name, full = true) {
  const dir = path.join(OUT, role);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: full, timeout: 20000 });
  return file;
}

module.exports = { chromium, launch, BASE, OUT, uid, oid, tid, phoneOf, USERS, openPage, settle, audit, shot };
