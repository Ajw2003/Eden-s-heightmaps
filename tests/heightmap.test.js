const assert = require('assert');
const zlib = require('zlib');
const H = require('../heightmap.js');

(async () => {
  assert.strictEqual(H.decodeTerrarium(128, 0, 0), 0);
  assert.strictEqual(H.decodeTerrarium(130, 5, 128), 2 * 256 + 5 + 0.5);
  assert.strictEqual(H.decodeTerrarium(0, 0, 0), -32768);

  // linear ramp value = 3*i + 5*j at grid index (i,j); pixel centres sit at +0.5
  const W = 600, Hh = 600, grid = new Float32Array(W * Hh);
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) grid[j * W + i] = 3 * i + 5 * j;
  const z = 10, b = { north: 35.4, south: 35.3, west: 138.7, east: 138.8 };
  const nw = H.lngLatToPixel(b.west, b.north, z), se = H.lngLatToPixel(b.east, b.south, z);
  const ox = Math.floor(nw.x) - 50, oy = Math.floor(nw.y) - 50, size = 9;
  const out = H.sampleGrid(grid, W, Hh, ox, oy, b, z, size);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    const gx = nw.x + (se.x - nw.x) * c / (size - 1) - ox - 0.5, gy = nw.y + (se.y - nw.y) * r / (size - 1) - oy - 0.5;
    assert(Math.abs(out[r * size + c] - (3 * gx + 5 * gy)) < 0.05, `ramp ${r},${c}`);
  }
  assert(out[0] < out[size * size - 1], 'row 0 is north (smaller y)');

  // UTM zone 11N, lat 51.4166 lon -116.2177. Independent reference (Snyder's classical series in Python, not Krueger): E 554400.265, N 5696444.360
  const utmF = H.UTM.forward(-116.2177, 51.4166, 11, false);
  assert(Math.abs(utmF.x - 554400.265) < 0.05 && Math.abs(utmF.y - 5696444.360) < 0.05, 'UTM forward ' + utmF.x + ',' + utmF.y);
  [[-116.2177, 51.4166, 11, false], [151.2, -33.9, 56, true], [-117.1, 0.5, 11, false]].forEach(([lo, la, z, s]) => {
    const p = H.UTM.forward(lo, la, z, s), q = H.UTM.inverse(p.x, p.y, z, s), p2 = H.UTM.forward(q.lon, q.lat, z, s);
    assert(Math.hypot(p.x - p2.x, p.y - p2.y) < 0.01 && Math.abs(q.lon - lo) < 1e-7 && Math.abs(q.lat - la) < 1e-7, 'UTM round trip ' + lo + ',' + la);
  });
  assert.deepStrictEqual(H.UTM.zoneOfEpsg(32611), { zone: 11, south: false }); assert.deepStrictEqual(H.UTM.zoneOfEpsg(32756), { zone: 56, south: true });
  // LCC EPSG:3979 forward check and round trip
  const f = H.LCC.forward(-116.2177, 51.4166);
  assert(Math.abs(f.x + 1436281) < 1 && Math.abs(f.y - 509413) < 1, 'LCC forward ' + f.x + ',' + f.y);
  const inv = H.LCC.inverse(f.x, f.y);
  assert(Math.abs(inv.lon + 116.2177) < 1e-8 && Math.abs(inv.lat - 51.4166) < 1e-8, 'LCC inverse');
  // bicubic reproduces a ramp exactly, and NaN poisons only its neighbourhood
  const rg = new Float32Array(100).map((_, i) => 2 * (i % 10) + 7 * Math.floor(i / 10));
  assert(Math.abs(H.bicubic(rg, 10, 10, 4.3, 5.6) - (2 * 4.3 + 7 * 5.6)) < 1e-4, 'bicubic ramp');
  rg[0] = NaN; assert(isNaN(H.bicubic(rg, 10, 10, 1.5, 1.5)) && !isNaN(H.bicubic(rg, 10, 10, 6.5, 6.5)), 'bicubic NaN');
  const tz = H.pickTerrariumZoom({ north: 35.4, south: 35.3, west: 138.7, east: 138.8 });
  assert.strictEqual(tz.zoom, 12, 'Fuji terrarium zoom');

  const z0 = H.pickZoom({ north: 35.4, south: 35.3, west: 138.7, east: 138.8 }, 513);
  assert(z0.zoom >= 10 && z0.zoom <= 15 && !z0.steppedDown);
  assert(H.pickZoom({ north: 36, south: 34, west: 137, east: 139 }, 8129).steppedDown);

  const cl = H.classifyOsm;
  assert.deepStrictEqual([{ natural: 'water' }, { waterway: 'riverbank' }, { landuse: 'reservoir' }, { natural: 'glacier' }, { natural: 'scree' }, { landuse: 'quarry' }, { landuse: 'retail' }, { landuse: 'forest' }, { natural: 'scrub' }, { natural: 'wetland' }, { landuse: 'vineyard' }, { leisure: 'park' }, { amenity: 'school' }].map(cl),
    ['water', 'water', 'water', 'snow_ice', 'bare_rock', 'bare_rock', 'built_up', 'forest', 'forest', 'grass_fields', 'grass_fields', 'grass_fields', null]);
  assert.deepStrictEqual(H.osmLine({ highway: 'secondary' }), { kind: 'roads', m: 10 }); assert.deepStrictEqual(H.osmLine({ waterway: 'stream' }), { kind: 'rivers', m: 3 }); assert.strictEqual(H.osmLine({ highway: 'bus_stop' }), null);

  const n = H.normalise(new Float32Array([10, 20, 30]));
  assert.deepStrictEqual([...n.u16], [0, 32768, 65535]); assert.strictEqual(n.lowest, 10); assert.strictEqual(n.highest, 30);
  const flat = H.normalise(new Float32Array([7, 7, 7]));
  assert.deepStrictEqual([...flat.u16], [0, 0, 0]); assert.strictEqual(flat.lowest, 7); assert.strictEqual(flat.highest, 7);

  const u = new Uint16Array([0x0102, 0x0304, 0x0506, 0x0708]); // rows: [a b] north, [c d] south
  assert.deepStrictEqual([...H.encodeRaw(u, 2, false)], [2, 1, 4, 3, 6, 5, 8, 7]);
  assert.deepStrictEqual([...H.encodeRaw(u, 2, true)], [6, 5, 8, 7, 2, 1, 4, 3]);

  const sz = 37, px = new Uint16Array(sz * sz).map((_, i) => (i * 2654435761) >>> 16);
  const png = Buffer.from(await H.encodePng16(px, sz));
  assert.deepStrictEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let off = 8, idat = [], ihdr;
  while (off < png.length) {
    const len = png.readUInt32BE(off), type = png.toString('latin1', off + 4, off + 8), data = png.subarray(off + 8, off + 8 + len);
    assert.strictEqual(png.readUInt32BE(off + 8 + len), zlib.crc32(png.subarray(off + 4, off + 8 + len)), 'CRC ' + type);
    if (type === 'IHDR') ihdr = data;
    if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  assert.strictEqual(ihdr.readUInt32BE(0), sz); assert.strictEqual(ihdr.readUInt32BE(4), sz);
  assert.strictEqual(ihdr[8], 16); assert.strictEqual(ihdr[9], 0);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  for (let r = 0; r < sz; r++) {
    assert.strictEqual(raw[r * (sz * 2 + 1)], 0, 'filter byte');
    for (let c = 0; c < sz; c++) assert.strictEqual(raw.readUInt16BE(r * (sz * 2 + 1) + 1 + c * 2), px[r * sz + c]);
  }

  const t = H.settingsText({ engine: 'unreal', size: 1009, lowest: 100, highest: 612, sideMetres: 10080, bounds: b, zoom: 12, warnings: ['W1'] });
  assert(/Scale X = Y: 1000\.00/.test(t) && /Scale Z: 100\.00/.test(t) && /W1/.test(t) && /Terrain Tiles on AWS/.test(t));
  // makeZip: parse with Node reader and with python zipfile
  const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), readZip = require('./zip-read.js');
  const inFiles = [{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'masks/ü.png', data: Uint8Array.from({ length: 1000 }, (_, i) => i * 7 & 255) }, { name: 'empty', data: new Uint8Array(0) }];
  const zb = Buffer.from(H.makeZip(inFiles)), rz = readZip(zb);
  assert.deepStrictEqual(Object.keys(rz), ['a.txt', 'masks/ü.png', 'empty']);
  inFiles.forEach((f) => assert(Buffer.from(f.data).equals(rz[f.name]), 'node content ' + f.name));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), zp = path.join(tmp, 't.zip');
  fs.writeFileSync(zp, zb);
  const py = cp.execFileSync('python3', ['-I', '-c', 'import sys,zipfile,hashlib,json\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({i.filename:hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist()}))', zp]).toString();
  const got = JSON.parse(py);
  inFiles.forEach((f) => assert.strictEqual(got[f.name], require('crypto').createHash('sha256').update(f.data).digest('hex'), 'python content ' + f.name));
  fs.rmSync(tmp, { recursive: true });
  console.log('heightmap.test.js: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
