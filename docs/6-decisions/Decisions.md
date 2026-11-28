# Decisions

## 2026-11-28: Design approved, heightmap exporter

aj approved the proposal `docs/plans/heightmap-exporter.html` with "Design approved: heightmap exporter 1A 2A 3B 4A".

- **1A, height data:** free AWS Terrain Tiles (Terrarium PNGs). There is no key or account, and the tiles allow browser downloads (an open CORS header was checked live). Google's Elevation API was rejected because it charges per point and its terms forbid saving results.
- **2A, tool form:** a single browser page that serves both engines.
- **3B, satellite texture:** included, for prototyping only. Source: Esri World Imagery. Its terms do not allow it to ship in a game you sell, so the page and the settings note both say so.
- **4A, background map:** OpenStreetMap, with its credit line shown on the map.
- **Decided by me (logged in `docs/qa/heightmap-exporter/ledger.md`):** the box is held square, and the files arrive as separate downloads rather than a zip.
- **Decided by me:** Leaflet 1.9.4 (BSD-2 licence) is copied into `vendor/leaflet/` so the page opens straight from disk with no CDN.
