const { chromium } = require('playwright');
const assert = require('assert');
const path = require('path');
const zlib = require('zlib');

function png() { // 1x1 solid-colour PNG
  const crc = (b) => { let t = ~0; for (const x of b) { let c = (t ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t = (t >>> 8) ^ c; } return ~t >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.from([0, 200, 215, 200]))), chunk('IEND', Buffer.alloc(0))]);
}

(async () => {
  const root = path.resolve(__dirname, '..');
  const url = 'file://' + path.join(root, 'index.html');
  const browser = await chromium.launch();
  for (const [name, w, h] of [['desktop', 1280, 800], ['mobile', 375, 800]]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
    await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: png() }));
    await page.goto(url);
    assert(await page.locator('#export').isDisabled(), 'export disabled before box');
    await page.click('#draw');
    const m = await page.locator('#map').boundingBox();
    const x0 = m.x + m.width * 0.25, y0 = m.y + m.height * 0.25;
    await page.mouse.move(x0, y0); await page.mouse.down();
    await page.mouse.move(x0 + m.width * 0.4, y0 + m.height * 0.15, { steps: 8 });
    await page.mouse.up();
    const b = await page.evaluate(() => { const s = window.state.bounds; return { n: s.getNorth(), s: s.getSouth(), e: s.getEast(), w: s.getWest() }; });
    const lat = (b.n + b.s) / 2, wM = (b.e - b.w) * 111320 * Math.cos(lat * Math.PI / 180), hM = (b.n - b.s) * 111320;
    assert(Math.abs(wM / hM - 1) < 0.01, `not square: ${wM} x ${hM}`);
    assert.match(await page.textContent('#box'), /Box: \d+\.\d km × \d+\.\d km/);
    assert(await page.locator('#export').isEnabled(), 'export enabled');
    await page.check('input[value=unreal]');
    const opts = await page.$$eval('#size option', (o) => o.map((x) => x.value).join(','));
    assert.strictEqual(opts, '505,1009,2017,4033,8129');
    console.log(`${name}: ratio ${(wM / hM).toFixed(4)} | ${await page.textContent('#box')} | ${await page.textContent('#mpp')} | sizes ${opts}`);
    await page.screenshot({ path: path.join(root, `docs/qa/heightmap-exporter/map-page-${name}.png`) });
  }
  await browser.close();
  console.log('PASS');
})().catch((e) => { console.error(e); process.exit(1); });
