C1. 1A: colour.jpg is a cloud-free Sentinel-2 composite of scenes from the last 12 months, with the Copernicus credit | proof: run | page: tests/colour.test.js
C2. 2A: country toggles appear only for countries the box touches, switched on by default, and switching off falls back to Sentinel-2 | proof: run | page: tests/countries.test.js
C3. 3A: the zip holds six land masks with every pixel in exactly one, plus road and river lines | proof: run | page: tests/osm.test.js
C4. 4A: a failed source still gives a zip, with FAILED.txt naming it | proof: run | page: tests/osm.test.js, tests/failure.test.js
C5. Heights (sharper-heights option A): 1 m lidar where covered, MRDEM 30 m elsewhere in Canada, matched Terrain Tiles elsewhere | proof: run | page: tests/heights.test.js
C6. The Esri satellite file is never inside the zip | proof: run | page: tests/satellite.test.js
C7. Exported pictures look right: sharp lidar relief, a sharp Netherlands photo, the Lake Louise colour and its lake alignment | proof: still | page: docs/qa/one-package/
