// Heightmap export: fetch Terrarium tiles, stitch, resample, write files. Classic script, works from file://.
(function () {
  // Government aerial photo sources. bbox is [west,south,east,north], rough. maxZoom verified 2026-11-29 by requesting one tile over land (FR z20 and US z17 gave 404; NL, ES, AT also answered at z20 but are held at 19).
  var COUNTRIES = [
    { id: 'fr', name: 'France', bbox: [-5.2, 41.3, 9.6, 51.2], url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', maxZoom: 19, licence: 'Licence Ouverte 2.0', credit: 'IGN BD ORTHO, Licence Ouverte 2.0', enabled: true },
    { id: 'nl', name: 'Netherlands', bbox: [3.3, 50.7, 7.3, 53.6], url: 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', maxZoom: 19, licence: 'CC BY 4.0', credit: 'Beeldmateriaal.nl, CC BY 4.0', enabled: true },
    { id: 'es', name: 'Spain', bbox: [-9.4, 35.9, 4.4, 43.9], url: 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&Format=image/jpeg&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}', maxZoom: 19, licence: 'CC BY 4.0', credit: 'PNOA CC-BY 4.0 scne.es', enabled: true },
    { id: 'at', name: 'Austria', bbox: [9.5, 46.3, 17.2, 49.1], url: 'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg', maxZoom: 19, licence: 'CC BY 4.0', credit: 'Datenquelle: basemap.at', enabled: true },
    { id: 'us', name: 'USA', bbox: [-125, 24, -66.9, 49.5], url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', maxZoom: 16, licence: 'Public domain', credit: 'USDA NAIP / USGS The National Map', enabled: true },
    { id: 'ch', name: 'Switzerland', bbox: [5.9, 45.8, 10.5, 47.9], url: '', maxZoom: 18, licence: 'Not confirmed', credit: 'swisstopo', enabled: false, reason: 'Licence not yet confirmed (swisstopo terms unreachable when checked)' }
  ];
  function countriesFor(b) { return COUNTRIES.filter(function (c) { return c.bbox[0] < b.east && c.bbox[2] > b.west && c.bbox[1] < b.north && c.bbox[3] > b.south; }); }
  var TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  var SATELLITE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  var SATELLITE_MAX_ZOOM = 18, SATELLITE_MAX_SIZE = 4096;
  var PROTOTYPE_NOTE = 'Prototyping only: Esri imagery may not ship in a game you sell.';
  var SATELLITE_CREDIT = 'Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
  var COLOUR_MAX = 8192;      // colour image side cap
  var STAC_URL = 'https://earth-search.aws.element84.com/v1/search';
  var S2_MAX_SCENES = 8, S2_MONTHS = 12;
  var SCL_MASK = [0, 1, 3, 8, 9, 10]; // nodata, saturated, cloud shadow, cloud medium, cloud high, cirrus (snow 11 stays)
  var NRCAN_ZIP_CREDIT = 'Contains information licensed under the Open Government Licence \u2013 Canada (NRCan CanElevation)';
  var MAX_ZOOM = 15;          // finest zoom the data has
  var MAX_TILES = 256;        // most tiles one export may fetch
  var DATA_RESOLUTION_M = 30; // source data resolution
  var TARGET_MPP = 30, MIN_MPP = 22; // Terrarium zoom: ground metres per pixel closest to TARGET_MPP, never below MIN_MPP (finer zooms carry 1 m stair steps)
  var CAN_BASE = 'https://canelevation-dem.s3.ca-central-1.amazonaws.com';
  var CAN_INDEX_URL = 'data/canelevation-index.json';
  var CAN_BOX = { south: 41.6, north: 83.2, west: -141.1, east: -52.6 }; // MRDEM-30 coverage test
  var NRCAN_CREDIT = 'Contains information licensed under the Open Government Licence \u2013 Canada';
  var OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  var OSM_CREDIT = '\u00a9 OpenStreetMap contributors, ODbL (openstreetmap.org/copyright)';
  var LAND_CLASSES = ['grass_fields', 'forest', 'built_up', 'bare_rock', 'snow_ice', 'water']; // index = draw priority, water on top
  var ROAD_M = { motorway: 20, motorway_link: 20, trunk: 14, primary: 14, secondary: 10, tertiary: 10, residential: 7, unclassified: 7, track: 4, path: 2, footway: 2 };
  var RIVER_M = { river: 15, canal: 12, stream: 3 };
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

  // WGS84 UTM (Krueger series, 4th order). zone 1..60; south = southern hemisphere.
  var UTM = (function () {
    var a = 6378137, f = 1 / 298.257223563, n = f / (2 - f), D = Math.PI / 180, k0 = 0.9996, n2 = n * n, n3 = n2 * n, n4 = n3 * n;
    var A = a / (1 + n) * (1 + n2 / 4 + n4 / 64);
    var al = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280];
    var be = [n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360, n2 / 48 + n3 / 15 - 437 * n4 / 1440, 17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280];
    var de = [2 * n - 2 * n2 / 3 - 2 * n3 + 116 * n4 / 45, 7 * n2 / 3 - 8 * n3 / 5 - 227 * n4 / 45, 56 * n3 / 15 - 136 * n4 / 35, 4279 * n4 / 630];
    var q = 2 * Math.sqrt(n) / (1 + n);
    function l0(zone) { return (zone * 6 - 183) * D; }
    return {
      zoneOfEpsg: function (epsg) { return { zone: epsg % 100, south: Math.floor(epsg / 100) === 327 }; },
      forward: function (lon, lat, zone, south) {
        var p = lat * D, dl = lon * D - l0(zone), sp = Math.sin(p);
        var t = Math.sinh(Math.atanh(sp) - q * Math.atanh(q * sp));
        var xi0 = Math.atan2(t, Math.cos(dl)), eta0 = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t)), xi = xi0, eta = eta0;
        for (var j = 1; j <= 4; j++) { xi += al[j - 1] * Math.sin(2 * j * xi0) * Math.cosh(2 * j * eta0); eta += al[j - 1] * Math.cos(2 * j * xi0) * Math.sinh(2 * j * eta0); }
        return { x: 500000 + k0 * A * eta, y: (south ? 10000000 : 0) + k0 * A * xi };
      },
      inverse: function (x, y, zone, south) {
        var xi = (y - (south ? 10000000 : 0)) / (k0 * A), eta = (x - 500000) / (k0 * A), xi0 = xi, eta0 = eta;
        for (var j = 1; j <= 4; j++) { xi0 -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); eta0 -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
        var chi = Math.asin(Math.sin(xi0) / Math.cosh(eta0)), p = chi;
        for (j = 1; j <= 4; j++) p += de[j - 1] * Math.sin(2 * j * chi);
        return { lon: (l0(zone) + Math.atan2(Math.sinh(eta0), Math.cos(xi0))) / D, lat: p / D };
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
      'Height source: ' + (o.heightSource || 'Terrain Tiles zoom ' + o.zoom)
    ].concat(o.colourSource ? ['Colour source: ' + o.colourSource] : [], ['']);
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

  // Read a window of every band covering ext (UTM metres) from the COG overview closest to but not coarser than mpp.
  async function readWin(url, mpp, ext) {
    var tiff = await GeoTIFF.fromUrl(url), first = await tiff.getImage(0), n = await tiff.getImageCount();
    var o = first.getOrigin(), res = first.getResolution(), best = first, f = 1;
    for (var i = 1; i < n; i++) {
      var img = await tiff.getImage(i), r = Math.abs(res[0]) * first.getWidth() / img.getWidth();
      if (r <= mpp && r > Math.abs(res[0]) * f) { best = img; f = r / Math.abs(res[0]); }
    }
    var rx = res[0] * f, ry = res[1] * f, W = best.getWidth(), H = best.getHeight();
    var x0 = Math.max(0, Math.floor((ext.minX - o[0]) / rx) - 3), x1 = Math.min(W, Math.ceil((ext.maxX - o[0]) / rx) + 3);
    var ya = (ext.maxY - o[1]) / ry, yb = (ext.minY - o[1]) / ry;
    var y0 = Math.max(0, Math.floor(Math.min(ya, yb)) - 3), y1 = Math.min(H, Math.ceil(Math.max(ya, yb)) + 3);
    if (x1 <= x0 || y1 <= y0) return null;
    var bands = await best.readRasters({ window: [x0, y0, x1, y1] });
    return { bands: bands, w: x1 - x0, h: y1 - y0, x0: x0, y0: y0, ox: o[0], oy: o[1], rx: rx, ry: ry };
  }

  // Cloud-free colour: per-pixel median of unmasked Sentinel-2 samples over the last S2_MONTHS. Same Mercator-even grid as the heightmap.
  async function colourJpeg(b, out, ctx, warnings, onProgress) {
    var t0 = Date.now(), end = new Date(), start = new Date(end);
    start.setMonth(start.getMonth() - S2_MONTHS);
    var resp = await fetch(STAC_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      collections: ['sentinel-2-l2a'], bbox: [b.west, b.south, b.east, b.north], datetime: start.toISOString() + '/' + end.toISOString(),
      limit: S2_MAX_SCENES, sortby: [{ field: 'properties.eo:cloud_cover', direction: 'asc' }] }) });
    if (!resp.ok) throw new Error('scene search failed: HTTP ' + resp.status);
    var scenes = ((await resp.json()).features || []).filter(function (f) { return f.assets && f.assets.visual && f.assets.scl && f.properties['proj:epsg']; }).slice(0, S2_MAX_SCENES);
    if (!scenes.length) throw new Error('no Sentinel-2 scenes found for this area in the last ' + S2_MONTHS + ' months');
    var N = scenes.length, mpp = sideMetres(b) / (out - 1), nw = lngLatToPixel(b.west, b.north, 0), se = lngLatToPixel(b.east, b.south, 0);
    var rows = out > 4096 ? 1024 : out, cv = new OffscreenCanvas(out, out), cctx = cv.getContext('2d'), empty = 0, usedScene = [];
    for (var r0 = 0; r0 < out; r0 += rows) {
      var R = Math.min(rows, out - r0), P = R * out;
      var vals = new Uint8Array(N * P * 3), cnt = new Uint8Array(P), fb = new Uint8Array(P * 3);
      // lon/lat of every pixel in the strip (Mercator-even rows, as sampleGrid)
      var lons = new Float64Array(out), lats = new Float64Array(R);
      for (var c = 0; c < out; c++) lons[c] = (nw.x + (se.x - nw.x) * c / (out - 1)) / 256 * 360 - 180;
      for (var r = 0; r < R; r++) lats[r] = Math.atan(Math.sinh(Math.PI * (1 - 2 * (nw.y + (se.y - nw.y) * (r0 + r) / (out - 1)) / 256))) * 180 / Math.PI;
      for (var si = 0; si < N; si++) {
        onProgress('Colour: scene ' + (si + 1) + '/' + N);
        var sc = scenes[si], z = UTM.zoneOfEpsg(sc.properties['proj:epsg']), ex = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
        for (var k = 0; k <= 8; k++) for (var m = 0; m <= 8; m++) {
          var p = UTM.forward(lons[Math.round(k * (out - 1) / 8)], lats[Math.round(m * (R - 1) / 8)], z.zone, z.south);
          ex.minX = Math.min(ex.minX, p.x); ex.maxX = Math.max(ex.maxX, p.x); ex.minY = Math.min(ex.minY, p.y); ex.maxY = Math.max(ex.maxY, p.y);
        }
        var tci, scl;
        try { tci = await readWin(sc.assets.visual.href, mpp, ex); scl = tci && await readWin(sc.assets.scl.href, 20, ex); }
        catch (e) { if (N === 1) throw e; continue; } // one bad scene is skipped
        if (!tci || !scl) continue;
        var sk = scl.bands[0], R0 = tci.bands[0], G0 = tci.bands[1], B0 = tci.bands[2], got = 0;
        for (r = 0; r < R; r++) for (c = 0; c < out; c++) {
          var q = UTM.forward(lons[c], lats[r], z.zone, z.south), gx = (q.x - tci.ox) / tci.rx - 0.5 - tci.x0, gy = (q.y - tci.oy) / tci.ry - 0.5 - tci.y0;
          if (gx < 0 || gy < 0 || gx > tci.w - 1 || gy > tci.h - 1) continue;
          var ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy, i0 = iy * tci.w + ix, i1 = ix + 1 < tci.w ? i0 + 1 : i0, i2 = iy + 1 < tci.h ? i0 + tci.w : i0, i3 = i2 + (i1 - i0);
          var rgb = [0, 0, 0];
          [R0, G0, B0].forEach(function (ch, d) { rgb[d] = Math.round((ch[i0] * (1 - fx) + ch[i1] * fx) * (1 - fy) + (ch[i2] * (1 - fx) + ch[i3] * fx) * fy); });
          var nn = Math.round(gx) + Math.round(gy) * tci.w - ix - iy * tci.w + i0; // nearest pixel index
          nn = Math.min(Math.max(nn, 0), tci.w * tci.h - 1);
          var nr = R0[nn] + G0[nn] + B0[nn];
          var pi = r * out + c, sx = Math.floor((q.x - scl.ox) / scl.rx - scl.x0), sy = Math.floor((q.y - scl.oy) / scl.ry - scl.y0);
          if (si === 0 && nr > 0) { fb[pi * 3] = rgb[0]; fb[pi * 3 + 1] = rgb[1]; fb[pi * 3 + 2] = rgb[2]; }
          if (sx < 0 || sy < 0 || sx >= scl.w || sy >= scl.h || SCL_MASK.indexOf(sk[sy * scl.w + sx]) >= 0 || nr === 0) continue;
          var o3 = (cnt[pi]++ * P + pi) * 3; vals[o3] = rgb[0]; vals[o3 + 1] = rgb[1]; vals[o3 + 2] = rgb[2]; got++;
        }
        if (got) usedScene[si] = true;
      }
      var img = cctx.createImageData(out, R), tmp = [];
      for (var pi2 = 0; pi2 < P; pi2++) {
        var cn = cnt[pi2];
        for (var ch = 0; ch < 3; ch++) {
          var v;
          if (!cn) v = fb[pi2 * 3 + ch];
          else {
            tmp.length = 0;
            for (var u = 0; u < cn; u++) tmp.push(vals[(u * P + pi2) * 3 + ch]);
            tmp.sort(function (x, y) { return x - y; });
            v = cn % 2 ? tmp[(cn - 1) / 2] : Math.round((tmp[cn / 2 - 1] + tmp[cn / 2]) / 2);
          }
          img.data[pi2 * 4 + ch] = v;
        }
        img.data[pi2 * 4 + 3] = 255;
        if (!cn) empty++;
      }
      cctx.putImageData(img, 0, r0);
    }
    if (empty > 0.02 * out * out) warnings.push('Colour: ' + Math.round(empty / (out * out) * 100) + '% of pixels had no cloud-free sample; filled from the least cloudy scene.');
    var years = scenes.filter(function (s, i) { return usedScene[i]; }).map(function (s) { return +String(s.properties.datetime).slice(0, 4); }).sort();
    if (!years.length) throw new Error('no usable pixels in any scene');
    ctx.addCredit('Contains modified Copernicus Sentinel data ' + (years[0] === years[years.length - 1] ? years[0] : years[0] + '\u2013' + years[years.length - 1]));
    var ms = Date.now() - t0;
    console.log('Colour time: ' + ms + ' ms (' + out + ' px, ' + N + ' scenes, ' + empty + ' unfilled px)');
    return { cv: cv, ms: ms };
  }

  // Government tile mosaic for one country over the box, scaled to out x out on the same grid as satelliteJpeg. Transparent where there is no data.
  async function countryLayer(c, b, out, onProgress) {
    var pz = pickZoom(b, out, c.maxZoom), z = pz.zoom, rg = tileRange(b, z);
    var cv = new OffscreenCanvas((rg.x1 - rg.x0 + 1) * 256, (rg.y1 - rg.y0 + 1) * 256), ctx = cv.getContext('2d');
    var jobs = [], next = 0, done = 0, valid = 0, firstErr = '';
    for (var ty = rg.y0; ty <= rg.y1; ty++) for (var tx = rg.x0; tx <= rg.x1; tx++) jobs.push([tx, ty]);
    async function worker() {
      while (next < jobs.length) {
        var j = jobs[next++];
        try {
          var resp = await fetch(c.url.replace('{z}', z).replace('{y}', j[1]).replace('{x}', j[0]));
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          var bmp = await createImageBitmap(await resp.blob()), t = new OffscreenCanvas(256, 256), tc = t.getContext('2d', { willReadFrequently: true });
          tc.drawImage(bmp, 0, 0, 256, 256);
          var d = tc.getImageData(0, 0, 256, 256).data, uni = d[3] === 0 || d[0] <= 5 || d[0] >= 250; // uniform white/black/clear = no data
          for (var k = 4; uni && k < d.length; k += 4) if (d[k] !== d[0] || d[k + 1] !== d[1] || d[k + 2] !== d[2] || d[k + 3] !== d[3]) uni = false;
          if (!uni) { ctx.drawImage(bmp, (j[0] - rg.x0) * 256, (j[1] - rg.y0) * 256, 256, 256); valid++; }
        } catch (e) { firstErr = firstErr || 'tile ' + z + '/' + j[0] + '/' + j[1] + ' ' + e.message; }
        onProgress('Fetching ' + c.name + ' aerial tiles ' + (++done) + '/' + jobs.length);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    if (!valid) throw new Error(firstErr || 'no aerial photo data for this area');
    var nw = lngLatToPixel(b.west, b.north, z), se = lngLatToPixel(b.east, b.south, z);
    var o = new OffscreenCanvas(out, out), octx = o.getContext('2d', { willReadFrequently: true });
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(cv, nw.x - rg.x0 * 256, nw.y - rg.y0 * 256, se.x - nw.x, se.y - nw.y, 0, 0, out, out);
    return o;
  }

  // Composite the chosen countries over the Sentinel-2 canvas; first in table order wins. Returns the Colour source text.
  async function addCountries(cv, ids, b, out, ctx, warnings, onProgress) {
    var total = out * out, claimed = new Uint8Array(total), parts = [], base = cv.getContext('2d');
    for (var i = 0; i < COUNTRIES.length; i++) {
      var c = COUNTRIES[i];
      if (!c.enabled || ids.indexOf(c.id) < 0) continue;
      try {
        var layer = await countryLayer(c, b, out, onProgress), lc = layer.getContext('2d'), img = lc.getImageData(0, 0, out, out), n = 0;
        for (var p = 0; p < total; p++) {
          var a = img.data[p * 4 + 3];
          if (!a) continue;
          if (claimed[p]) img.data[p * 4 + 3] = 0; else if (a > 127) { claimed[p] = 1; n++; }
        }
        lc.putImageData(img, 0, 0); base.drawImage(layer, 0, 0);
        if (n) { ctx.addCredit(c.credit); parts.push({ name: c.name, n: n }); }
        else ctx.addFailure(c.name + ' aerial photo', 'no pixels with data in this box');
      } catch (e) { ctx.addFailure(c.name + ' aerial photo', e.message); warnings.push(c.name + ' aerial photo not used. ' + e.message); }
    }
    var used = parts.reduce(function (a, x) { return a + x.n; }, 0);
    return ['Sentinel-2 ' + Math.round((total - used) / total * 100) + '%'].concat(parts.map(function (x) { return x.name + ' aerial photo ' + Math.round(x.n / total * 100) + '%'; })).join(', ');
  }

  function round3(v) { return (Math.round(v * 1000) / 1000).toFixed(3); }

  // ---- OpenStreetMap (#13) ----
  // Tags -> land class name, or null when the feature is not a land-cover area. First match wins.
  function classifyOsm(t) {
    var n = t.natural, l = t.landuse;
    if (n === 'water' || n === 'bay' || t.waterway === 'riverbank' || l === 'reservoir' || l === 'basin') return 'water';
    if (n === 'glacier') return 'snow_ice';
    if (/^(bare_rock|scree|shingle|sand|beach|cliff|rock)$/.test(n) || l === 'quarry') return 'bare_rock';
    if (/^(residential|commercial|industrial|retail|construction|railway|garages)$/.test(l)) return 'built_up';
    if (l === 'forest' || n === 'wood' || n === 'scrub') return 'forest';
    if (/^(farmland|meadow|grass|orchard|vineyard)$/.test(l) || n === 'grassland' || n === 'heath' || n === 'wetland' || t.leisure === 'park') return 'grass_fields';
    return null;
  }
  // Tags -> {kind, m} for road and river lines, or null.
  function osmLine(t) {
    if (ROAD_M[t.highway]) return { kind: 'roads', m: ROAD_M[t.highway] };
    if (RIVER_M[t.waterway]) return { kind: 'rivers', m: RIVER_M[t.waterway] };
    return null;
  }
  function joinRings(segs) { // join way segments end to end into closed rings
    var rings = [], left = segs.filter(function (s) { return s.length > 1; });
    while (left.length) {
      var cur = left.shift().slice(), grew = true;
      while (grew && !same(cur[0], cur[cur.length - 1])) {
        grew = false;
        for (var i = 0; i < left.length; i++) {
          var g = left[i], e = cur[cur.length - 1];
          if (same(g[0], e)) cur = cur.concat(g.slice(1));
          else if (same(g[g.length - 1], e)) cur = cur.concat(g.slice().reverse().slice(1));
          else continue;
          left.splice(i, 1); grew = true; break;
        }
      }
      if (cur.length > 3 && same(cur[0], cur[cur.length - 1])) rings.push(cur);
    }
    return rings;
    function same(a, b) { return a.lat === b.lat && a.lon === b.lon; }
  }
  async function fetchOverpass(b) {
    var bb = b.south + ',' + b.west + ',' + b.north + ',' + b.east, q = '[out:json][timeout:60];(';
    ['way', 'relation'].forEach(function (k) { ['landuse', 'natural', 'waterway', 'highway'].forEach(function (key) { q += k + '["' + key + '"](' + bb + ');'; }); q += k + '["leisure"="park"](' + bb + ');'; });
    q += ');out geom;';
    var errs = [];
    for (var i = 0; i < OVERPASS_URLS.length; i++) {
      try {
        var r = await fetch(OVERPASS_URLS[i], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(75000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return (await r.json()).elements || [];
      } catch (e) { errs.push(new URL(OVERPASS_URLS[i]).host + ': ' + e.message); }
    }
    throw new Error(errs.join('; '));
  }
  async function encodePng8(u8, size) {
    var raw = new Uint8Array(size * (size + 1));
    for (var r = 0; r < size; r++) raw.set(u8.subarray(r * size, (r + 1) * size), r * (size + 1) + 1);
    var ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer);
    hv.setUint32(0, size); hv.setUint32(4, size); ihdr[8] = 8; ihdr[9] = 0;
    var parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0))];
    var out = new Uint8Array(parts.reduce(function (n, p) { return n + p.length; }, 0)), off = 0;
    parts.forEach(function (p) { out.set(p, off); off += p.length; });
    return out;
  }
  // Read a canvas back strip by strip into one byte per pixel (channel ch, default red), then drop the canvas.
  function canvasBytes(cv, S, ch) {
    var out = new Uint8Array(S * S), cx = cv.getContext('2d');
    for (var y = 0; y < S; y += 512) {
      var h = Math.min(512, S - y), d = cx.getImageData(0, y, S, h).data;
      for (var i = 0; i < S * h; i++) out[y * S + i] = d[i * 4 + (ch || 0)];
    }
    cv.width = cv.height = 0;
    return out;
  }
  async function osmFiles(b, S, ctx) {
    var els = await fetchOverpass(b), mpp = sideMetres(b) / (S - 1);
    var nw = lngLatToPixel(b.west, b.north, 0), se = lngLatToPixel(b.east, b.south, 0);
    var pt = function (p) { var m = lngLatToPixel(p.lon, p.lat, 0); return [(m.x - nw.x) / (se.x - nw.x) * (S - 1) + 0.5, (m.y - nw.y) / (se.y - nw.y) * (S - 1) + 0.5]; };
    var ringsOf = function (e) {
      if (e.type === 'way') return e.geometry && e.geometry.length > 3 ? [e.geometry] : [];
      return joinRings((e.members || []).filter(function (m) { return m.type === 'way' && m.geometry && /^(outer|inner)$/.test(m.role); }).map(function (m) { return m.geometry; }));
    };
    var path = function (cx, rings) { cx.beginPath(); rings.forEach(function (r) { r.forEach(function (p, i) { var q = pt(p); if (i) cx.lineTo(q[0], q[1]); else cx.moveTo(q[0], q[1]); }); cx.closePath(); }); };
    var polys = els.filter(function (e) { var c = e.tags && classifyOsm(e.tags); return c && (e.type === 'relation' || (e.geometry && e.geometry.length > 3 && e.geometry[0].lat === e.geometry[e.geometry.length - 1].lat && e.geometry[0].lon === e.geometry[e.geometry.length - 1].lon)); });
    var idx = new Uint8Array(S * S); // class index per pixel, grass = 0 background; later classes overwrite earlier (water last)
    for (var k0 = 1; k0 < LAND_CLASSES.length; k0++) { // one layer canvas at a time; alpha > 127 counts as inside so edges stay hard
      var cv = new OffscreenCanvas(S, S), cx = cv.getContext('2d'), any = false;
      cx.fillStyle = '#fff';
      polys.forEach(function (e) { if (classifyOsm(e.tags) === LAND_CLASSES[k0]) { any = true; path(cx, ringsOf(e)); cx.fill('evenodd'); } });
      if (!any) continue;
      var d = canvasBytes(cv, S, 3);
      for (var j = 0; j < d.length; j++) if (d[j] > 127) idx[j] = k0;
    }
    var mask = new Uint8Array(S * S);
    for (var k = 0; k < LAND_CLASSES.length; k++) {
      for (var j = 0; j < idx.length; j++) mask[j] = idx[j] === k ? 255 : 0;
      ctx.addFile('masks/' + LAND_CLASSES[k] + '.png', await encodePng8(mask, S));
    }
    idx = null; mask = null;
    for (var kind of ['roads', 'rivers']) {
      var lc = new OffscreenCanvas(S, S), lx = lc.getContext('2d');
      lx.fillStyle = '#000'; lx.fillRect(0, 0, S, S); lx.strokeStyle = '#fff'; lx.lineCap = lx.lineJoin = 'round';
      els.forEach(function (e) {
        var l = e.type === 'way' && e.tags && e.geometry && osmLine(e.tags);
        if (!l || l.kind !== kind) return;
        lx.lineWidth = Math.max(1, Math.round(l.m / mpp)); lx.beginPath(); e.geometry.forEach(function (p, i) { var q = pt(p); if (i) lx.lineTo(q[0], q[1]); else lx.moveTo(q[0], q[1]); }); lx.stroke();
      });
      ctx.addFile(kind + '.png', await encodePng8(canvasBytes(lc, S), S));
    }
    ctx.addCredit(OSM_CREDIT);
  }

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
    var inc = state.include || { heightmap: true, colour: true, masks: true }; // which optional parts to write
    var estMB = Math.max(1, Math.round(((inc.heightmap ? size * size * 2 : 0) + Math.min(size, 4096) * Math.min(size, 4096) * 0.5 + (inc.colour ? colourSide * colourSide * 0.5 : 0)) / 1048576));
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
    var n = normalise(heights), colourMs = 0, colourSource = '';
    if (inc.colour && typeof GeoTIFF !== 'undefined') {
      try {
        var col = await colourJpeg(b, colourSide, ctx, warnings, function (m) { onProgress(m, warnings); });
        if (state.countries && state.countries.length) colourSource = await addCountries(col.cv, state.countries, b, colourSide, ctx, warnings, function (m) { onProgress(m, warnings); });
        else colourSource = 'Sentinel-2 100%';
        ctx.addFile('colour.jpg', new Uint8Array(await (await col.cv.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer())); colourMs = col.ms;
      } catch (e) { ctx.addFailure('Sentinel-2 colour', e.message); warnings.push('colour.jpg not saved. ' + e.message); }
    }
    if (inc.masks) {
      onProgress('Fetching OpenStreetMap…', warnings);
      try { await osmFiles(b, size, ctx); }
      catch (e) { ctx.addFailure('OpenStreetMap masks', e.message); warnings.push('OpenStreetMap masks not saved. ' + e.message); }
    }
    var satOut = Math.min(size, SATELLITE_MAX_SIZE), satJpg = null, satFailed = '';
    if (state.satellite) {
      if (satOut < size) warnings.push('Satellite texture capped at ' + SATELLITE_MAX_SIZE + ' x ' + SATELLITE_MAX_SIZE + ' pixels (heightmap is ' + size + ').');
      try { satJpg = await satelliteJpeg(b, satOut, function (m) { onProgress(m, warnings); }); }
      catch (e) { satFailed = e.message; warnings.push('Satellite texture not saved. ' + e.message); }
    }
    onProgress('Writing files…', warnings);
    if (nrcan) ctx.addCredit(NRCAN_ZIP_CREDIT);
    if (zoom !== null) ctx.addCredit(CREDITS);
    if (!inc.heightmap) {
      // left out on request; terrain-settings.txt still gives the scale
    } else if (state.engine === 'unity') {
      // Unity's heights array starts at the terrain's south edge (unverified), so rows go south-first.
      ctx.addFile('heightmap.raw', encodeRaw(n.u16, size, true));
    } else {
      ctx.addFile('heightmap.png', await encodePng16(n.u16, size));
    }
    if (satFailed) ctx.addFailure('satellite', satFailed);
    ctx.addFile('terrain-settings.txt', settingsText({ engine: state.engine, size: size, lowest: n.lowest, highest: n.highest, sideMetres: side, bounds: b, zoom: zoom === null ? 'none' : zoom, heightSource: heightSource, colourSource: colourSource, nrcan: nrcan, warnings: warnings, satellite: state.satellite ? satOut : 0 }));
    try {
      if (typeof window !== 'undefined' && window.__failSource === 'preview') throw new Error('forced failure (test hook)');
      ctx.addFile('preview.png', await hillshadePng(heights, size, side / (size - 1)));
    } catch (e) { ctx.addFailure('preview', e.message); warnings.push('preview.png not saved. ' + e.message); }
    ctx.addFile('CREDITS.txt', ctx.credits.join('\n') + '\n');
    if (ctx.failures.length) ctx.addFile('FAILED.txt', 'These sources failed; the rest of the export is complete.\n' + ctx.failures.join('\n') + '\n');
    var zipName = round3(cLat) + '_' + round3(cLon) + '-' + state.engine + '-' + size + '.zip';
    download(zipName, makeZip(ctx.files), 'application/zip');
    if (satJpg) download('satellite.jpg', satJpg, 'image/jpeg'); // Esri imagery stays outside the zip (licence warning)
    return { warnings: warnings, lowest: n.lowest, highest: n.highest, failures: ctx.failures, estimateMB: estMB, zipName: zipName, colourMs: colourMs };
  }

  var Heightmap = {
    COUNTRIES: COUNTRIES, countriesFor: countriesFor, TILE_URL: TILE_URL, SATELLITE_URL: SATELLITE_URL, MAX_ZOOM: MAX_ZOOM, MAX_TILES: MAX_TILES, DATA_RESOLUTION_M: DATA_RESOLUTION_M,
    decodeTerrarium: decodeTerrarium, lngLatToPixel: lngLatToPixel, pickZoom: pickZoom, sampleGrid: sampleGrid, bicubic: bicubic, LCC: LCC, UTM: UTM, pickTerrariumZoom: pickTerrariumZoom,
    normalise: normalise, encodeRaw: encodeRaw, encodePng16: encodePng16, settingsText: settingsText, makeZip: makeZip, classifyOsm: classifyOsm, osmLine: osmLine, export: exportHeightmap
  };
  if (typeof window !== 'undefined') window.Heightmap = Heightmap;
  if (typeof module !== 'undefined') module.exports = Heightmap;
})();
