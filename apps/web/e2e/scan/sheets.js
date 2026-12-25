// Contact sheets: 9 screenshots per image (3x3), one set per role and viewport.
//   node sheets.js [shots-dir]
const fs = require('fs');
const path = require('path');
const { chromium, OUT } = require('./lib');
const dir = process.argv[2] || OUT;

(async () => {
  const results = Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'results.json'))));
  const groups = {};
  for (const r of results.filter((r) => r.shot)) {
    const kind = r.name.startsWith('state-') ? 'states' : `${r.role.split('-')[0]}${r.vp === 'desktop' ? '-desktop' : ''}`;
    (groups[kind] ||= []).push(r);
  }
  const out = path.join(dir, 'sheets');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [kind, list] of Object.entries(groups)) {
    const desktop = kind.endsWith('desktop');
    const [w, h] = desktop ? [640, 400] : [390, 844];
    for (let i = 0; i * 9 < list.length; i++) {
      const cells = list.slice(i * 9, i * 9 + 9).map((r) => `<figure><figcaption>${r.role}/${r.name}</figcaption>
        <div><img src="data:image/png;base64,${fs.readFileSync(r.shot).toString('base64')}"></div></figure>`).join('');
      const page = await browser.newPage({ viewport: { width: w * 3 + 40, height: 600 } });
      await page.setContent(`<style>body{margin:0;padding:10px;background:#333;display:grid;grid-template-columns:repeat(3,${w}px);gap:10px}
        figure{margin:0}figcaption{color:#fff;font:bold 15px monospace;padding:4px 0}div{width:${w}px;height:${h}px;overflow:hidden;background:#777}
        img{width:100%;display:block}</style>${cells}`);
      await page.screenshot({ path: path.join(out, `${kind}-${String(i + 1).padStart(2, '0')}.png`), fullPage: true });
      await page.close();
    }
  }
  await browser.close();
  console.log(fs.readdirSync(out).join('\n'));
})();
