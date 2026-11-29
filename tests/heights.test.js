// Live tests (network): usage `node tests/heights.test.js louise|lidar|fuji`; one case per run keeps each under 55 s.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const readZip = require('./zip-read.js');

const root = path.resolve(__dirname, '..'), qa = path.join(root, 'docs/qa/one-package');
const CASES = {
  louise: { lat: 51.4166, lng: -116.2177, km: 2.3, engine: 'unity', size: 2049, src: /Height source: MRDEM 30 m/, out: 'louise-hillshade.png' },
  lidar: { lat: 54.7283, lng: -119.1938, km: 5, engine: 'unity', size: 1025, src: /Height source: 1 m lidar/, out: 'lidar-preview.png' },
  fuji: { lat: 35.3606, lng: 138.7274, km: 10, engine: 'unity', size: 513, src: /Height source: Terrain Tiles zoom/, fuji: true }
};

async function run(c) {
  const server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(d); } });
  }).listen(0);
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
    await page.route('**/tile.openstreetmap.org/**', (r) => r.abort());
    await page.route(/overpass/, (r) => r.abort()); // OSM masks are tested in osm.test.js; Overpass is unreachable from the sandbox and would stall these runs
    const files = {};
    page.on('download', async (d) => { const b = fs.readFileSync(await d.path()), n = d.suggestedFilename(); if (n.endsWith('.zip')) { files.zipName = n; Object.assign(files, readZip(b)); } else files[n] = b; });
    await page.goto('http://localhost:' + server.address().port + '/index.html');
    await page.check(`input[value=${c.engine}]`);
    await page.evaluate((c) => {
      const d = c.km * 500 / 111320, dl = d / Math.cos(c.lat * Math.PI / 180); // km is the full side
      window.state.bounds = L.latLngBounds([c.lat - d, c.lng - dl], [c.lat + d, c.lng + dl]);
    }, c);
    await page.selectOption('#size', String(c.size));
    await page.click('#export');
    const t = Date.now();
    while (!files['preview.png'] || !files['terrain-settings.txt']) {
      if (Date.now() - t > 45000) throw new Error('timeout; status: ' + await page.locator('#status').textContent());
      await page.waitForTimeout(500);
    }
    assert(/\.zip$/.test(files.zipName) && files['CREDITS.txt'], 'zip has CREDITS.txt');
    if (!c.fuji) assert(/CanElevation/.test(files['CREDITS.txt'].toString()), 'NRCan credit');
    const txt = files['terrain-settings.txt'].toString();
    assert(c.src.test(txt), 'source line: ' + txt.split('\n').filter((l) => /Height source|Warn|^  /.test(l)).slice(0, 12).join(' | '));
    if (c.fuji) { const hi = +/Highest point: ([\d.]+) m/.exec(txt)[1]; assert(Math.abs(hi - 3776) < 50, 'highest ' + hi); }
    if (c.out) { fs.mkdirSync(qa, { recursive: true }); fs.writeFileSync(path.join(qa, c.out), files['preview.png']); }
    console.log(txt.split('\n').filter((l) => /Height source|Highest|Lowest|Open Government/.test(l)).join('; '), `(${Date.now() - t} ms after click)`);
  } finally { await browser.close(); server.close(); }
}

(async () => {
  const name = process.argv[2];
  if (!CASES[name]) throw new Error('usage: node tests/heights.test.js louise|lidar|fuji');
  try { await run(CASES[name]); } catch (e) { console.log('first attempt failed, retrying once:', e.message); await run(CASES[name]); }
  console.log('heights.test.js ' + name + ': passed');
})().catch((e) => { console.error(e); process.exit(1); });
