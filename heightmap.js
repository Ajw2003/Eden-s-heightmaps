// Heightmap export: fetch Terrarium tiles, stitch, resample, write files. Classic script, works from file://.
(function () {
  var TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  var SATELLITE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  var SATELLITE_MAX_ZOOM = 18, SATELLITE_MAX_SIZE = 4096;
  var PROTOTYPE_NOTE = 'Prototyping only: Esri imagery may not ship in a game you sell.';
  var SATELLITE_CREDIT = 'Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
  var MAX_ZOOM = 15;          // finest zoom the data has
  var MAX_TILES = 256;        // most tiles one export may fetch
  var DATA_RESOLUTION_M = 30; // source data resolution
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

  // grid pixel (i,j) is the Mercator pixel (originPx+i, originPy+j); its value sits at the pixel centre.
  function sampleGrid(grid, gridW, gridH, originPx, originPy, bounds, zoom, size) {
    var nw = lngLatToPixel(bounds.west, bounds.north, zoom), se = lngLatToPixel(bounds.east, bounds.south, zoom);
    var out = new Float32Array(size * size);
    for (var r = 0; r < size; r++) {
      var gy = nw.y + (se.y - nw.y) * r / (size - 1) - originPy - 0.5;
      gy = Math.min(gridH - 1, Math.max(0, gy));
      var y0 = Math.floor(gy), y1 = Math.min(gridH - 1, y0 + 1), fy = gy - y0;
      for (var c = 0; c < size; c++) {
        var gx = nw.x + (se.x - nw.x) * c / (size - 1) - originPx - 0.5;
        gx = Math.min(gridW - 1, Math.max(0, gx));
        var x0 = Math.floor(gx), x1 = Math.min(gridW - 1, x0 + 1), fx = gx - x0;
        var top = grid[y0 * gridW + x0] * (1 - fx) + grid[y0 * gridW + x1] * fx;
        var bot = grid[y1 * gridW + x0] * (1 - fx) + grid[y1 * gridW + x1] * fx;
        out[r * size + c] = top * (1 - fy) + bot * fy;
      }
    }
    return out;
  }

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
    var step = Math.max(1, Math.ceil(size / 1024)), n = Math.floor((size - 1) / step) + 1, ex = 2; // x2 vertical exaggeration so low relief still reads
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

  async function exportHeightmap(state, onProgress) {
    onProgress = onProgress || function () {};
    var b = normBounds(state.bounds), size = state.size, side = sideMetres(b);
    var pz = pickZoom(b, size), zoom = pz.zoom, warnings = [];
    if (side / (size - 1) < DATA_RESOLUTION_M) warnings.push('This size is finer than the ~30 m source data; extra detail is smoothed, not real.');
    if (pz.steppedDown) warnings.push('This box needs more than ' + MAX_TILES + ' tiles at full detail, so coarser data was used.');
    var rg = tileRange(b, zoom), W = (rg.x1 - rg.x0 + 1) * 256, H = (rg.y1 - rg.y0 + 1) * 256;
    var grid = new Float32Array(W * H), jobs = [], done = 0;
    for (var ty = rg.y0; ty <= rg.y1; ty++) for (var tx = rg.x0; tx <= rg.x1; tx++) jobs.push([tx, ty]);
    var N = jobs.length, next = 0;
    onProgress('Fetching tiles 0/' + N, warnings);
    async function worker() {
      while (next < N) {
        var j = jobs[next++], px = await fetchTile(zoom, j[0], j[1]);
        for (var y = 0; y < 256; y++) for (var x = 0; x < 256; x++) {
          var s = (y * 256 + x) * 4;
          grid[((j[1] - rg.y0) * 256 + y) * W + (j[0] - rg.x0) * 256 + x] = decodeTerrarium(px[s], px[s + 1], px[s + 2]);
        }
        onProgress('Fetching tiles ' + (++done) + '/' + N, warnings);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]); // first failure rejects with the tile name
    onProgress('Resampling…', warnings);
    var heights = sampleGrid(grid, W, H, rg.x0 * 256, rg.y0 * 256, b, zoom, size);
    var n = normalise(heights);
    var satOut = Math.min(size, SATELLITE_MAX_SIZE), satJpg = null;
    if (state.satellite) {
      if (satOut < size) warnings.push('Satellite texture capped at ' + SATELLITE_MAX_SIZE + ' x ' + SATELLITE_MAX_SIZE + ' pixels (heightmap is ' + size + ').');
      try { satJpg = await satelliteJpeg(b, satOut, function (m) { onProgress(m, warnings); }); }
      catch (e) { warnings.push('Satellite texture not saved. ' + e.message); }
    }
    onProgress('Writing files…', warnings);
    if (state.engine === 'unity') {
      // Unity's heights array starts at the terrain's south edge (unverified), so rows go south-first.
      download('heightmap.raw', encodeRaw(n.u16, size, true), 'application/octet-stream');
    } else {
      download('heightmap.png', await encodePng16(n.u16, size), 'image/png');
    }
    download('terrain-settings.txt', settingsText({ engine: state.engine, size: size, lowest: n.lowest, highest: n.highest, sideMetres: side, bounds: b, zoom: zoom, warnings: warnings, satellite: state.satellite ? satOut : 0 }), 'text/plain');
    download('preview.png', await hillshadePng(heights, size, side / (size - 1)), 'image/png');
    if (satJpg) download('satellite.jpg', satJpg, 'image/jpeg');
    return { warnings: warnings, lowest: n.lowest, highest: n.highest };
  }

  var Heightmap = {
    TILE_URL: TILE_URL, SATELLITE_URL: SATELLITE_URL, MAX_ZOOM: MAX_ZOOM, MAX_TILES: MAX_TILES, DATA_RESOLUTION_M: DATA_RESOLUTION_M,
    decodeTerrarium: decodeTerrarium, lngLatToPixel: lngLatToPixel, pickZoom: pickZoom, sampleGrid: sampleGrid,
    normalise: normalise, encodeRaw: encodeRaw, encodePng16: encodePng16, settingsText: settingsText, export: exportHeightmap
  };
  if (typeof window !== 'undefined') window.Heightmap = Heightmap;
  if (typeof module !== 'undefined') module.exports = Heightmap;
})();
