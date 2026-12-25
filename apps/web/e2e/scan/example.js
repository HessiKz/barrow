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
