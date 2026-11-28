C1. 1A: a live export of Mount Fuji from AWS Terrain Tiles reports a highest point within 50 m of 3,776 m | proof: run | page: tests/export.test.js
C2. 2A: the page opened from disk (file://) exports both a Unity .raw of size×size×2 bytes and an Unreal 16-bit .png | proof: run | page: tests/export.test.js
C3. 3B: ticking the satellite box gives satellite.jpg at the chosen size, unticking gives none, and the page shows the prototype-only warning | proof: run | page: tests/satellite.test.js
C4. 3B: the panel shows the satellite tick box with the note "Prototyping only: Esri imagery may not ship in a game you sell." | proof: still | page: docs/qa/heightmap-exporter/satellite-option.png
C5. 4A: the map uses OpenStreetMap tiles and shows the "© OpenStreetMap contributors" credit line | proof: still | page: docs/images/2-box-drawn.png
