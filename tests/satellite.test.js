const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readZip = require('./zip-read.js');

function rgbPng(w, h, pix) {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([o, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3, v = pix(x, y); raw[o] = v[0]; raw[o + 1] = v[1]; raw[o + 2] = v[2]; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const blank = rgbPng(1, 1, () => [200, 215, 200]);
const checker = rgbPng(256, 256, (x, y) => (((x >> 5) + (y >> 5)) & 1 ? [40, 120, 60] : [190, 170, 120]));
const NOTE = 'Prototyping only: Esri imagery may not ship in a game you sell.';

(async () => {
  const root = path.resolve(__dirname, '..');
  const qa = path.join(root, 'docs/qa/heightmap-exporter');
  fs.mkdirSync(qa, { recursive: true });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
  await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: blank }));
  await page.route(/overpass/, (r) => r.fulfill({ contentType: 'application/json', body: '{"elements":[]}' })); // Overpass is unreachable from the sandbox
  let satHits = [];
  await page.route('**/server.arcgisonline.com/**', (r) => { satHits.push(r.request().url()); r.fulfill({ contentType: 'image/png', body: checker }); });
  let files = {};
  page.on('download', async (d) => { const b = fs.readFileSync(await d.path()), n = d.suggestedFilename(); if (n.endsWith('.zip')) { const z = readZip(b); files.zipName = n; files.zipEntries = Object.keys(z); Object.assign(files, z); } else files[n] = b; });
  await page.goto('file://' + path.join(root, 'index.html'));

  async function run(tick) {
    files = {}; satHits = [];
    await page.check('input[value=unity]');
    await page.evaluate(() => { const lat = 35.3606, lng = 138.7274, d = 5000 / 111320, dl = d / Math.cos(lat * Math.PI / 180); window.state.bounds = L.latLngBounds([lat - d, lng - dl], [lat + d, lng + dl]); });
    await page.selectOption('#size', '513');
    await page.setChecked('#satellite', tick);
    await page.click('#export');
    await page.waitForFunction(() => /Done|failed/.test(document.getElementById('status').textContent), null, { timeout: 120000 });
    await page.waitForTimeout(1000);
  }

  assert(!(await page.isChecked('#satellite')), 'unticked by default');
  assert((await page.locator('#satnote').textContent()).includes(NOTE), 'note shown');

  await run(true);
  assert(files['satellite.jpg'], 'satellite.jpg downloaded: ' + (await page.locator('#status').textContent()));
  assert(files.zipEntries && !files.zipEntries.includes('satellite.jpg'), 'Esri satellite.jpg must never be inside the zip: ' + files.zipEntries);
  console.log('zip holds no Esri file:', files.zipEntries.join(','));
  assert(/tile\/\d+\/\d+\/\d+$/.test(satHits[0]), 'url shape ' + satHits[0]);
  const dim = await page.evaluate(async (b64) => { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bmp = await createImageBitmap(new Blob([bin], { type: 'image/jpeg' })); return [bmp.width, bmp.height]; }, files['satellite.jpg'].toString('base64'));
  assert.deepStrictEqual(dim, [513, 513]);
  const txt = files['terrain-settings.txt'].toString();
  assert(txt.includes('Satellite texture') && txt.includes(NOTE) && txt.includes('Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community'));
  await page.screenshot({ path: path.join(qa, 'satellite-option.png') });
  console.log('ticked: satellite.jpg', dim.join('x'), 'bytes', files['satellite.jpg'].length, 'tile requests', satHits.length);

  await page.waitForFunction(() => !document.getElementById('export').disabled);
  await run(false);
  assert(files['heightmap.raw'] && !files['satellite.jpg'], 'no satellite.jpg when unticked');
  assert(!files['FAILED.txt']);
  assert(!files['terrain-settings.txt'].toString().includes('Satellite texture') && satHits.length === 0);
  console.log('unticked: no satellite.jpg, no satellite section, no Esri requests');

  await page.waitForFunction(() => !document.getElementById('export').disabled);
  await page.unroute('**/server.arcgisonline.com/**');
  await page.route('**/server.arcgisonline.com/**', (r) => r.fulfill({ status: 404, body: '' }));
  await run(true);
  assert(files['heightmap.raw'] && !files['satellite.jpg']);
  assert(/^satellite: Satellite tile/m.test(files['FAILED.txt'].toString()), 'FAILED.txt names satellite');
  const st = await page.locator('#status').textContent();
  assert(/Satellite tile \d+\/\d+\/\d+ failed: HTTP 404/.test(st), st);
  console.log('failed tile: heightmap still saved; status:', st);
  await browser.close();
  assert(files['terrain-settings.txt'] && !Object.keys(files).includes('satellite.jpg'));
  console.log('satellite.test.js: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
