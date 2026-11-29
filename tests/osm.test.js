// Offline test (Overpass stubbed; Overpass is unreachable from the build sandbox). Usage `node tests/osm.test.js louise|down`.
// louise = canned Overpass JSON for the 2.3 km Lake Louise box; down = both Overpass URLs return 503.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const zlib = require('zlib');
const readZip = require('./zip-read.js');

const root = path.resolve(__dirname, '..'), qa = path.join(root, 'docs/qa/one-package');
const SIZE = 1025, C = { lat: 51.4166, lng: -116.2177, km: 2.3 };
const NAMES = ['masks/forest.png', 'masks/grass_fields.png', 'masks/water.png', 'masks/bare_rock.png', 'masks/snow_ice.png', 'masks/built_up.png', 'roads.png', 'rivers.png'];

function grey8(png) { // decode 8-bit greyscale PNG (filter 0 only, as written by heightmap.js)
  let off = 8, idat = [];
  while (off < png.length) { const len = png.readUInt32BE(off); if (png.toString('latin1', off + 4, off + 8) === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len)); off += 12 + len; }
  assert.strictEqual(png.readUInt32BE(16), SIZE); assert.strictEqual(png[24], 8); assert.strictEqual(png[25], 0);
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(SIZE * SIZE);
  for (let r = 0; r < SIZE; r++) raw.copy(out, r * SIZE, r * (SIZE + 1) + 1, (r + 1) * (SIZE + 1));
  return out;
}

async function run(name) {
  const server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(d); } });
  }).listen(0);
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
    await page.route('**/tile.openstreetmap.org/**', (r) => r.abort());
    const seen = [];
    await page.route(/overpass/, (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      seen.push(r.request().url());
      if (name === 'down') return r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'busy' });
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(__dirname, 'fixtures/overpass-louise.json')) });
    });
    const files = {};
    page.on('download', async (d) => { const b = fs.readFileSync(await d.path()), n = d.suggestedFilename(); if (n.endsWith('.zip')) Object.assign(files, readZip(b)); else files[n] = b; });
    await page.goto('http://localhost:' + server.address().port + '/index.html');
    await page.check('input[value=unity]');
    await page.evaluate((c) => {
      const d = c.km * 500 / 111320, dl = d / Math.cos(c.lat * Math.PI / 180);
      window.state.bounds = L.latLngBounds([c.lat - d, c.lng - dl], [c.lat + d, c.lng + dl]);
    }, C);
    await page.selectOption('#size', String(SIZE));
    await page.click('#export');
    const t = Date.now();
    while (!files['CREDITS.txt']) {
      if (Date.now() - t > 48000) throw new Error('timeout; status: ' + await page.locator('#status').textContent());
      await page.waitForTimeout(500);
    }
    if (name === 'down') {
      assert(files['heightmap.raw'], 'zip still has heights');
      assert(/OpenStreetMap masks/.test(files['FAILED.txt'].toString()), 'FAILED.txt names OpenStreetMap masks');
      assert(!NAMES.some((n) => files[n]), 'no OSM images');
      assert.strictEqual(seen.length, 2, 'both Overpass URLs tried');
      console.log('FAILED.txt:', files['FAILED.txt'].toString().trim().split('\n').filter((l) => /OpenStreetMap/.test(l)).join(' | '));
      return;
    }
    assert.strictEqual(seen.length, 1, 'one Overpass call');
    NAMES.forEach((n) => assert(files[n], n + ' in zip'));
    assert(/© OpenStreetMap contributors, ODbL/.test(files['CREDITS.txt'].toString()), 'OSM credit');
    const img = {}; NAMES.forEach((n) => { img[n] = grey8(files[n]); });
    let bad = 0;
    for (let i = 0; i < SIZE * SIZE; i++) { let k = 0; for (let m = 0; m < 6; m++) { const v = img[NAMES[m]][i]; assert(v === 0 || v === 255, 'mask is 0/255'); if (v === 255) k++; } if (k !== 1) bad++; }
    assert.strictEqual(bad, 0, bad + ' pixels not in exactly one mask');
    assert(img['roads.png'].some((v) => v), 'roads.png non-zero'); assert(img['rivers.png'].some((v) => v), 'rivers.png non-zero');
    const res = await page.evaluate(async ({ jpg, water, S }) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(jpg)], { type: 'image/jpeg' })), cx = new OffscreenCanvas(S, S).getContext('2d');
      cx.drawImage(bmp, 0, 0); const d = cx.getImageData(0, 0, S, S).data; let lake = 0, both = 0;
      for (let i = 0; i < S * S; i++) if (d[i * 4 + 2] > d[i * 4] + 20 && d[i * 4 + 1] > d[i * 4] + 20) { lake++; if (water[i]) both++; }
      return { lake, both };
    }, { jpg: Array.from(files['colour.jpg']), water: Array.from(img['masks/water.png']), S: SIZE });
    console.log('colour.jpg lake pixels', res.lake, '| covered by water.png', (res.both / res.lake * 100).toFixed(1) + '%');
    assert(res.both / res.lake >= 0.85, 'water overlap');
    const T = 512, sheet = new Uint8Array(T * 4 * T * 2);
    NAMES.forEach((n, k) => { const ox = (k % 4) * T, oy = Math.floor(k / 4) * T; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) sheet[(oy + y) * T * 4 + ox + x] = img[n][(y * 2) * SIZE + x * 2]; });
    const png = await page.evaluate(async ({ s, w, h }) => {
      const cv = new OffscreenCanvas(w, h), cx = cv.getContext('2d'), im = cx.createImageData(w, h);
      for (let i = 0; i < w * h; i++) im.data.set([s[i], s[i], s[i], 255], i * 4);
      cx.putImageData(im, 0, 0); return Array.from(new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer()));
    }, { s: Array.from(sheet), w: T * 4, h: T * 2 });
    fs.writeFileSync(path.join(qa, 'louise-masks.png'), Buffer.from(png));
  } finally { await browser.close(); server.close(); }
}

(async () => {
  const name = process.argv[2];
  if (!/^(louise|down)$/.test(name)) throw new Error('usage: node tests/osm.test.js louise|down');
  await run(name);
  console.log('osm.test.js ' + name + ': passed');
})().catch((e) => { console.error(e); process.exit(1); });
