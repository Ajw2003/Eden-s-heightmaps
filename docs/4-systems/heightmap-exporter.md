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
