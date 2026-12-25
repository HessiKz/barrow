// Sign in as each role and load its main page. node smoke.js [screenshot-dir]
const { launch, openPage, settle } = require('./lib');
const dir = process.argv[2] || '/var/tmp/barrow-shots/smoke';

(async () => {
  require('fs').mkdirSync(dir, { recursive: true });
  const browser = await launch();
  let failed = false;
  for (const [role, url] of [['customer', '/dashboard'], ['courier', '/courier'], ['admin', '/admin'], ['customer', '/order']]) {
    const { ctx, page, log } = await openPage(browser, role);
    page.setDefaultTimeout(150000);
    const res = await page.goto(url, { timeout: 150000 }); // next dev compiles on first visit
    await settle(page, 5000);
    const name = `${role}${url.replace(/\//g, '-')}`;
    await page.screenshot({ path: `${dir}/${name}.png` });
    const ok = res.status() === 200 && new URL(page.url()).pathname === url;
    failed ||= !ok;
    console.log(ok ? 'ok  ' : 'FAIL', name, res.status(), page.url(), log.http, log.console.slice(0, 4), log.external.slice(0, 4));
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
