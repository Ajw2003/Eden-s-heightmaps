// Live test (network): usage `node tests/countries.test.js nl|sea|ch`. nl = Utrecht 1 km box, export with Netherlands aerial photo ON and OFF; sea = no toggles; ch = Switzerland disabled.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const readZip = require('./zip-read.js');

const root = path.resolve(__dirname, '..'), qa = path.join(root, 'docs/qa/one-package');
const CASES = {
  nl: { lat: 52.0907, lng: 5.1214, km: 1, ids: ['nl'] },
  sea: { lat: 54.5, lng: 3.0, km: 1, ids: [] },
  ch: { lat: 46.948, lng: 7.447, km: 1, ids: ['fr', 'ch'] } // France's rough box also reaches Bern
};
const SIZE = 1025;

async function run(name) {
  const c = CASES[name];
  const server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(d); } });
  }).listen(0);
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
    await page.route('**/tile.openstreetmap.org/**', (r) => r.abort());
    await page.route(/overpass/, (r) => r.abort()); // OSM masks are tested in osm.test.js; Overpass is unreachable from the sandbox and would stall these runs
    let files = {};
    page.on('download', async (d) => { const b = fs.readFileSync(await d.path()), n = d.suggestedFilename(); if (n.endsWith('.zip')) Object.assign(files, readZip(b)); else files[n] = b; });
    await page.goto('http://localhost:' + server.address().port + '/index.html');
    await page.check('input[value=unity]');
    await page.evaluate((c) => {
      const d = c.km * 500 / 111320, dl = d / Math.cos(c.lat * Math.PI / 180);
      window.state.bounds = L.latLngBounds([c.lat - d, c.lng - dl], [c.lat + d, c.lng + dl]);
      window.refreshReadout();
    }, c);
    await page.selectOption('#size', String(SIZE));
    const shown = await page.$$eval('#countrylist input', (els) => els.map((e) => ({ id: e.value, checked: e.checked, disabled: e.disabled, label: e.closest('label').textContent.trim(), desc: e.getAttribute('aria-describedby') && document.getElementById(e.getAttribute('aria-describedby')).textContent })));
    assert.deepStrictEqual(shown.map((s) => s.id), c.ids, 'toggles shown: ' + JSON.stringify(shown));
    assert.strictEqual(await page.isVisible('#countries'), c.ids.length > 0, 'group visibility');
    if (name === 'sea') { console.log('sea: no country toggles shown'); return; }
    if (name === 'ch') {
      const ch = shown.find((x) => x.id === 'ch');
      assert(ch.disabled && !ch.checked && /Licence not yet confirmed/.test(ch.desc), JSON.stringify(ch));
      console.log('ch: Switzerland shown disabled:', ch.desc); return;
    }
    assert(shown[0].checked && !shown[0].disabled, 'Netherlands checked by default');
    async function doExport(on) {
      files = {};
      await page.setChecked('#country-nl', on);
      await page.click('#export');
      const t = Date.now();
      while (!files['CREDITS.txt'] || !files['terrain-settings.txt']) {
        if (Date.now() - t > 22000) throw new Error('timeout; status: ' + await page.locator('#status').textContent());
        await page.waitForTimeout(500);
      }
      return files;
    }
    const on = await doExport(true), off = await doExport(false);
    fs.mkdirSync(qa, { recursive: true });
    fs.writeFileSync(path.join(qa, 'nl-on.jpg'), on['colour.jpg']); fs.writeFileSync(path.join(qa, 'nl-off.jpg'), off['colour.jpg']);
    assert(!on['colour.jpg'].equals(off['colour.jpg']), 'colour.jpg differs');
    assert(/Beeldmateriaal\.nl, CC BY 4\.0/.test(on['CREDITS.txt'].toString()), 'credit when ON');
    assert(!/Beeldmateriaal/.test(off['CREDITS.txt'].toString()), 'no credit when OFF');
    console.log(on['terrain-settings.txt'].toString().split('\n').filter((l) => /Colour source/.test(l)).join(''), '| FAILED.txt ON:', on['FAILED.txt'] ? on['FAILED.txt'].toString().trim() : 'none');
    assert(/Colour source: .*Netherlands aerial photo/.test(on['terrain-settings.txt'].toString()), 'Colour source line');
    // mean absolute Laplacian of luminance, decoded in the page
    const lap = await page.evaluate(async ({ a, b, S }) => {
      async function m(arr) {
        const bmp = await createImageBitmap(new Blob([new Uint8Array(arr)], { type: 'image/jpeg' })), cv = new OffscreenCanvas(S, S), x = cv.getContext('2d');
        x.drawImage(bmp, 0, 0); const d = x.getImageData(0, 0, S, S).data, L = new Float32Array(S * S);
        for (let i = 0; i < S * S; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        let s = 0, n = 0;
        for (let y = 1; y < S - 1; y++) for (let q = 1; q < S - 1; q++) { const i = y * S + q; s += Math.abs(4 * L[i] - L[i - 1] - L[i + 1] - L[i - S] - L[i + S]); n++; }
        return s / n;
      }
      return { on: await m(a), off: await m(b) };
    }, { a: Array.from(on['colour.jpg']), b: Array.from(off['colour.jpg']), S: SIZE });
    console.log('mean abs Laplacian ON', lap.on.toFixed(2), 'OFF', lap.off.toFixed(2), 'ratio', (lap.on / lap.off).toFixed(2));
    assert(lap.on >= 1.5 * lap.off, 'ON has at least 1.5x the detail');
  } finally { await browser.close(); server.close(); }
}

(async () => {
  const name = process.argv[2];
  if (!CASES[name]) throw new Error('usage: node tests/countries.test.js nl|sea|ch');
  try { await run(name); } catch (e) { console.log('first attempt failed, retrying once:', e.message); await run(name); }
  console.log('countries.test.js ' + name + ': passed');
})().catch((e) => { console.error(e); process.exit(1); });
