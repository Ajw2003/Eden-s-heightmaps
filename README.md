# Eden-s-heightmaps

This tool turns any square patch of the real Earth into a terrain file that you can load into Unity or Unreal Engine, so you can start a game level from a real place instead of a blank plane.

**Use it online:** https://ajw2003.github.io/Eden-s-heightmaps/

## What you get

Each export downloads one zip, named like `51.417_-116.218-unity-1025.zip` (place, engine, size), holding these files:

- **The heightmap.** For Unity this is a `.raw` file, and for Unreal it is a 16-bit greyscale `heightmap.png`. A heightmap is a picture where each pixel stores how high the ground is at that spot. This is the file the engine turns into a landscape.
- **`terrain-settings.txt`.** The numbers you must type into the engine so the terrain has the right real-world size and height. Every step below that mentions a value reads it from this file.
- **`preview.png`.** A shaded picture of the terrain, so you can check it looks right before importing.
- **`CREDITS.txt`.** One line per data source used. Keep it with the terrain.
- **`FAILED.txt`.** Only if a source failed; the rest of the export is still in the zip.
- **`satellite.jpg`.** Only if you tick the satellite box. It is a separate download, never inside the zip. A photo of the same area that you can paint onto the terrain.

## Open the tool

1. Download this repository as a zip file from GitHub and unzip it, or clone it with git.
2. Double-click `index.html`. It opens in your web browser.

There is nothing to install. The tool works from your disk without a server. It needs internet only for the map pictures and for the elevation (and optional satellite) data it downloads.

## Export a place

1. Find your place. Type a place name or coordinates (like `35.36, 138.73`) in the search box at the top of the map, or zoom and drag the map, using the plus and minus buttons or your mouse wheel.

   ![The tool before drawing](docs/images/1-before-drawing.png)

2. Press **Draw box**.
3. Drag across the map to draw the area you want. The box is always kept square. The panel shows its size in kilometres and the metres of ground each pixel covers.

   ![A box drawn on the map](docs/images/2-box-drawn.png)

4. Under **Engine**, choose Unity or Unreal.
5. Under **Size (pixels per side)**, choose a size. Bigger sizes are more detailed but slower. The list only offers sizes the chosen engine accepts.
6. Optional: tick **Satellite texture (prototyping only)**.
7. Press **Export**. If your browser asks whether to allow multiple downloads, allow it, because the tool saves several files one after another.
8. Wait until the status under the button says "Done. Files downloaded."

   ![The status after export](docs/images/3-after-export.png)

The screenshots show a plain map background because the sandbox that captured them could not reach the map server. In your browser you will see the normal street map.

## Import into Unity

> Not yet tested in Unity; if the terrain comes out mirrored north–south, tick Flip Vertically and please report it.

1. In Unity, choose **GameObject > 3D Object > Terrain**.
2. Select the new Terrain, open its **Terrain Settings** (the gear icon in the Inspector), and find the **Mesh Resolution** section.
3. Set **Terrain Width** and **Terrain Length** to the "Terrain Width = Length" value in `terrain-settings.txt`, and **Terrain Height** to the "Terrain Height" value. All are in metres.
4. Set **Heightmap Resolution** to the "Heightmap Resolution" value in `terrain-settings.txt`. Unity may adjust it to the nearest size it supports.
5. Press **Import Raw...** in the same section and choose the exported `.raw` file.
6. In the import window set **Depth** to **16 bit**, **Byte Order** to **Windows**, and leave **Flip Vertically** switched off. Set Width and Height to the same size as the Heightmap Resolution, then press **Import**.
7. Optional satellite photo: import `satellite.jpg` into your project, then in the Terrain's **Paint Texture** tool choose **Create Layer**, pick `satellite.jpg`, and set the layer's **Tile Size** X and Y both equal to the terrain width, so the picture is stretched exactly once across the terrain.

## Import into Unreal

> Not yet tested in Unreal. The Z scale formula, (highest − lowest) × 100 ÷ 512, assumes Unreal maps the full 16-bit range to 512 units at a Z scale of 100. If your terrain looks too tall or too flat, check that formula first and please report it.

1. In Unreal Engine, open a level and switch to **Landscape mode** (Shift+2).
2. Choose **Manage**, then **New Landscape**, then **Import from File**.
3. Press the **Heightmap File** box and choose the exported `heightmap.png`.
4. Set **Location Z** to the "Location Z" value in `terrain-settings.txt`. It is in centimetres and puts the lowest point of the terrain at its real height.
5. Set **Scale X** and **Scale Y** to the "Scale X = Y" value, and **Scale Z** to the "Scale Z" value, both from `terrain-settings.txt`.
6. Press **Import**.

## Land masks and lines

The zip also holds images drawn from OpenStreetMap, at the heightmap size (greyscale, 255 = yes, 0 = no). Every pixel is in exactly one of the six masks, so they work as paint weights: in Unity, one Terrain Layer per mask; in Unreal, one landscape layer weight map per mask.

- `masks/forest.png`: woods and scrub.
- `masks/grass_fields.png`: everything not in another class (fields, meadows, parks, wetland).
- `masks/water.png`: lakes, reservoirs, riverbanks.
- `masks/bare_rock.png`: rock, scree, sand, beaches, quarries.
- `masks/snow_ice.png`: glaciers.
- `masks/built_up.png`: residential, commercial and industrial land.
- `roads.png` and `rivers.png`: white lines on black, widths scaled to the real road or river width. Use them to place roads, paths and water.

If OpenStreetMap cannot be reached, these files are left out and `FAILED.txt` says so.

## Data and credits

- Elevation data: Terrain Tiles on AWS (Mapzen/Tilezen), including SRTM (NASA), GMTED2010 and 3DEP (USGS), ETOPO1 (NOAA), EU-DEM (Copernicus) and others. Full list: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
- The street map is © OpenStreetMap contributors (https://www.openstreetmap.org/copyright).
- The satellite photo comes from Esri. It is for prototyping only: Esri imagery may not ship in a game you sell. Its credit is "Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community".
- Place search: Photon by Komoot, using OpenStreetMap data.
- The map display uses Leaflet, under the BSD-2 licence. The licence text is in `vendor/leaflet/LICENSE`.

## Supported countries

Under the size picker, "Sharper aerial photo" offers a checkbox for each country your box touches (all on by default). A checked country's aerial photo replaces the satellite colour wherever it has data.

| Country | Source | Licence | Credit |
|---|---|---|---|
| France | IGN BD ORTHO | Licence Ouverte 2.0 | IGN BD ORTHO, Licence Ouverte 2.0 |
| Netherlands | PDOK Luchtfoto | CC BY 4.0 | Beeldmateriaal.nl, CC BY 4.0 |
| Spain | PNOA (IGN) | CC BY 4.0 | PNOA CC-BY 4.0 scne.es |
| Austria | basemap.at | CC BY 4.0 | Datenquelle: basemap.at |
| USA | USGS National Map (NAIP) | Public domain | USDA NAIP / USGS The National Map |
| Switzerland | swisstopo | Not confirmed (disabled) | |

## Limits

- The elevation data is about 30 metres per pixel. Choosing a size finer than that gives a smoother terrain, not a more detailed one, and the tool warns you.
- One export fetches at most 256 data tiles (the `MAX_TILES` setting at the top of `heightmap.js`). A very large box would need more, so the tool uses coarser data instead and tells you in the status.
- The satellite photo is never larger than 4096 pixels per side, even if the heightmap is bigger. The status tells you when this happens.

## Running the tests

You need Node 22 and the Playwright package (which provides a test browser). Run these from the repository folder, one at a time:

```
node tests/heightmap.test.js
node tests/map-page.test.js
node tests/export.test.js
node tests/satellite.test.js
node tests/countries.test.js nl   # also sea, ch
```

A passing run ends with a line saying everything passed, for example `PASS` or `export.test.js: all passed`, and no error text. There is also `node tests/readme-screenshots.js`, which retakes the three screenshots above from the live page and fails if the page no longer has the controls this guide names. It needs internet for the elevation data.