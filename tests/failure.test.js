// Forced failure: the preview step throws; the zip must still download and FAILED.txt must name it.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const readZip = require('./zip-read.js');

(async () => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await page.route('**/tile.openstreetmap.org/**', (r) => r.abort());
  await page.route(/overpass/, (r) => r.fulfill({ contentType: 'application/json', body: '{"elements":[]}' })); // Overpass is unreachable from the sandbox
  const got = [];
  page.on('download', async (d) => { got.push([d.suggestedFilename(), fs.readFileSync(await d.path())]); });
  await page.goto('file://' + path.join(root, 'index.html'));
  await page.evaluate(() => { window.__failSource = 'preview'; const lat = 35.3606, lng = 138.7274, d = 2000 / 111320, dl = d / Math.cos(lat * Math.PI / 180); window.state.bounds = L.latLngBounds([lat - d, lng - dl], [lat + d, lng + dl]); });
  await page.selectOption('#size', '513');
  await page.click('#export');
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById('status').textContent), null, { timeout: 45000 });
  await page.waitForTimeout(1000);
  const st = await page.locator('#status').textContent();
  assert(/Estimated download: \d+ MB/.test(st), st);
  assert.strictEqual(got.length, 1, 'one download: ' + got.map((g) => g[0]));
  const z = readZip(got[0][1]);
  assert(got[0][0].endsWith('.zip'));
  assert(z['heightmap.raw'] && z['terrain-settings.txt'] && z['CREDITS.txt'] && !z['preview.png']);
  assert(/^preview: forced failure/m.test(z['FAILED.txt'].toString()), z['FAILED.txt'] && z['FAILED.txt'].toString());
  await browser.close();
  console.log('failure.test.js: all passed;', got[0][0], Object.keys(z).join(','));
})().catch((e) => { console.error(e); process.exit(1); });
