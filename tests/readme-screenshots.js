// Captures the README screenshots from the live page and checks the controls the README names exist.
const { chromium } = require('playwright');
const assert = require('assert');
const path = require('path');
const zlib = require('zlib');
const readZip = require('./zip-read.js');

function png() { // 1x1 solid-colour PNG
  const crc = (b) => { let t = ~0; for (const x of b) { let c = (t ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t = (t >>> 8) ^ c; } return ~t >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.from([0, 200, 215, 200]))), chunk('IEND', Buffer.alloc(0))]);
}

(async () => {
  const root = path.resolve(__dirname, '..');
  const img = (n) => path.join(root, 'docs', 'images', n);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: png() }));
  await page.route(/overpass/, (r) => r.fulfill({ contentType: 'application/json', body: '{"elements":[]}' })); // Overpass is unreachable from the sandbox; an empty answer keeps the screenshot showing a normal finished export
  let zipFiles = null;
  page.on('download', async (d) => { if (d.suggestedFilename().endsWith('.zip')) zipFiles = readZip(require('fs').readFileSync(await d.path())); });
  await page.goto('file://' + path.join(root, 'index.html'));
  for (const t of ['Draw box', 'Unity', 'Unreal', 'Size (pixels per side)', 'Satellite texture', 'Export']) {
    assert(await page.getByText(t).first().isVisible(), 'README names a control missing from the page: ' + t);
  }
  await page.screenshot({ path: img('1-before-drawing.png') });
  await page.click('#draw');
  const m = await page.locator('#map').boundingBox();
  const x0 = m.x + m.width * 0.3, y0 = m.y + m.height * 0.3;
  await page.mouse.move(x0, y0); await page.mouse.down();
  await page.mouse.move(x0 + 160, y0 + 160, { steps: 8 }); await page.mouse.up();
  assert(await page.locator('#export').isEnabled(), 'Export enabled after drawing');
  await page.screenshot({ path: img('2-box-drawn.png') });
  await page.click('#export');
  await page.waitForFunction(() => /^(Done|Export failed)/.test(document.getElementById('status').textContent), null, { timeout: 40000 });
  const status = await page.locator('#status').textContent();
  await page.screenshot({ path: img('3-after-export.png') });
  assert(/^Done/.test(status), 'export finished: ' + status);
  await page.waitForTimeout(500);
  assert(zipFiles && zipFiles['terrain-settings.txt'] && zipFiles['CREDITS.txt'], 'zip has settings and credits');
  await browser.close();
  console.log('PASS readme-screenshots (status: ' + status + ')');
})().catch((e) => { console.error(e); process.exit(1); });
