// node render.js file.html out.png width height [full]
const path=require('path');const WT='/opt/barrow/.claude/worktrees/redesign-osm/apps/web/';
const {chromium}=require(require.resolve('@playwright/test',{paths:[WT]}));
(async()=>{const [,,f,o,w,h,full,scale]=process.argv;const b=await chromium.launch();
const c=await b.newContext({viewport:{width:+w,height:+h},deviceScaleFactor:+(scale||1)});const p=await c.newPage();
await p.goto(f.startsWith('http')?f:'file://'+path.resolve(f));await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
await p.screenshot({path:o,fullPage:full==='1'});await b.close();})();
