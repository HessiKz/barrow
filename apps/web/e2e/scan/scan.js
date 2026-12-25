// Visit every entry in pages.js, screenshot it and record problems.
//   node scan.js [filter-regex]     (filter matches "role/name")
const fs = require('fs');
const path = require('path');
const { launch, OUT, uid, openPage, settle, audit, shot } = require('./lib');
const pages = require('./pages');

const POLL_WINDOW_MS = Number(process.env.SCAN_POLL_MS || 9000);
const filter = new RegExp(process.argv[2] || '.');
const resultsFile = path.join(OUT, 'results.json');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const results = fs.existsSync(resultsFile) ? JSON.parse(fs.readFileSync(resultsFile)) : {};
  let browser = await launch();
  let vehicle;
  {
    const { ctx, page } = await openPage(browser, 'courier');
    const data = await (await page.request.get('/api/courier/vehicles')).json();
    const list = Array.isArray(data) ? data : data.vehicles || data.items || [];
    vehicle = (list.find((v) => v.tier === 'four_wheel') || list[0])?.id || uid(0);
    await ctx.close();
  }
  for (const spec of pages) {
    if (spec.mode && !/state-/.test(process.argv[2] || 'state-')) continue;
    const key = `${spec.role}/${spec.name}`;
    if (!filter.test(key)) continue;
    const url = spec.url.replace(':vehicle', vehicle);
    const rec = { role: spec.role, name: spec.name, url, vp: spec.vp || 'mobile' };
    let ctx;
    // Software-rendered maps can wedge the renderer; give up on a page after 75 s.
    const watchdog = setTimeout(async () => { rec.hung = true; await browser.close().catch(() => {}); }, 75000);
    try {
      const o = await openPage(browser, spec.role, spec.vp);
      ctx = o.ctx;
      const { page, log } = o;
      if (spec.mode) {
        await ctx.route(/\/api\/(?!auth\/me)/, async (route) => {
          if (spec.mode === 'error') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"internal"}' });
          await new Promise((r) => setTimeout(r, 8000));
          return route.continue().catch(() => {});
        });
      }
      const started = Date.now();
      const res = await page.goto(url, { waitUntil: spec.mode === 'loading' ? 'domcontentloaded' : 'load', timeout: 30000 });
      rec.status = res?.status();
      if (spec.mode === 'loading') await page.waitForTimeout(1500);
      else await settle(page, spec.mode === 'error' ? 4000 : 1800);
      rec.readyMs = Date.now() - started;
      if (spec.act) {
        try { await spec.act(page); await page.waitForTimeout(900); }
        catch (e) { rec.actionFailed = e.message.split('\n')[0]; }
      }
      Object.assign(rec, await audit(page));
      rec.shot = await shot(page, spec.role, spec.name, !spec.act);
      rec.jsKB = Math.round(log.jsBytes / 1024);
      rec.totalKB = Math.round(log.bytes / 1024);
      if (!spec.mode && !spec.act) {
        const from = Date.now();
        await page.waitForTimeout(POLL_WINDOW_MS);
        const count = {};
        for (const r of log.requests.filter((r) => r.t >= from)) count[`${r.method} ${r.url.split('?')[0]}`] = (count[`${r.method} ${r.url.split('?')[0]}`] || 0) + 1;
        rec.polledIn9s = count;
      }
      const dup = {};
      for (const r of log.requests.filter((r) => r.method === 'GET' && r.t < started + rec.readyMs)) dup[r.url] = (dup[r.url] || 0) + 1;
      rec.duplicateGets = Object.entries(dup).filter(([, n]) => n > 1).map(([u, n]) => `${n}x ${u}`);
      rec.apiCalls = log.requests.length;
      rec.console = [...new Set(log.console)].slice(0, 8);
      rec.failed = [...new Set(log.failed)].slice(0, 8);
      rec.http = [...new Set(log.http)].slice(0, 8);
      rec.external = [...new Set(log.external)];
      rec.dialogs = log.dialogs;
    } catch (e) {
      rec.error = e.message.split('\n')[0];
      } finally {
      clearTimeout(watchdog);
      await ctx?.close().catch(() => {});
      if (!browser.isConnected()) browser = await launch();
    }
    results[key] = rec;
    fs.writeFileSync(resultsFile, JSON.stringify(results, null, 1));
    console.log(key, rec.status ?? '', rec.error || rec.actionFailed || `${rec.finalPath} ${rec.readyMs}ms js=${rec.jsKB}KB`);
  }
  await browser.close();
})();
