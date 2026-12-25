// Writes generated placeholder images (and a short video) for every media URL
// in the seed. Nothing here is a real document or a real person.
//   node make-media.js <web-dir> <staging-root> <upload-dir>
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const [webDir, root, uploads] = process.argv.slice(2);
const { chromium } = createRequire(path.join(webDir, 'package.json'))('@playwright/test');
const uid = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

(async () => {
  const assets = path.join(root, 'assets');
  const kinds = ['national_front', 'national_back', 'birth_cert', 'selfie', 'vehicle', 'guardian_letter'];
  if (![...kinds.map((k) => `${k}.png`), 'liveness.webm'].every((f) => fs.existsSync(path.join(assets, f)))) {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 640, height: 420 } });
    for (const [i, kind] of kinds.entries()) {
      await page.setContent(`<body style="margin:0;height:420px;display:flex;align-items:center;justify-content:center;
        background:hsl(${i * 55} 45% 75%);font:bold 34px monospace">SAMPLE ${kind}</body>`);
      await page.screenshot({ path: path.join(assets, `${kind}.png`) });
    }
    await page.setContent('<canvas width="320" height="240"></canvas>');
    const b64 = await page.evaluate(async () => {
      const c = document.querySelector('canvas');
      const g = c.getContext('2d');
      const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' });
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.start();
      for (let i = 0; i < 30; i++) {
        g.fillStyle = `hsl(${i * 12} 50% 60%)`;
        g.fillRect(0, 0, 320, 240);
        g.fillStyle = '#000';
        g.font = '24px monospace';
        g.fillText('SAMPLE ' + i, 100, 125);
        await new Promise((r) => setTimeout(r, 66));
      }
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
      let s = '';
      for (const x of buf) s += String.fromCharCode(x);
      return btoa(s);
    });
    fs.writeFileSync(path.join(assets, 'liveness.webm'), Buffer.from(b64, 'base64'));
    await browser.close();
  }
  for (const n of [21, 22, 23, 24, 25, 26, 27, 29, 30, 31]) {
    const dir = path.join(uploads, 'kyc-documents', uid(n));
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(assets)) fs.copyFileSync(path.join(assets, f), path.join(dir, f));
    // The API only accepts guardian letters named guardian_letter_*.
    fs.copyFileSync(path.join(assets, 'guardian_letter.png'), path.join(dir, 'guardian_letter_1.png'));
  }
})().catch((e) => { console.error(e); process.exit(1); });
