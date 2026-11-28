C1. 1A: searches go to Photon (photon.komoot.io/api) with limit=5, and typing coordinates sends no request | proof: run | page: tests/search.test.js
C2. 2A: results appear after typing stops without pressing anything, an older search never overwrites a newer one, and fewer than 3 characters sends nothing | proof: run | page: tests/search.test.js
C3. The search box and the results list are readable and do not cover the zoom buttons, on desktop and on a 375px phone | proof: still | page: docs/qa/location-search/search-mobile.png
C4. The earlier heightmap exporter still works: the map, unit, export and satellite tests pass | proof: run | page: tests/
