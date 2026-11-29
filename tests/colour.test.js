// Live test (network): usage `node tests/colour.test.js louise|big`. louise = 2.3 km Lake Louise box (checks + alignment); big = 10 km box, timing only.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const readZip = require('./zip-read.js');

const root = path.resolve(__dirname, '..'), qa = path.join(root, 'docs/qa/one-package');
const CASES = { louise: { lat: 51.4166, lng: -116.2177, km: 2.3 }, big: { lat: 51.4166, lng: -116.2177, km: 10, timing: true } };
const SIZE = 1025;

function jpegSize(b) { // parse SOF marker
  for (let p = 2; p < b.length;) {
    const m = b[p + 1], len = b.readUInt16BE(p + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(p + 5), w: b.readUInt16BE(p + 7) };
    p += 2 + len;
  }
  throw new Error('no SOF');
}

async function run(c) {
  const server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(d); } });
  }).listen(0);
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
    await page.route('**/tile.openstreetmap.org/**', (r) => r.abort());
    let colourLog = '';
    page.on('console', (m) => { if (/^Colour time/.test(m.text())) colourLog = m.text(); });
    const files = {};
    page.on('download', async (d) => { const b = fs.readFileSync(await d.path()), n = d.suggestedFilename(); if (n.endsWith('.zip')) Object.assign(files, readZip(b)); else files[n] = b; });
    await page.goto('http://localhost:' + server.address().port + '/index.html');
    await page.check('input[value=unity]');
    await page.evaluate((c) => {
      const d = c.km * 500 / 111320, dl = d / Math.cos(c.lat * Math.PI / 180);
      window.state.bounds = L.latLngBounds([c.lat - d, c.lng - dl], [c.lat + d, c.lng + dl]);
    }, c);
    await page.selectOption('#size', String(SIZE));
    await page.click('#export');
    const t = Date.now();
    while (!files['CREDITS.txt']) {
      if (Date.now() - t > 48000) throw new Error('timeout; status: ' + await page.locator('#status').textContent());
      await page.waitForTimeout(500);
    }
    console.log(colourLog || 'no colour time logged', '| FAILED.txt:', files['FAILED.txt'] ? files['FAILED.txt'].toString().trim() : 'none');
    assert(files['colour.jpg'], 'colour.jpg in zip');
    const sz = jpegSize(files['colour.jpg']);
    assert.deepStrictEqual(sz, { w: SIZE, h: SIZE }, 'colour.jpg size');
    assert(/Contains modified Copernicus Sentinel data \d{4}/.test(files['CREDITS.txt'].toString()), 'Copernicus credit');
    if (c.timing) return;
    fs.mkdirSync(qa, { recursive: true });
    fs.writeFileSync(path.join(qa, 'louise-colour.jpg'), files['colour.jpg']);
    // alignment: lake from colour (blue-green dominant) vs lake from heightmap (lowest +-1 m)
    const txt = files['terrain-settings.txt'].toString(), lo = +/Lowest point: (-?[\d.]+) m/.exec(txt)[1], hi = +/Highest point: (-?[\d.]+) m/.exec(txt)[1];
    const raw = files['heightmap.raw'], thr = Math.ceil(1 / (hi - lo) * 65535);
    const hm = new Uint8Array(SIZE * SIZE); // north-first
    for (let r = 0; r < SIZE; r++) for (let q = 0; q < SIZE; q++) hm[(SIZE - 1 - r) * SIZE + q] = raw.readUInt16LE((r * SIZE + q) * 2) <= thr ? 1 : 0;
    const res = await page.evaluate(async ({ jpg, hm, S }) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(jpg)], { type: 'image/jpeg' })), cv = new OffscreenCanvas(S, S), x = cv.getContext('2d');
      x.drawImage(bmp, 0, 0); const d = x.getImageData(0, 0, S, S).data, lake = new Uint8Array(S * S);
      let sx = 0, sy = 0, n = 0, hx = 0, hy = 0, hn = 0;
      for (let i = 0; i < S * S; i++) {
        if (d[i * 4 + 2] > d[i * 4] + 20 && d[i * 4 + 1] > d[i * 4] + 20) { lake[i] = 1; sx += i % S; sy += Math.floor(i / S); n++; }
        if (hm[i]) { hx += i % S; hy += Math.floor(i / S); hn++; }
      }
      const o = new OffscreenCanvas(S * 2, S), ox = o.getContext('2d'); ox.drawImage(bmp, 0, 0);
      const im = ox.createImageData(S, S);
      for (let i = 0; i < S * S; i++) { const a = lake[i], b = hm[i]; im.data.set([b ? 255 : 0, a ? 255 : 0, 0, 255], i * 4); } // red = heightmap lowest, green = colour lake, yellow = both
      ox.putImageData(im, S, 0);
      const png = new Uint8Array(await (await o.convertToBlob({ type: 'image/png' })).arrayBuffer());
      return { colour: [sx / n, sy / n, n], height: [hx / hn, hy / hn, hn], png: Array.from(png) };
    }, { jpg: Array.from(files['colour.jpg']), hm: Array.from(hm), S: SIZE });
    fs.writeFileSync(path.join(qa, 'louise-align.png'), Buffer.from(res.png));
    const dist = Math.hypot(res.colour[0] - res.height[0], res.colour[1] - res.height[1]) / SIZE;
    console.log('lake centroid from colour (x,y,px):', res.colour.map((v) => v.toFixed(1)).join(','), '| from heightmap:', res.height.map((v) => v.toFixed(1)).join(','), '| offset', (dist * 100).toFixed(2) + '% of image');
    assert(res.colour[2] > 500 && res.height[2] > 500, 'lake pixels found');
    assert(dist < 0.02, 'centroid offset ' + dist);
  } finally { await browser.close(); server.close(); }
}

(async () => {
  const name = process.argv[2];
  if (!CASES[name]) throw new Error('usage: node tests/colour.test.js louise|big');
  try { await run(CASES[name]); } catch (e) { console.log('first attempt failed, retrying once:', e.message); await run(CASES[name]); }
  console.log('colour.test.js ' + name + ': passed');
})().catch((e) => { console.error(e); process.exit(1); });
