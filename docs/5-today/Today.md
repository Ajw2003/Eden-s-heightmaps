# Today

## 2026-11-28

- Wrote the proposal for the real-world heightmap exporter: `docs/plans/heightmap-exporter.html`, built from `docs/plans/heightmap-exporter.page.json`.
- Applied 13 reviewer findings to the proposal (Unreal scale numbers, data coverage, credits, square box, background-map question).
- Added `docs/page-style.json` set to the default page style.
- Waiting on aj: answers to the four questions on the proposal page.
- aj approved the design: "Design approved: heightmap exporter 1A 2A 3B 4A". Logged in `docs/6-decisions/Decisions.md`.
- Opened issue #1 (Heightmap exporter) with four sub-issues: #2 (Map page), #3 (Height export), #4 (Satellite texture), #5 (Import guide and end-to-end check).
- Wrote the system doc `docs/4-systems/heightmap-exporter.md` and the build plan page `docs/plans/heightmap-exporter-build.html`, with 7 reviewer fixes applied.
- Waiting on aj: "Build plan approved: heightmap exporter".
- Step 1 built and merged: `index.html` map page with a square box and the engine size picker (issue #2). `node tests/map-page.test.js` printed PASS.
- Step 2 (height export, #3) handed to a builder. Added `.gitignore` so helper worktrees stay out of commits.
- Step 2 built and merged: `heightmap.js` height export (#3). `node tests/heightmap.test.js` and `node tests/export.test.js` pass; the live Fuji export peaks at 3758.8 m (real height 3776 m).
- Removed the two finished helper worktrees, which an autosave had recorded in git.
- Step 3 built and merged: optional satellite texture (#4). All four test files pass in my own run; `satellite.test.js` uses fake Esri tiles because this sandbox cannot reach Esri.
- Step 4 built and merged: README import guide (#5). After the final merge I ran all five test files and each one passed.
- The acceptance round passed 5 of 5 criteria and the stamp is in `docs/qa/heightmap-exporter/`. Logged deviation D1: a box that needs too many tiles now uses coarser data instead of being refused.
- QA page: `docs/plans/qa.html`. Issues #1 to #5 are moved to `needs review`.
- aj made the repository public and turned on GitHub Pages from `ccr-b2c11e22-3y7r7x`. The Pages build (run 46185253512) succeeded. Live link: https://ajw2003.github.io/Eden-s-heightmaps/ (this sandbox cannot open it). Added the link to the README.
- aj asked for place search. Wrote the proposal `docs/plans/location-search.html` and applied 6 reviewer fixes. Waiting on aj's two picks.
- aj approved the location search design (1A 2A). Opened issue #6 (Location search) with sub-issue #7 (Search box). Wrote the build plan `docs/plans/location-search-build.html` and applied 4 reviewer fixes.
- Location search built and merged (#7). After fixing the test tolerance, all 6 test files pass in my own runs. The acceptance round passed 4 of 4. Logged 2 decisions (out-of-range numbers are searched as text; zoom buttons moved to the bottom right) and 1 deviation (the map-centre tolerance is 0.001 degrees). QA page: `docs/plans/location-search-qa.html`. Issues #6 and #7 are moved to needs review.
- The Pages build succeeded with location search (run 46188388446). Sent aj `docs/plans/location-search-qa.html`.
- aj asked whether satellite textures can ship in sold games. Researched the licences (EOX Sentinel-2 cloudless 2016 is CC BY 4.0; ESA WorldCover is CC BY 4.0; NAIP's status is under review) and wrote the proposal `docs/plans/shippable-texture.html`, applying 6 reviewer fixes.
- Checked from here: the ESA WorldCover AWS files refuse browser downloads (the permission check returned 403). The EOX, Terrascope and Planetary Computer servers are blocked by this sandbox. Added this to the proposal.
- aj reported that the heightmap looked low-resolution next to the satellite image. Found: preview.png is shrunk to 820 px on purpose, and heightmap.raw is full size. Real artefacts: 1 m height steps in the source data, and faint tile-edge lines of about 0.05 m. Tested 10 m and 20 m smoothing on a Lake Louise export. Proposal: `docs/plans/heightmap-smoothing.html`.
- aj asked to remove the steps without blur, at the colour photo's quality. Checked from here: Canada's lidar and MRDEM-30 allow browser downloads; Lake Louise has no 1 m or 2 m lidar (the nearest is 48.4 km away); Copernicus refuses browsers (403). Zoom 12 tiles with bicubic blending remove most steps. Proposal `docs/plans/sharper-heights.html` replaces `heightmap-smoothing.html`.
- aj asked how similar projects handle data licences. Researched four routes: open data; streaming live through Esri's ArcGIS Maps SDK or Cesium with Google tiles; licensing, as Flight Simulator does with Blackshark.ai; real shape plus generated detail. Page `docs/plans/how-others-do-it.html`, with 6 reviewer fixes applied.
- Moved this session to a new personal environment, `Eden-s-heightmaps`, which allows 12 hosts. Tested from here: the aerial photo services for France, the Netherlands, Spain, Switzerland, Austria and the USA, plus Sentinel-2, all allow browser downloads; the OpenStreetMap data service timed out. Licences are still unconfirmed. Wrote the proposal `docs/plans/one-package.html`, which replaces shippable-texture.html, and applied 5 reviewer fixes.
- Licence check of the government photos: France (Licence Ouverte 2.0), the Netherlands, Spain and Austria (CC BY 4.0) allow commercial use with credit. Switzerland and the USA need a closer look.
- aj approved the one-package design (1A 2A 3A 4A). Opened issue #8 with steps #9 to #14. Wrote the decisions entry, the system doc section and the build plan `docs/plans/one-package-build.html`, applying 5 reviewer fixes.
- Build started for the one-package export. Overpass is unreachable from this sandbox (TLS drop twice on overpass-api.de; overpass.private.coffee timed out), logged as deviation D1. Built a Canada lidar tile index (58 tiles at 1 m, 64 at 2 m) and found a lidar test point (54.7283, -119.1938). Step #9 handed to a builder.
- Step #9 (sharper heights) built and merged. Ran all three live checks myself: Lake Louise uses MRDEM 30 m with no stair maze (9.5 s); the lidar point uses 1 m lidar with sharp detail (4.0 s); Fuji uses Terrain Tiles zoom 12, highest 3755.0 m. Unit tests pass.
- Step #10 (zip export) built and merged. I ran heightmap, failure, export, satellite and heights (lidar) tests myself; all pass. Exports now download one zip with CREDITS.txt, plus FAILED.txt when a source fails.
- Step #11 (Sentinel-2 colour) built and merged. Lake Louise colour comes from 8 scenes from 2026 with no clouds (13.3 s). I fixed the alignment check: 95.7% of the heightmap's lake is lake in colour.jpg (deviation D2).
- Step #12 (country photos) built and merged. I ran the countries nl, sea and ch tests and the unit tests myself; all pass. The Netherlands photo has 20.8 times the detail of Sentinel-2 (Laplacian measure). Max zooms: FR, NL, ES and AT 19, US 16.
- Step #13 (OpenStreetMap masks) built and merged. I ran osm louise (water.png covers 97.6% of the colour lake), osm down (FAILED.txt names both servers) and the unit tests myself; all pass. The live Overpass call is still untested from the sandbox; each server has a 75 s limit.
- Step #14 README guide merged. I added an empty-answer OpenStreetMap stand-in to readme-screenshots.js (unreachable from the sandbox); it passes, and I looked at the after-export screenshot.
- One-package acceptance passed 7 of 7 and is stamped. QA page: `docs/plans/one-package-qa.html`. Issues #8 to #14 are moved to needs review. Logged: 2 deviations (D1 Overpass untested from the sandbox, D2 overlap test) and 1 decision (K1 rough country outlines).

## 2026-11-30

- Proposed tick boxes to choose what an export makes (heightmap, colour picture, land masks). aj typed "skip design"; one edit went in (`state.include` read in `heightmap.js`, used only by the size estimate).
- aj typed "design loop off". Finished the tick boxes; `tests/export.test.js` passes with a colour-only case. Screenshot: `docs/qa/choose-export/panel.png`.
- Waiting on aj: try a colour-only and a heightmap-only export on the live site once this branch is deployed or merged.
