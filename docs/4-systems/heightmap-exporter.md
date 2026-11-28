# Heightmap exporter

The status is partly built: the map page (#2) and the height export (#3) work; the satellite texture (#4) and the import guide (#5) are still to come. Tracking issue: #1 (Heightmap exporter: real places to Unity and Unreal terrain).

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
