# Decisions

## 2026-11-28: Design approved, heightmap exporter

aj approved the proposal `docs/plans/heightmap-exporter.html` with "Design approved: heightmap exporter 1A 2A 3B 4A".

- **1A, height data:** free AWS Terrain Tiles (Terrarium PNGs). There is no key or account, and the tiles allow browser downloads (an open CORS header was checked live). Google's Elevation API was rejected because it charges per point and its terms forbid saving results.
- **2A, tool form:** a single browser page that serves both engines.
- **3B, satellite texture:** included, for prototyping only. Source: Esri World Imagery. Its terms do not allow it to ship in a game you sell, so the page and the settings note both say so.
- **4A, background map:** OpenStreetMap, with its credit line shown on the map.
- **Decided by me (logged in `docs/qa/heightmap-exporter/ledger.md`):** the box is held square, and the files arrive as separate downloads rather than a zip.
- **Decided by me:** Leaflet 1.9.4 (BSD-2 licence) is copied into `vendor/leaflet/` so the page opens straight from disk with no CDN.

## 2026-11-28: Design approved, location search

aj approved `docs/plans/location-search.html` with "Design approved: location search 1A 2A".

- **1A, search service:** Photon (photon.komoot.io), a free OpenStreetMap search with no key. Its public server is fair-use only, with no uptime promise.
- **2A, timing:** results appear as you type, after a 400 ms pause and at least 3 characters.
- **Decided by me:** typed `lat, lng` coordinates move the map with no search. A failed search leaves the map where it is and says so in one line.
- Tracked in issue #6, with the step in #7.

## 2026-11-29: Design approved, one package

aj approved `docs/plans/one-package.html` with "Design approved: one package 1A 2A 3A 4A". It replaces `docs/plans/shippable-texture.html` and `docs/plans/heightmap-smoothing.html`. Heights follow option A of `docs/plans/sharper-heights.html`.

- **1A, default colour:** a cloud-free Sentinel-2 image from the last 12 months, at most 8 scenes.
- **2A, country toggles:** a toggle for each country the box touches, switched on by default.
- **3A, map data:** six OpenStreetMap land masks plus road and river lines, as images only.
- **4A, failures:** export the rest and list what failed in `FAILED.txt`.
- **Licences checked 2026-11-29:**
  - Confirmed: France (Licence Ouverte 2.0); Netherlands, Spain and Austria (CC BY 4.0); USA (public domain, per the AWS registry and USDA; the USGS service lists no use constraints).
  - Not confirmed: Switzerland. swisstopo's site was unreachable from here, so its toggle stays disabled.
- **Esri:** stays a prototype-only tick box, never inside the zip. aj asked whether converting Esri tiles online, without saving them, would avoid the terms; it doesn't, because any processing must receive the tiles.
- **Environment:** this session moved to a personal environment, `Eden-s-heightmaps`, which allows 12 hosts so the sources can be tested.
- Tracked in issue #8, with steps #9 to #14.
