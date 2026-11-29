# Round 1

C1: PASS - Lake Louise run passed with "8 scenes, 0 unfilled px" for colour.jpg at 1025 px; the test asserts the Copernicus credit; louise-colour.jpg shows no cloud; the 12-month window is set in code (heightmap.js S2_MONTHS = 12, STAC search window), not asserted by a test - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/run-1.txt
C2: PASS - the Utrecht box shows only the Netherlands toggle, on by default; on gives "Netherlands aerial photo 100%" with the Beeldmateriaal credit; off gives Sentinel-2 with detail 1.43 vs 29.72; a North Sea box shows no toggles (run-3.txt) - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/run-2.txt
C3: PASS - with the hand-made Overpass fixture (live Overpass unreachable from the sandbox): six masks plus roads.png and rivers.png in the zip, every pixel in exactly one mask, water.png covers 97.6% of the colour lake - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/run-5.txt
C4: PASS - forced preview failure still gives a zip with FAILED.txt "preview: forced failure"; both Overpass servers at 503 give a zip with FAILED.txt naming both (run-6.txt); run-4.txt timeout superseded - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/run-11.txt
C5: PASS - "1 m lidar (NRCan HRDEM)" inside lidar (run-7.txt), "MRDEM 30 m (NRCan)" at Lake Louise, "Terrain Tiles zoom 12" at Fuji with highest 3755 m (run-9.txt); run-8.txt timeout superseded - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/run-12.txt
C6: PASS - with satellite ticked, satellite.jpg downloads separately and the zip entry list has no Esri file (asserted) - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/run-10.txt
C7: PASS - lidar relief is crisp, the Utrecht photo is sharp, Lake Louise colour is natural and cloud-free, and the heightmap lake sits inside the colour lake with an even rim - /home/user/Eden-s-heightmaps/docs/qa/one-package/round-1/louise-align.png
STATUS: pass
