const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readZip = require('./zip-read.js');

function blankPng() {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([o, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 200, 215, 200]))), chunk('IEND', Buffer.alloc(0))]);
}

(async () => {
  const root = path.resolve(__dirname, '..');
  const qa = path.join(root, 'docs/qa/heightmap-exporter');
  fs.mkdirSync(qa, { recursive: true });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
  await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: blankPng() }));
  await page.route(/overpass/, (r) => r.fulfill({ contentType: 'application/json', body: '{"elements":[]}' })); // Overpass is unreachable from the sandbox
  const files = {};
  page.on('download', async (d) => { const p = await d.path(), b = fs.readFileSync(p), n = d.suggestedFilename(); if (n.endsWith('.zip')) { files.zipName = n; Object.assign(files, readZip(b)); } else files[n] = b; });
  await page.goto('file://' + path.join(root, 'index.html'));

  // set engine, then box, then size (the size change re-enables Export)
  async function setup(engine, size, halfSideKm) {
    await page.check(`input[value=${engine}]`);
    await page.evaluate((km) => {
      const lat = 35.3606, lng = 138.7274, d = km * 1000 / 111320, dl = d / Math.cos(lat * Math.PI / 180);
      window.state.bounds = L.latLngBounds([lat - d, lng - dl], [lat + d, lng + dl]);
    }, halfSideKm);
    await page.selectOption('#size', String(size));
  }
  async function waitFiles(names, ms) {
    const t = Date.now();
    while (!names.every((n) => files[n])) { if (Date.now() - t > ms) throw new Error('timeout waiting for ' + names); await page.waitForTimeout(500); }
  }

  await setup('unity', 513, 5);
  await page.click('#export');
  assert(await page.locator('#export').isDisabled(), 'button disabled while running');
  await waitFiles(['heightmap.raw', 'terrain-settings.txt', 'preview.png', 'CREDITS.txt'], 120000);
  assert(/^35\.36\d_138\.727-unity-513\.zip$/.test(files.zipName), files.zipName);
  assert(!files['FAILED.txt'], 'no FAILED.txt when nothing failed: ' + (files['FAILED.txt'] || ''));
  assert(files['roads.png'] && files['masks/water.png'], 'masks in the full export');
  assert(/Terrain Tiles on AWS/.test(files['CREDITS.txt'].toString()));
  assert.strictEqual(files['heightmap.raw'].length, 513 * 513 * 2);
  const txt = files['terrain-settings.txt'].toString();
  const hi = +/Highest point: ([\d.]+) m/.exec(txt)[1];
  assert(Math.abs(hi - 3776) < 50, 'highest ' + hi);
  fs.writeFileSync(path.join(qa, 'fuji-preview.png'), files['preview.png']);
  await page.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 30000 });
  await page.screenshot({ path: path.join(qa, 'export-done.png') });
  console.log('Fuji highest point:', hi, 'm; raw bytes', files['heightmap.raw'].length);

  // Include tick boxes: all off disables Export; heightmap and masks off leaves them out of the zip.
  for (const k of ['heightmap', 'colour', 'masks']) await page.uncheck('#inc-' + k);
  assert(await page.locator('#export').isDisabled(), 'Export disabled with nothing ticked');
  await page.check('#inc-colour');
  assert(!(await page.locator('#export').isDisabled()), 'Export enabled with colour ticked');
  for (const n of Object.keys(files)) delete files[n];
  await page.click('#export');
  await waitFiles(['terrain-settings.txt', 'CREDITS.txt'], 120000);
  assert(!files['heightmap.raw'], 'heightmap.raw left out');
  assert(!Object.keys(files).some((n) => /^masks\/|roads\.png|rivers\.png/.test(n)), 'masks left out: ' + Object.keys(files));
  console.log('Colour-only zip holds:', Object.keys(files).filter((n) => n !== 'zipName').join(', '));
  await page.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 60000 });
  for (const k of ['heightmap', 'masks']) await page.check('#inc-' + k);

  await setup('unreal', 1009, 5);
  await page.click('#export');
  await waitFiles(['heightmap.png'], 120000);
  assert(/-unreal-1009\.zip$/.test(files.zipName), files.zipName);
  const p = files['heightmap.png'];
  assert.deepStrictEqual([...p.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.strictEqual(p[24], 16); assert.strictEqual(p[25], 0);
  assert.strictEqual(p.readUInt32BE(16), 1009);
  console.log('Unreal png ok, 16-bit, 1009 wide');

  await page.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 60000 });
  await setup('unreal', 8129, 100);
  await page.click('#export');
  await page.waitForFunction(() => /coarser data was used/.test(document.getElementById('status').textContent), null, { timeout: 30000 });
  console.log('Warning shown:', await page.locator('#status').textContent());
  await browser.close();
  console.log('export.test.js: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
