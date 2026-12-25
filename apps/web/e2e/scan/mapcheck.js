// One low-volume look at /order with real map tiles (no host filter). node mapcheck.js
const { launch, BASE, phoneOf } = require('./lib');
(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, userAgent: 'staging-test/1.0',
    serviceWorkers: 'block', geolocation: { latitude: 35.7008, longitude: 51.3911 }, permissions: ['geolocation'] });
  await ctx.request.post('/api/auth/password-login', { data: { phone: phoneOf(11), password: 'Staging123', role: 'customer' } });
  const page = await ctx.newPage();
  const hosts = {};
  page.on('response', (r) => { const u = new URL(r.url()); if (u.hostname !== 'localhost') hosts[`${u.hostname} ${r.status()}`] = (hosts[`${u.hostname} ${r.status()}`] || 0) + 1; });
  await page.goto('/order', { timeout: 150000 });
  await page.waitForTimeout(25000);
  await page.screenshot({ path: '/var/tmp/barrow-shots/smoke/order-tiles.png' });
  console.log(hosts);
  await browser.close();
})();
