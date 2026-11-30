# Heightmap exporter

The status is built and awaiting aj's QA: the map page (#2), height export (#3), satellite texture (#4) and import guide (#5) all work, and every automated test passes.

## Flow
1. `index.html` shows a Leaflet map over OpenStreetMap tiles. You drag a box on it, and the box is held square.
2. The page works out which elevation tiles cover the box. It picks the zoom level whose ground resolution is closest to the export's metres per pixel, without going above zoom 15, which is the finest the data has.
3. Each tile `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` is drawn to a canvas and decoded per pixel as `height = R*256 + G + B/256 - 32768` metres.
4. The tiles are stitched into one grid. Bilinear sampling then picks the export size × size points inside the box, taking latitude and longitude through Web Mercator.
5. The heights are scaled from the lowest to the highest point into 0 to 65535.
6. These files are written:
   - Unity: `.raw`, little-endian uint16 with no header, rows from north to south.
   - Unreal: a 16-bit greyscale `.png`, deflated with the browser's `CompressionStream`.
   - `terrain-settings.txt` and `preview.png`, plus `satellite.jpg` when the satellite box is ticked.

## Choosing what is exported
- `index.html` has an **Include in the export** fieldset (`#inc-heightmap`, `#inc-colour`, `#inc-masks`, all ticked) that sets `state.include`. `exportHeightmap` in `heightmap.js` skips `colourJpeg`, `osmFiles` or the heightmap file for an unticked part, and leaves it out of the size estimate; heights are still fetched for `terrain-settings.txt` and `preview.png`. A missing `state.include` means all on. Export is disabled when nothing (including the satellite box) is ticked.

## Scale maths
- The box side in metres is the ground distance across the box, measured at its centre latitude.
- **Unity Terrain:** width = length = box side in metres; height = highest point − lowest point, in metres.
- **Unreal Landscape:** X = Y = (box side in metres ÷ (size − 1)) × 100 cm; Z = (highest − lowest) × 100 ÷ 512. Unreal maps the full 16-bit range to 512 units at a Z scale of 100. This formula is unverified until aj imports a file.

## Limits
- Size options. Unity: 513, 1025, 2049, 4097. Unreal: 505, 1009, 2017, 4033, 8129.
- The page warns when the export's metres per pixel is finer than the source tile's metres per pixel.
- One export is limited to a set number of tiles, which is a setting at the top of `heightmap.js`.

## Satellite texture (prototyping only)
- Optional checkbox, off by default. Tiles come from `SATELLITE_URL` (Esri World_Imagery, y before x), zoom picked so tile resolution is at most the output metres per pixel, capped at 18 and stepped down to `MAX_TILES`.
- Output is `satellite.jpg` (quality 0.9), heightmap size capped at 4096, same square box, north up. A cap or a failed tile is reported in the status; a failed tile never blocks the heightmap files.
- Esri imagery may not ship in a game you sell. `terrain-settings.txt` carries that line and the Esri credit when ticked.

## Location search (built, issue #6; awaiting aj's QA)
- A search input sits at the top of the map. After 400 ms with no typing and at least 3 characters, it requests `https://photon.komoot.io/api/?q=<text>&limit=5`, and an `AbortController` cancels the previous request.
- Results are GeoJSON features. Choosing one calls `map.fitBounds` on `properties.extent` (`[minLng, maxLat, maxLng, minLat]`) when it exists, otherwise `setView([lat, lng], 12)`.
- Text matching `lat, lng` within the valid ranges skips the request and calls `setView` directly.
- The search only moves the map. `state` and the export are untouched.

## One-package export (planned, issue #8; heights built in #9)
- **Heights (#9):** Canada's HRDEM 1 m, then 2 m, then MRDEM-30, read as cloud-optimised GeoTIFFs from `canelevation-dem` (browser permission and range reads checked), converted from EPSG:3979. Elsewhere, Terrarium tiles at the zoom closest to 30 m per pixel, resampled bicubically. The finer zoom 15 tiles carry 1 m stair steps (measured at Lake Louise).
- **Zip (#10, built):** `makeZip` in `heightmap.js` writes a stored zip; one download per export named `<lat>_<lon>-<engine>-<size>.zip` (centre, 3 decimals). A per-export context has `addFile`, `addCredit(text)` and `addFailure(source, reason)`; `CREDITS.txt` lists sources used, `FAILED.txt` (only when needed) lists failed sources. Only heights failing is fatal. The status line shows `Estimated download: N MB` (colour capped at `COLOUR_MAX` = 8192). `satellite.jpg` stays a separate download. Test hook: `window.__failSource = 'preview'`.
- **Colour (#11, built):** `colourJpeg` in `heightmap.js`. Earth Search STAC `sentinel-2-l2a`, at most 8 scenes (least cloudy first) from the last 12 months; each scene read as COG windows (TCI at the overview nearest the output m/pixel, SCL at 20 m), projected with `Heightmap.UTM` (Krueger series, zone from `proj:epsg`), bilinear RGB, nearest SCL; SCL 0,1,3,8,9,10 masked (snow kept); per-pixel median; pixels with no clean sample take the least cloudy scene (warning above 2%). Written as `colour.jpg` (quality 0.9, same grid as the heightmap, capped at `COLOUR_MAX` = 8192; above 4096 px processed in 1024-row strips). Failure goes to `FAILED.txt` as `Sentinel-2 colour`. Measured colour time at 1025 px, 8 scenes: 2.3 km Lake Louise box 13.1 s (second run 12.9 s); 10 km box 14.3 s (one run). Alignment against the heightmap lake is not verified: in the Louise box the lowest heights are a NE-corner creek, not the lake, so the lowest-elevation test cannot find it.
- **Countries (#12, built):** `COUNTRIES` at the top of `heightmap.js` (id, name, rough bbox, tile URL, maxZoom, licence, credit, enabled). Browser downloads allowed on 2026-11-29 for France, the Netherlands, Spain, Austria and the USA; Switzerland is listed but disabled (licence unconfirmed). Measured maxZoom (one tile over land): France 19 (z20 gave 404), Netherlands 19, Spain 19, Austria 19 (these three also answered at z20, held at 19), USA 16 (z17 gave 404). `index.html` shows a checkbox per country whose bbox meets the box (checked by default). On export `countryLayer` builds the tile mosaic at the finest zoom not coarser than the output m/pixel (capped by maxZoom and `MAX_TILES`), `addCountries` composites it over the Sentinel-2 canvas where tiles are valid (failed or uniform black/white tiles count as no data; first country in table order wins), and `terrain-settings.txt` gets a `Colour source` line with percentages. Needs the Sentinel-2 colour to have worked (composited over it).
- **OpenStreetMap (#13, built):** `osmFiles` in `heightmap.js`. One Overpass POST per export (`OVERPASS_URLS` tried in order, `out geom;`); `classifyOsm` sorts areas into six classes (first match wins, grass default, drawn forest, built_up, bare_rock, snow_ice, water on top, hard edges) into one class index, then `masks/*.png` are written one at a time (8-bit, 255 = in class), plus `roads.png` and `rivers.png` (line width = real width / metres per pixel, minimum 1 px). Images only, credit added, failure goes to `FAILED.txt` as `OpenStreetMap masks`. Tested with Overpass stubbed (`tests/osm.test.js`, fixture `tests/fixtures/overpass-louise.json`); the live Overpass call is untested from the sandbox, where both servers are unreachable.
- **README (#14, part done):** `README.md` now covers every zip file, the Sharper aerial photo step, Unity and Unreal colour and mask import (untested in both engines), the exact `CREDITS.txt` lines and the limits. The acceptance run is still open.
