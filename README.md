# Eden-s-heightmaps

This tool turns any square patch of the real Earth into a terrain file that you can load into Unity or Unreal Engine, so you can start a game level from a real place instead of a blank plane.

**Use it online:** https://ajw2003.github.io/Eden-s-heightmaps/

## What you get

Each export downloads one zip, named like `51.417_-116.218-unity-1025.zip` (place, engine, size), holding these files:

- **The heightmap.** For Unity this is a `.raw` file, and for Unreal it is a 16-bit greyscale `heightmap.png`. A heightmap is a picture where each pixel stores how high the ground is at that spot. This is the file the engine turns into a landscape.
- **`colour.jpg`.** A cloud-free satellite colour picture of the same box, built from Sentinel-2 photos (10 metres per pixel) and, where you tick a country, a sharper government aerial photo. It lines up with the heightmap and is for painting the terrain.
- **`masks/*.png`.** Six greyscale pictures (`forest`, `grass_fields`, `water`, `bare_rock`, `snow_ice`, `built_up`) that say what covers the ground at each pixel. They are for painting terrain layers.
- **`roads.png` and `rivers.png`.** White lines on black, from OpenStreetMap. They are guides for placing roads and water.
- **`terrain-settings.txt`.** The numbers you must type into the engine so the terrain has the right real-world size and height. Every step below that mentions a value reads it from this file.
- **`preview.png`.** A shaded picture of the terrain, so you can check it looks right before importing.
- **`CREDITS.txt`.** One line per data source used. Keep it with the terrain.
- **`FAILED.txt`.** Only if a source failed; the rest of the export is still in the zip.
- **`satellite.jpg`.** Only if you tick the satellite box. It is a separate download, never inside the zip, and it is for prototyping only (Esri imagery may not ship in a game you sell). A photo of the same area that you can paint onto the terrain.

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
6. Optional: under **Include in the export**, untick what you don't want: **Heightmap** (`heightmap.raw` or `heightmap.png`), **Colour picture** (`colour.jpg`), or **Land masks, roads and rivers** (`masks/`, `roads.png`, `rivers.png`). For just colour, untick the other two. `terrain-settings.txt`, `preview.png` and `CREDITS.txt` always come along. The height data is still downloaded either way, because the settings file and preview need it. Export stays greyed out while nothing is ticked.
7. Optional: under **Sharper aerial photo**, untick any country whose aerial photo you do not want. This list only appears when your box touches a supported country (see "Supported countries").
8. Optional: tick **Satellite texture (prototyping only)**. This is the separate `satellite.jpg`, not the colour picture in the zip.
9. Press **Export**. The export is one zip, so your browser saves one file (plus `satellite.jpg` if you ticked it). If your browser asks whether to allow multiple downloads, allow it.
10. Wait until the status under the button says "Done. Files downloaded."

   ![The status after export](docs/images/3-after-export.png)

The screenshots show a plain map background because the sandbox that captured them could not reach the map server. In your browser you will see the normal street map.

## Import into Unity

> Not yet tested in Unity, and that includes every colour and mask step below; if the terrain comes out mirrored north–south, tick Flip Vertically and please report it.

1. In Unity, choose **GameObject > 3D Object > Terrain**.
2. Select the new Terrain, open its **Terrain Settings** (the gear icon in the Inspector), and find the **Mesh Resolution** section.
3. Set **Terrain Width** and **Terrain Length** to the "Terrain Width = Length" value in `terrain-settings.txt`, and **Terrain Height** to the "Terrain Height" value. All are in metres.
4. Set **Heightmap Resolution** to the "Heightmap Resolution" value in `terrain-settings.txt`. Unity may adjust it to the nearest size it supports.
5. Press **Import Raw...** in the same section and choose the exported `.raw` file.
6. In the import window set **Depth** to **16 bit**, **Byte Order** to **Windows**, and leave **Flip Vertically** switched off. Set Width and Height to the same size as the Heightmap Resolution, then press **Import**.
7. Optional satellite photo: import `satellite.jpg` into your project, then in the Terrain's **Paint Texture** tool choose **Create Layer**, pick `satellite.jpg`, and set the layer's **Tile Size** X and Y both equal to the terrain width, so the picture is stretched exactly once across the terrain.
8. Colour picture: import `colour.jpg` into your project, then in the Terrain's **Paint Texture** tool choose **Create Layer** and pick `colour.jpg`. Set the layer's **Tile Size** X and Y both equal to the terrain width (the same value as in step 3), so the picture is stretched once over the terrain. Use this instead of step 7; `colour.jpg` is the one that is allowed in a shipped game.
9. Masks as paint weights: for each of the six masks, import your own ground texture (grass, forest floor, water, rock, snow, pavement) and create one Terrain Layer from it with **Create Layer**.
10. Import each mask PNG as the weight of its layer. This guide describes the Terrain Tools package route, which is the simplest one and is unverified: install **Terrain Tools** from the Package Manager, select the Terrain, open its **Paint Texture** tool, choose a layer, and use **Import Splatmap** (in the Terrain Tools menu) with the matching mask PNG. A short editor script that writes the mask pixels into the terrain's alphamaps with `TerrainData.SetAlphamaps` also works; it is not described here.
11. Roads and rivers: import `roads.png` and `rivers.png` and use them as guides, for example as a reference image under your spline tool or as decals, to place roads and water by hand. The tool does not build roads for you.

## Import into Unreal

> Not yet tested in Unreal. The Z scale formula, (highest − lowest) × 100 ÷ 512, assumes Unreal maps the full 16-bit range to 512 units at a Z scale of 100. If your terrain looks too tall or too flat, check that formula first and please report it.

1. In Unreal Engine, open a level and switch to **Landscape mode** (Shift+2).
2. Choose **Manage**, then **New Landscape**, then **Import from File**.
3. Press the **Heightmap File** box and choose the exported `heightmap.png`.
4. Set **Location Z** to the "Location Z" value in `terrain-settings.txt`. It is in centimetres and puts the lowest point of the terrain at its real height.
5. Set **Scale X** and **Scale Y** to the "Scale X = Y" value, and **Scale Z** to the "Scale Z" value, both from `terrain-settings.txt`.
6. Press **Import**.
7. Colour picture: make a material that uses `colour.jpg` as a texture, with its UV scaled so it covers the full landscape once, and use it as the landscape material's base colour.
8. Masks as layer weights: create one landscape layer per mask (in the landscape material add a **Landscape Layer Blend** node for each, and a **Layer Info** asset for each). Then in **Landscape mode** choose **Manage**, then **New Landscape**, then **Import from File**, and in the layer list set each layer's **Layer file** to its mask PNG. Do this in the same import as steps 3 to 6.
9. Roads and rivers: use `roads.png` and `rivers.png` as guides for placing roads and water by hand.

> Steps 7 to 9 are also not yet tested in Unreal.

## Land masks and lines

The zip holds images drawn from OpenStreetMap, at the heightmap size (greyscale, 255 = yes, 0 = no). Every pixel is in exactly one of the six masks, so they work as paint weights, as the two import sections above describe.

- `masks/forest.png`: woods and scrub.
- `masks/grass_fields.png`: everything not in another class (fields, meadows, parks, wetland).
- `masks/water.png`: lakes, reservoirs, riverbanks.
- `masks/bare_rock.png`: rock, scree, sand, beaches, quarries.
- `masks/snow_ice.png`: glaciers.
- `masks/built_up.png`: residential, commercial and industrial land.
- `roads.png` and `rivers.png`: white lines on black, widths scaled to the real road or river width. Use them to place roads, paths and water.

If OpenStreetMap cannot be reached, these files are left out and `FAILED.txt` says so.

## Data and credits

`CREDITS.txt` in the zip holds one line for each source the export used. Your game's credits must carry those lines. The lines are, exactly:

- Colour from Sentinel-2: `Contains modified Copernicus Sentinel data 2025` (the year, or a range such as `2025–2026`, is the year of the photos used).
- Canada lidar or MRDEM heights: `Contains information licensed under the Open Government Licence – Canada (NRCan CanElevation)`
- Terrain Tiles heights: `Elevation data: Terrain Tiles on AWS (Mapzen/Tilezen), including SRTM (NASA), GMTED2010 and 3DEP (USGS), ETOPO1 (NOAA), EU-DEM (Copernicus) and others. Full list: https://github.com/tilezen/joerd/blob/master/docs/attribution.md`
- Masks, roads and rivers: `© OpenStreetMap contributors, ODbL (openstreetmap.org/copyright)`
- Each country aerial photo that was used, one line per country: the "Credit" column in the table below.

Other credits that are not in `CREDITS.txt`:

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

- The elevation data is about 30 metres per pixel, except in Canada, where 1 m or 2 m lidar is used only where it covers your box. Choosing a size finer than the data gives a smoother terrain, not a more detailed one, and the tool warns you.
- The colour picture comes from Sentinel-2, which is 10 metres per pixel. Its side is never larger than 8192 pixels.
- The land masks, roads and rivers come from the Overpass service. Each of its two servers gets 75 seconds; if both fail, those files are left out and `FAILED.txt` says so.
- One export fetches at most 256 data tiles (the `MAX_TILES` setting at the top of `heightmap.js`). A very large box would need more, so the tool uses coarser data instead and tells you in the status.
- The separate satellite photo is never larger than 4096 pixels per side, even if the heightmap is bigger. The status tells you when this happens.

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