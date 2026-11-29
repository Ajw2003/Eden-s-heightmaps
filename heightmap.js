// Heightmap export: fetch Terrarium tiles, stitch, resample, write files. Classic script, works from file://.
(function () {
  var TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  var SATELLITE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  var SATELLITE_MAX_ZOOM = 18, SATELLITE_MAX_SIZE = 4096;
  var PROTOTYPE_NOTE = 'Prototyping only: Esri imagery may not ship in a game you sell.';
  var SATELLITE_CREDIT = 'Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
  var COLOUR_MAX = 8192;      // colour image side cap (colour itself arrives in #11)
  var NRCAN_ZIP_CREDIT = 'Contains information licensed under the Open Government Licence \u2013 Canada (NRCan CanElevation)';
  var MAX_ZOOM = 15;          // finest zoom the data has
  var MAX_TILES = 256;        // most tiles one export may fetch
  var DATA_RESOLUTION_M = 30; // source data resolution
  var TARGET_MPP = 30, MIN_MPP = 22; // Terrarium zoom: ground metres per pixel closest to TARGET_MPP, never below MIN_MPP (finer zooms carry 1 m stair steps)
  var CAN_BASE = 'https://canelevation-dem.s3.ca-central-1.amazonaws.com';
  var CAN_INDEX_URL = 'data/canelevation-index.json';
  var CAN_BOX = { south: 41.6, north: 83.2, west: -141.1, east: -52.6 }; // MRDEM-30 coverage test
  var NRCAN_CREDIT = 'Contains information licensed under the Open Government Licence \u2013 Canada';
  var M_PER_DEG = 111320;     // same spherical approximation as index.html
  var CREDITS = 'Elevation data: Terrain Tiles on AWS (Mapzen/Tilezen), including SRTM (NASA), GMTED2010 and 3DEP (USGS), ETOPO1 (NOAA), EU-DEM (Copernicus) and others. Full list: https://github.com/tilezen/joerd/blob/master/docs/attribution.md';

  function decodeTerrarium(r, g, b) { return r * 256 + g + b / 256 - 32768; }

  function lngLatToPixel(lng, lat, z) {
    var s = 256 * Math.pow(2, z), rad = lat * Math.PI / 180;
    return {
      x: (lng + 180) / 360 * s,
      y: (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * s
    };
  }

  function tileRange(bounds, zoom) {
    var nw = lngLatToPixel(bounds.west, bounds.north, zoom), se = lngLatToPixel(bounds.east, bounds.south, zoom);
    var max = Math.pow(2, zoom) - 1;
    function t(v) { return Math.min(max, Math.max(0, Math.floor(v / 256))); }
    return { x0: t(nw.x), x1: t(se.x), y0: t(nw.y), y1: t(se.y) };
  }
  function tileCount(bounds, zoom) {
    var r = tileRange(bounds, zoom);
    return (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
  }

  function sideMetres(bounds) { return (bounds.north - bounds.south) * M_PER_DEG; }

  function pickZoom(bounds, size, maxZoom) {
    maxZoom = maxZoom || MAX_ZOOM;
    var mpp = sideMetres(bounds) / (size - 1), cos = Math.cos((bounds.north + bounds.south) / 2 * Math.PI / 180);
    var z = 0;
    while (z < maxZoom && 156543.03392 * cos / Math.pow(2, z) > mpp) z++;
    var steppedDown = false;
    while (z > 0 && tileCount(bounds, z) > MAX_TILES) { z--; steppedDown = true; }
    return { zoom: z, steppedDown: steppedDown };
  }

  // Terrarium zoom whose ground metres per pixel at the box latitude is closest to TARGET_MPP but not below MIN_MPP.
  function pickTerrariumZoom(bounds) {
    var cos = Math.cos((bounds.north + bounds.south) / 2 * Math.PI / 180), z = 0, best = 0;
    for (; z <= MAX_ZOOM; z++) { var m = 156543.03392 * cos / Math.pow(2, z); if (m >= MIN_MPP && Math.abs(m - TARGET_MPP) < Math.abs(156543.03392 * cos / Math.pow(2, best) - TARGET_MPP)) best = z; }
    var steppedDown = false;
    while (best > 0 && tileCount(bounds, best) > MAX_TILES) { best--; steppedDown = true; }
    return { zoom: best, steppedDown: steppedDown };
  }

  // Catmull-Rom through p1..p2 at t in [0,1]; NaN in any input gives NaN.
  function cubic(p0, p1, p2, p3, t) { return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); }
  // Bicubic value at fractional grid position (gx,gy); neighbours past the edge repeat the edge cell.
  function bicubic(grid, w, h, gx, gy) {
    var x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, col = [0, 0, 0, 0];
    for (var j = 0; j < 4; j++) {
      var row = Math.min(h - 1, Math.max(0, y0 - 1 + j)) * w, v = [0, 0, 0, 0];
      for (var i = 0; i < 4; i++) v[i] = grid[row + Math.min(w - 1, Math.max(0, x0 - 1 + i))];
      col[j] = cubic(v[0], v[1], v[2], v[3], fx);
    }
    return cubic(col[0], col[1], col[2], col[3], fy);
  }

  // grid pixel (i,j) is the Mercator pixel (originPx+i, originPy+j); its value sits at the pixel centre. Bicubic.
  function sampleGrid(grid, gridW, gridH, originPx, originPy, bounds, zoom, size) {
    var nw = lngLatToPixel(bounds.west, bounds.north, zoom), se = lngLatToPixel(bounds.east, bounds.south, zoom);
    var out = new Float32Array(size * size);
    for (var r = 0; r < size; r++) {
      var gy = Math.min(gridH - 1, Math.max(0, nw.y + (se.y - nw.y) * r / (size - 1) - originPy - 0.5));
      for (var c = 0; c < size; c++) {
        var gx = Math.min(gridW - 1, Math.max(0, nw.x + (se.x - nw.x) * c / (size - 1) - originPx - 0.5));
        out[r * size + c] = bicubic(grid, gridW, gridH, gx, gy);
      }
    }
    return out;
  }

  // EPSG:3979 (NAD83(CSRS) / Canada Atlas Lambert): LCC 2SP on GRS80, lat1 49, lat2 77, lat0 49, lon0 -95.
  var LCC = (function () {
    var a = 6378137, f = 1 / 298.257222101, e = Math.sqrt(2 * f - f * f), D = Math.PI / 180, lon0 = -95 * D;
    function m(p) { return Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) * Math.sin(p)); }
    function t(p) { return Math.tan(Math.PI / 4 - p / 2) / Math.pow((1 - e * Math.sin(p)) / (1 + e * Math.sin(p)), e / 2); }
    var n = (Math.log(m(49 * D)) - Math.log(m(77 * D))) / (Math.log(t(49 * D)) - Math.log(t(77 * D)));
    var F = m(49 * D) / (n * Math.pow(t(49 * D), n)), rho0 = a * F * Math.pow(t(49 * D), n);
    return {
      forward: function (lon, lat) {
        var rho = a * F * Math.pow(t(lat * D), n), th = n * (lon * D - lon0);
        return { x: rho * Math.sin(th), y: rho0 - rho * Math.cos(th) };
      },
      inverse: function (x, y) {
        var rho = Math.sqrt(x * x + (rho0 - y) * (rho0 - y)), tt = Math.pow(rho / (a * F), 1 / n), p = Math.PI / 2 - 2 * Math.atan(tt);
        for (var i = 0; i < 8; i++) p = Math.PI / 2 - 2 * Math.atan(tt * Math.pow((1 - e * Math.sin(p)) / (1 + e * Math.sin(p)), e / 2));
        return { lon: (Math.atan2(x, rho0 - y) / n + lon0) / D, lat: p / D };
      }
    };
  })();

  function normalise(heights) {
    var lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < heights.length; i++) { if (heights[i] < lo) lo = heights[i]; if (heights[i] > hi) hi = heights[i]; }
    var span = hi - lo, u16 = new Uint16Array(heights.length);
    if (span > 0) for (i = 0; i < heights.length; i++) u16[i] = Math.round((heights[i] - lo) / span * 65535);
    return { u16: u16, lowest: lo, highest: hi };
  }

  function encodeRaw(u16, size, southFirst) {
    var out = new Uint8Array(u16.length * 2);
    for (var r = 0; r < size; r++) {
      var src = southFirst ? size - 1 - r : r;
      for (var c = 0; c < size; c++) {
        var v = u16[src * size + c], o = (r * size + c) * 2;
        out[o] = v & 255; out[o + 1] = v >> 8;
      }
    }
    return out;
  }

  var crcTable = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function chunk(type, data) {
    var out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (var i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  }
  async function deflate(bytes) {
    var s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  // STORED zip (no compression). files = [{name, data: Uint8Array}]; names are UTF-8, "dir/x.png" makes folders.
  function makeZip(files) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    function u16(v) { return [v & 255, v >> 8 & 255]; }
    function u32(v) { return [v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24]; }
    files.forEach(function (f) {
      var nm = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
      var common = [].concat(u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(n), u32(n), u16(nm.length), u16(0)); // flags UTF-8, method 0, DOS 1980-01-01
      parts.push(new Uint8Array([0x50, 0x4b, 3, 4].concat(u16(20), common)), nm, f.data);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2].concat(u16(20), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(off))), nm);
      off += 30 + nm.length + n;
    });
    var cdLen = central.reduce(function (a, p) { return a + p.length; }, 0);
    var end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0].concat(u16(files.length), u16(files.length), u32(cdLen), u32(off), u16(0)));
    var all = parts.concat(central, [end]), out = new Uint8Array(all.reduce(function (a, p) { return a + p.length; }, 0)), o = 0;
    all.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }

  async function encodePng16(u16, size) {
    var raw = new Uint8Array(size * (size * 2 + 1)), dv = new DataView(raw.buffer);
    for (var r = 0; r < size; r++) {
      var o = r * (size * 2 + 1); // filter byte 0 already
      for (var c = 0; c < size; c++) dv.setUint16(o + 1 + c * 2, u16[r * size + c]);
    }
    var ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer);
    hv.setUint32(0, size); hv.setUint32(4, size); ihdr[8] = 16; ihdr[9] = 0;
    var parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0))];
    var out = new Uint8Array(parts.reduce(function (n, p) { return n + p.length; }, 0)), off = 0;
    parts.forEach(function (p) { out.set(p, off); off += p.length; });
    return out;
  }

  function settingsText(o) {
    var b = o.bounds, side = o.sideMetres, range = o.highest - o.lowest, f = function (v) { return v.toFixed(1); };
    var L = [
      'Heightmap export',
      'Place bounds: north ' + b.north.toFixed(5) + ', south ' + b.south.toFixed(5) + ', east ' + b.east.toFixed(5) + ', west ' + b.west.toFixed(5),
      'Size: ' + o.size + ' x ' + o.size + ' pixels (tile zoom used: ' + o.zoom + ')',
      'Lowest point: ' + f(o.lowest) + ' m',
      'Highest point: ' + f(o.highest) + ' m',
      'Box side: ' + f(side) + ' m',
      'Height source: ' + (o.heightSource || 'Terrain Tiles zoom ' + o.zoom),
      ''
    ];
    if (o.engine === 'unity') {
      L.push('Unity Terrain settings',
        '  Heightmap Resolution: ' + o.size,
        '  Terrain Width = Length: ' + f(side) + ' m',
        '  Terrain Height: ' + f(range) + ' m',
        '  Import Raw: Depth 16 bit, Byte Order Windows',
        '  Flip Vertically: off (unverified)');
    } else {
      L.push('Unreal Landscape settings',
        '  Scale X = Y: ' + (side / (o.size - 1) * 100).toFixed(2),
        '  Scale Z: ' + (range * 100 / 512).toFixed(2),
        '  Location Z (puts the lowest point at its real height): ' + (o.lowest * 100 + range * 50).toFixed(1) + ' cm (unverified)');
    }
    L.push('');
    if (o.warnings && o.warnings.length) { L.push('Warnings'); o.warnings.forEach(function (w) { L.push('  ' + w); }); L.push(''); }
    if (o.satellite) L.push('Satellite texture', '  satellite.jpg, ' + o.satellite + ' x ' + o.satellite + ' pixels, same box, north up', '  ' + PROTOTYPE_NOTE, '  ' + SATELLITE_CREDIT, '');
    if (o.nrcan) L.push(NRCAN_CREDIT, '');
    L.push(CREDITS, '');
    return L.join('\n');
  }

  // ---- browser only below ----
  function normBounds(b) {
    return b.getNorth ? { north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest() } : b;
  }

  function download(name, data, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }

  async function fetchTile(z, x, y) {
    var name = z + '/' + x + '/' + y;
    var resp;
    try { resp = await fetch(TILE_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y)); }
    catch (e) { throw new Error('Tile ' + name + ' failed to download: ' + e.message); }
    if (!resp.ok) throw new Error('Tile ' + name + ' failed: HTTP ' + resp.status);
    var bmp = await createImageBitmap(await resp.blob(), { colorSpaceConversion: 'none' });
    var cv = new OffscreenCanvas(256, 256), ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, 256, 256).data;
  }

  // Stitch satellite tiles, crop the box region, scale to out x out, return JPEG bytes.
  async function satelliteJpeg(b, out, onProgress) {
    var pz = pickZoom(b, out, SATELLITE_MAX_ZOOM), z = pz.zoom, rg = tileRange(b, z);
    var cv = new OffscreenCanvas((rg.x1 - rg.x0 + 1) * 256, (rg.y1 - rg.y0 + 1) * 256), ctx = cv.getContext('2d');
    var jobs = [], next = 0, done = 0;
    for (var ty = rg.y0; ty <= rg.y1; ty++) for (var tx = rg.x0; tx <= rg.x1; tx++) jobs.push([tx, ty]);
    async function worker() {
      while (next < jobs.length) {
        var j = jobs[next++], name = z + '/' + j[0] + '/' + j[1], resp;
        try { resp = await fetch(SATELLITE_URL.replace('{z}', z).replace('{y}', j[1]).replace('{x}', j[0])); }
        catch (e) { throw new Error('Satellite tile ' + name + ' failed to download: ' + e.message); }
        if (!resp.ok) throw new Error('Satellite tile ' + name + ' failed: HTTP ' + resp.status);
        var bmp;
        try { bmp = await createImageBitmap(await resp.blob()); }
        catch (e) { throw new Error('Satellite tile ' + name + ' could not be decoded'); }
        ctx.drawImage(bmp, (j[0] - rg.x0) * 256, (j[1] - rg.y0) * 256);
        onProgress('Fetching satellite tiles ' + (++done) + '/' + jobs.length);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    var nw = lngLatToPixel(b.west, b.north, z), se = lngLatToPixel(b.east, b.south, z);
    var o = new OffscreenCanvas(out, out), octx = o.getContext('2d');
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(cv, nw.x - rg.x0 * 256, nw.y - rg.y0 * 256, se.x - nw.x, se.y - nw.y, 0, 0, out, out);
    return new Uint8Array(await (await o.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
  }

  async function hillshadePng(heights, size, cell) {
    var step = Math.max(1, Math.ceil(size / 4096)), n = Math.floor((size - 1) / step) + 1, ex = 2; // x2 vertical exaggeration so low relief still reads
    var cv = new OffscreenCanvas(n, n), ctx = cv.getContext('2d'), img = ctx.createImageData(n, n);
    var az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180; // light from north-west
    var lx = Math.sin(az) * Math.cos(alt), ly = Math.cos(az) * Math.cos(alt), lz = Math.sin(alt); // x east, y north
    function h(r, c) { return heights[Math.min(size - 1, r * step) * size + Math.min(size - 1, c * step)]; }
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      var r0 = Math.max(0, r - 1), r1 = Math.min(n - 1, r + 1), c0 = Math.max(0, c - 1), c1 = Math.min(n - 1, c + 1), d = cell * step;
      var dzdx = ex * (h(r, c1) - h(r, c0)) / ((c1 - c0) * d), dzdy = ex * (h(r0, c) - h(r1, c)) / ((r1 - r0) * d); // row 0 is north
      var nl = Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
      var v = Math.max(0, (-dzdx * lx - dzdy * ly + lz) / nl), g = Math.round(255 * v), o = (r * n + c) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = g; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer());
  }

  var canIndex = null;
  async function loadCanIndex() {
    if (!canIndex) {
      var r = await fetch(CAN_INDEX_URL);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      canIndex = await r.json();
    }
    return canIndex;
  }
  function inBox(b, lon, lat) { return lon >= b.west && lon <= b.east && lat >= b.south && lat <= b.north; }
  function overlaps(t, b) { return t.west < b.east && t.east > b.west && t.south < b.north && t.north > b.south; }

  // Open a Cloud Optimized GeoTIFF, pick the overview closest to but not coarser than mpp, read the window around the box.
  async function readCog(url, mpp, ext) {
    var tiff = await GeoTIFF.fromUrl(url), first = await tiff.getImage(0), n = await tiff.getImageCount();
    var o = first.getOrigin(), res = first.getResolution(), best = first, bestRes = Math.abs(res[0]);
    for (var i = 1; i < n; i++) {
      var img = await tiff.getImage(i), r = Math.abs(res[0]) * first.getWidth() / img.getWidth();
      if (r <= mpp && r > bestRes) { best = img; bestRes = r; }
    }
    var rx = bestRes, ry = -bestRes * Math.abs(res[1]) / Math.abs(res[0]), W = best.getWidth(), H = best.getHeight();
    var x0 = Math.max(0, Math.floor((ext.minX - o[0]) / rx) - 3), x1 = Math.min(W, Math.ceil((ext.maxX - o[0]) / rx) + 3);
    var y0 = Math.max(0, Math.floor((ext.maxY - o[1]) / ry) - 3), y1 = Math.min(H, Math.ceil((ext.minY - o[1]) / ry) + 3);
    if (x1 <= x0 || y1 <= y0) return null;
    var data = (await best.readRasters({ window: [x0, y0, x1, y1], samples: [0] }))[0], nd = best.getGDALNoData(), g = new Float32Array(data.length);
    for (var k = 0; k < g.length; k++) g[k] = (data[k] === nd || !(data[k] > -500)) ? NaN : data[k];
    return { grid: g, w: x1 - x0, h: y1 - y0, x0: x0, y0: y0, ox: o[0], oy: o[1], rx: rx, ry: ry };
  }
  function sampleCog(s, X, Y) {
    var gx = (X - s.ox) / s.rx - s.x0 - 0.5, gy = (Y - s.oy) / s.ry - s.y0 - 0.5;
    return gx < 0 || gy < 0 || gx > s.w - 1 || gy > s.h - 1 ? NaN : bicubic(s.grid, s.w, s.h, gx, gy);
  }

  function round3(v) { return (Math.round(v * 1000) / 1000).toFixed(3); }

  async function exportHeightmap(state, onProgress) {
    onProgress = onProgress || function () {};
    var b = normBounds(state.bounds), size = state.size, side = sideMetres(b), warnings = [], used = [], nrcan = false;
    var mpp = side / (size - 1);
    if (mpp < DATA_RESOLUTION_M) warnings.push('This size is finer than the ~30 m source data; extra detail is smoothed, not real.');
    var heights = new Float32Array(size * size).fill(NaN), left = heights.length;
    var cLon = (b.west + b.east) / 2, cLat = (b.north + b.south) / 2;
    // Per-export context: later sources call addCredit / addFailure; files go in the one zip.
    var ctx = { files: [], credits: [], failures: [],
      addFile: function (name, data) { ctx.files.push({ name: name, data: typeof data === 'string' ? new TextEncoder().encode(data) : data }); },
      addCredit: function (text) { if (ctx.credits.indexOf(text) < 0) ctx.credits.push(text); },
      addFailure: function (source, reason) { ctx.failures.push(source + ': ' + reason); } };
    var colourSide = Math.min(size, COLOUR_MAX);
    var estMB = Math.max(1, Math.round((size * size * 2 + Math.min(size, 4096) * Math.min(size, 4096) * 0.5 + colourSide * colourSide * 0.5) / 1048576));
    var estText = 'Estimated download: ' + estMB + ' MB' + (size > COLOUR_MAX ? ', colour capped at ' + COLOUR_MAX + ' px' : '');
    var rawProgress = onProgress;
    onProgress = function (m, w) { rawProgress(m + ' ' + estText + '.', w); };

    // Canada: 1 m lidar, 2 m lidar, then MRDEM 30 m; each fills pixels the earlier ones left empty.
    if (typeof GeoTIFF !== 'undefined' && inBox(CAN_BOX, cLon, cLat)) {
      var ext = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
      for (var u = 0; u <= 8; u++) for (var v = 0; v <= 8; v++) {
        var q = LCC.forward(b.west + (b.east - b.west) * u / 8, b.south + (b.north - b.south) * v / 8);
        ext.minX = Math.min(ext.minX, q.x); ext.maxX = Math.max(ext.maxX, q.x); ext.minY = Math.min(ext.minY, q.y); ext.maxY = Math.max(ext.maxY, q.y);
      }
      var nw = lngLatToPixel(b.west, b.north, 20), se = lngLatToPixel(b.east, b.south, 20);
      var lats = new Float64Array(size), lons = new Float64Array(size);
      for (var i = 0; i < size; i++) {
        var py = nw.y + (se.y - nw.y) * i / (size - 1), px = nw.x + (se.x - nw.x) * i / (size - 1), sc = 256 * Math.pow(2, 20);
        lats[i] = Math.atan(Math.sinh(Math.PI * (1 - 2 * py / sc))) * 180 / Math.PI; lons[i] = px / sc * 360 - 180;
      }
      var levels = [];
      try {
        var idx = await loadCanIndex();
        if (idx['1m'].concat(idx['2m']).some(function (t) { return inBox(t, cLon, cLat); })) {
          ['1m', '2m'].forEach(function (k) {
            levels.push({ label: (k === '1m' ? '1 m' : '2 m') + ' lidar (NRCan HRDEM)', urls: idx[k].filter(function (t) { return overlaps(t, b); }).map(function (t) { return CAN_BASE + '/hrdem-mosaic-' + k + '/' + t.tile + '-mosaic-' + k + '-dtm.tif'; }) });
          });
        }
      } catch (e) { warnings.push('Lidar index not loaded (' + e.message + '); lidar skipped.'); }
      levels.push({ label: 'MRDEM 30 m (NRCan)', urls: [CAN_BASE + '/mrdem-30/mrdem-30-dtm.tif'] });
      for (var li = 0; li < levels.length && left > 0; li++) {
        var lv = levels[li], srcs = [];
        if (!lv.urls.length) continue;
        onProgress('Reading ' + lv.label + '…', warnings);
        await Promise.all(lv.urls.map(async function (url) {
          try { var s = await readCog(url, mpp, ext); if (s) srcs.push(s); }
          catch (e) { warnings.push(lv.label + ' read failed (' + url.split('/').pop() + '): ' + e.message + '; using the next source.'); }
        }));
        var got = 0;
        for (var r = 0; r < size && srcs.length; r++) for (var c = 0; c < size; c++) {
          if (heights[r * size + c] === heights[r * size + c]) continue; // already set
          var p = LCC.forward(lons[c], lats[r]);
          for (var si = 0; si < srcs.length; si++) { var h = sampleCog(srcs[si], p.x, p.y); if (h === h) { heights[r * size + c] = h; got++; break; } }
        }
        if (got) { used.push({ label: lv.label, n: got }); left -= got; nrcan = true; }
      }
    }

    // Terrarium tiles for everything outside Canada or left empty.
    var zoom = null;
    if (left > 0) {
      var pz = pickTerrariumZoom(b); zoom = pz.zoom;
      if (pz.steppedDown) warnings.push('This box needs more than ' + MAX_TILES + ' tiles at full detail, so coarser data was used.');
      var rg = tileRange(b, zoom), W = (rg.x1 - rg.x0 + 1) * 256, H = (rg.y1 - rg.y0 + 1) * 256;
      var grid = new Float32Array(W * H), jobs = [], done = 0;
      for (var ty = rg.y0; ty <= rg.y1; ty++) for (var tx = rg.x0; tx <= rg.x1; tx++) jobs.push([tx, ty]);
      var N = jobs.length, next = 0;
      onProgress('Fetching tiles 0/' + N, warnings);
      var worker = async function () {
        while (next < N) {
          var j = jobs[next++], px = await fetchTile(zoom, j[0], j[1]);
          for (var y = 0; y < 256; y++) for (var x = 0; x < 256; x++) {
            var s = (y * 256 + x) * 4;
            grid[((j[1] - rg.y0) * 256 + y) * W + (j[0] - rg.x0) * 256 + x] = decodeTerrarium(px[s], px[s + 1], px[s + 2]);
          }
          onProgress('Fetching tiles ' + (++done) + '/' + N, warnings);
        }
      };
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]); // first failure rejects with the tile name
      onProgress('Resampling…', warnings);
      var tt = sampleGrid(grid, W, H, rg.x0 * 256, rg.y0 * 256, b, zoom, size);
      for (var m = 0; m < heights.length; m++) if (heights[m] !== heights[m]) heights[m] = tt[m];
      used.push({ label: 'Terrain Tiles zoom ' + zoom, n: left });
    }
    var heightSource = used.length === 1 ? used[0].label : used.map(function (u) { return u.label + ' ' + Math.round(u.n / heights.length * 100) + '%'; }).join(', ');
    var n = normalise(heights);
    var satOut = Math.min(size, SATELLITE_MAX_SIZE), satJpg = null, satFailed = '';
    if (state.satellite) {
      if (satOut < size) warnings.push('Satellite texture capped at ' + SATELLITE_MAX_SIZE + ' x ' + SATELLITE_MAX_SIZE + ' pixels (heightmap is ' + size + ').');
      try { satJpg = await satelliteJpeg(b, satOut, function (m) { onProgress(m, warnings); }); }
      catch (e) { satFailed = e.message; warnings.push('Satellite texture not saved. ' + e.message); }
    }
    onProgress('Writing files…', warnings);
    if (nrcan) ctx.addCredit(NRCAN_ZIP_CREDIT);
    if (zoom !== null) ctx.addCredit(CREDITS);
    if (state.engine === 'unity') {
      // Unity's heights array starts at the terrain's south edge (unverified), so rows go south-first.
      ctx.addFile('heightmap.raw', encodeRaw(n.u16, size, true));
    } else {
      ctx.addFile('heightmap.png', await encodePng16(n.u16, size));
    }
    if (satFailed) ctx.addFailure('satellite', satFailed);
    ctx.addFile('terrain-settings.txt', settingsText({ engine: state.engine, size: size, lowest: n.lowest, highest: n.highest, sideMetres: side, bounds: b, zoom: zoom === null ? 'none' : zoom, heightSource: heightSource, nrcan: nrcan, warnings: warnings, satellite: state.satellite ? satOut : 0 }));
    try {
      if (typeof window !== 'undefined' && window.__failSource === 'preview') throw new Error('forced failure (test hook)');
      ctx.addFile('preview.png', await hillshadePng(heights, size, side / (size - 1)));
    } catch (e) { ctx.addFailure('preview', e.message); warnings.push('preview.png not saved. ' + e.message); }
    ctx.addFile('CREDITS.txt', ctx.credits.join('\n') + '\n');
    if (ctx.failures.length) ctx.addFile('FAILED.txt', 'These sources failed; the rest of the export is complete.\n' + ctx.failures.join('\n') + '\n');
    var zipName = round3(cLat) + '_' + round3(cLon) + '-' + state.engine + '-' + size + '.zip';
    download(zipName, makeZip(ctx.files), 'application/zip');
    if (satJpg) download('satellite.jpg', satJpg, 'image/jpeg'); // Esri imagery stays outside the zip (licence warning)
    return { warnings: warnings, lowest: n.lowest, highest: n.highest, failures: ctx.failures, estimateMB: estMB, zipName: zipName };
  }

  var Heightmap = {
    TILE_URL: TILE_URL, SATELLITE_URL: SATELLITE_URL, MAX_ZOOM: MAX_ZOOM, MAX_TILES: MAX_TILES, DATA_RESOLUTION_M: DATA_RESOLUTION_M,
    decodeTerrarium: decodeTerrarium, lngLatToPixel: lngLatToPixel, pickZoom: pickZoom, sampleGrid: sampleGrid, bicubic: bicubic, LCC: LCC, pickTerrariumZoom: pickTerrariumZoom,
    normalise: normalise, encodeRaw: encodeRaw, encodePng16: encodePng16, settingsText: settingsText, makeZip: makeZip, export: exportHeightmap
  };
  if (typeof window !== 'undefined') window.Heightmap = Heightmap;
  if (typeof module !== 'undefined') module.exports = Heightmap;
})();
