- 2026-11-30: choose what an export makes. New "Include in the export" tick boxes (Heightmap, Colour picture, Land masks, roads and rivers; all on) in `index.html`; `exportHeightmap` skips unticked parts; Export is disabled when nothing is ticked. `tests/export.test.js` now stubs Overpass (it failed in the sandbox since #13) and checks a colour-only zip.
- 2026-11-30: started choosing what an export makes: `heightmap.js` reads `state.include` (all on by default) and leaves unticked parts out of the size estimate only; tick boxes and file skipping wait for approval.
- 2026-11-30: proposed choosing which parts an export makes (heightmap, colour picture, land masks); waiting for approval, no code changed yet. Handoff note added.
- 2026-11-29 #14: README guide for the one-package export (zip contents, colour and mask import steps for Unity and Unreal, credits, limits); acceptance run pending.
- 2026-11-29 #13: OpenStreetMap land masks (forest, grass_fields, water, bare_rock, snow_ice, built_up) plus roads.png and rivers.png in the zip; live Overpass call untested from the sandbox.
- 2026-11-29 #12: per-country government aerial photo toggles (France, Netherlands, Spain, Austria, USA; Switzerland disabled) composited over the Sentinel-2 colour, with credits and a Colour source line.
- 2026-11-29 #11: cloud-free Sentinel-2 colour.jpg in the zip (up to 8 scenes over 12 months, SCL cloud mask, per-pixel median, UTM projection); credit line added.
- 2026-11-29 #10: one zip per export (`makeZip`, stored) with `CREDITS.txt` and, only on failure, `FAILED.txt`; size estimate in the status line; satellite.jpg stays separate.

- 2026-11-29 #9: heights built. `heightmap.js` tries HRDEM 1 m, 2 m, then MRDEM-30 (COG range reads via `vendor/geotiff/`, tile index `data/canelevation-index.json`, needs http, skipped on file://), then Terrarium at about 30 m per pixel (not below 22 m) with bicubic resampling; preview.png up to 4096 px; `terrain-settings.txt` has a Height source line.
