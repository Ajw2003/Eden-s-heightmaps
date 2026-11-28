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
const feat = (name, lng, lat, extent) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: Object.assign({ name, state: 'Wales', country: 'United Kingdom' }, extent ? { extent } : {}) });
const SNOWDON = { type: 'FeatureCollection', features: [
  feat('Snowdon', -4.0766, 53.0685, [-4.10, 53.09, -4.05, 53.05]), feat('Snowdon Mountain Railway', -4.1, 53.1),
  feat('Snowdon Ranger', -4.15, 53.07), feat('Snowdonia', -3.9, 52.9, [-4.2, 53.2, -3.6, 52.6]), feat('Snowdon Street', -3.0, 51.5)] };
const centre = async (page) => { await page.waitForTimeout(900); return page.evaluate(() => { const c = map.getCenter(); return [c.lat, c.lng, map.getZoom()]; }); }; // waits out the pan animation

(async () => {
  const root = path.resolve(__dirname, '..');
  const url = 'file://' + path.join(root, 'index.html');
  const browser = await chromium.launch();
  async function open(w, h, handler) {
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
    const st = { n: 0 };
    await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: png() }));
    await page.route('**/photon.komoot.io/**', (r) => { st.n++; return handler ? handler(r, st) : r.fulfill({ json: SNOWDON }); });
    await page.goto(url);
    return { page, st };
  }

  { // 1, 7
    const { page, st } = await open(1280, 800);
    await page.type('#q', 'Snowdon');
    await page.waitForSelector('#results li');
    await page.waitForTimeout(600);
    assert.strictEqual(st.n, 1, 'one request'); assert.strictEqual(await page.locator('#results li').count(), 5);
    await page.screenshot({ path: path.join(root, 'docs/qa/location-search/search-desktop.png') });
    await page.click('#results li:nth-child(1)');
    const [lat, lng] = await centre(page);
    assert(lat > 53.05 && lat < 53.09 && lng > -4.10 && lng < -4.05, `centre in extent ${lat},${lng}`);
    assert(await page.locator('#results').isHidden());
    await page.fill('#q', ''); await page.type('#q', 'Snowdon Ranger'); await page.waitForSelector('#results li');
    await page.click('#results li:nth-child(3)');
    const c = await centre(page);
    assert(Math.abs(c[0] - 53.07) < 1e-6 && Math.abs(c[1] + 4.15) < 1e-6 && c[2] === 12, `point ${c}`);
    await page.fill('#q', ''); await page.type('#q', 'Snowdon again'); await page.waitForSelector('#results li');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    const k = await centre(page);
    assert(k[0] > 53.05 && k[0] < 53.09 && k[1] > -4.10 && k[1] < -4.05, `keyboard ${k}`);
    console.log('1,7 ok');
  }
  { // 2, 3, 4
    const { page, st } = await open(1280, 800);
    await page.type('#q', '35.36, 138.73'); await page.waitForTimeout(700);
    const c = await centre(page);
    assert(st.n === 0 && Math.abs(c[0] - 35.36) < 1e-6 && Math.abs(c[1] - 138.73) < 1e-6, `coords n=${st.n} ${c}`);
    await page.fill('#q', ''); await page.type('#q', 'Sn'); await page.waitForTimeout(700);
    assert(st.n === 0 && await page.locator('#results').isHidden(), 'short text');
    await page.fill('#q', ''); await page.type('#q', '95, 200'); await page.waitForTimeout(700);
    assert.strictEqual(st.n, 1, 'out of range searched');
    console.log('2,3,4 ok');
  }
  { // 5
    const { page } = await open(1280, 800, (r) => r.fulfill({ status: 500, body: 'x' }));
    await page.click('#draw');
    const m = await page.locator('#map').boundingBox();
    await page.mouse.move(m.x + 300, m.y + 300); await page.mouse.down();
    await page.mouse.move(m.x + 500, m.y + 400, { steps: 5 }); await page.mouse.up();
    const before = await centre(page);
    const b = () => page.evaluate(() => state.bounds.toBBoxString());
    const b0 = await b();
    await page.type('#q', 'Snowdon');
    await page.waitForSelector('#searchmsg:not([hidden])');
    assert.strictEqual(await page.textContent('#searchmsg'), 'Search unavailable, try again');
    assert.deepStrictEqual(await centre(page), before); assert.strictEqual(await b(), b0);
    console.log('5 ok');
  }
  { // 6
    const { page } = await open(1280, 800, async (r, st) => {
      if (st.n === 1) { await new Promise((x) => setTimeout(x, 1500)); return r.fulfill({ json: { features: [feat('FIRST', 1, 1)] } }).catch(() => {}); }
      return r.fulfill({ json: { features: [feat('SECOND', 2, 2)] } });
    });
    await page.type('#q', 'first');
    await page.waitForTimeout(600);
    await page.fill('#q', 'second');
    await page.waitForSelector('#results li');
    await page.waitForTimeout(1500);
    assert.deepStrictEqual(await page.$$eval('#results li', (l) => l.map((x) => x.textContent.split(' ')[0])), ['SECOND']);
    console.log('6 ok');
  }
  { // mobile screenshot
    const { page } = await open(375, 800);
    await page.type('#q', 'Snowdon'); await page.waitForSelector('#results li');
    await page.screenshot({ path: path.join(root, 'docs/qa/location-search/search-mobile.png') });
  }
  await browser.close();
  console.log('PASS');
})().catch((e) => { console.error(e); process.exit(1); });
