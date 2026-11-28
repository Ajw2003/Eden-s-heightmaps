# Round 1

C1: PASS - run-1.txt exited 0 and reported "Fuji highest point: 3758.8 m", 17.2 m below 3,776 m; elevation tiles came live from AWS and the test asserts Math.abs(hi - 3776) < 50 against the downloaded terrain-settings.txt - /home/user/Eden-s-heightmaps/docs/qa/heightmap-exporter/round-1/run-1.txt
C2: PASS - the test opens the page via file://, checks heightmap.raw is exactly 513*513*2 bytes (526338) and heightmap.png has the PNG signature, bit depth 16 and width 1009; exit 0 - /home/user/Eden-s-heightmaps/docs/qa/heightmap-exporter/round-1/run-1.txt
C3: PASS - "ticked: satellite.jpg 513x513" and "unticked: no satellite.jpg, no satellite section, no Esri requests"; the test asserts the prototyping-only note text; exit 0 - /home/user/Eden-s-heightmaps/docs/qa/heightmap-exporter/round-1/run-2.txt
C4: PASS - the panel shows a "Satellite texture (prototyping only)" tick box with "Prototyping only: Esri imagery may not ship in a game you sell." directly under it - /home/user/Eden-s-heightmaps/docs/qa/heightmap-exporter/round-1/satellite-option.png
C5: PASS - index.html loads https://tile.openstreetmap.org/{z}/{x}/{y}.png and the bottom-right shows "Leaflet | © OpenStreetMap contributors"; the map area is a stubbed plain tile because the sandbox cannot reach OSM - /home/user/Eden-s-heightmaps/docs/qa/heightmap-exporter/round-1/2-box-drawn.png
STATUS: pass
