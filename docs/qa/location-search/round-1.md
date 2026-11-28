# Round 1

C1: PASS - index.html:155 sets the Photon URL to https://photon.komoot.io/api/ and index.html:198 adds &limit=5; typing "Snowdon" sends exactly one Photon request and shows 5 results; typing "35.36, 138.73" sends no request and moves the map; run printed "1,7 ok" and "2,3,4 ok", exit 0 - /home/user/Eden-s-heightmaps/docs/qa/location-search/round-1/run-1.txt
C2: PASS - results appear after typing with no key pressed; "Sn" sends 0 requests and the list stays hidden; with the first search held back 1.5 s and a second typed, only the second's results show; run printed "6 ok" and "PASS", exit 0 - /home/user/Eden-s-heightmaps/docs/qa/location-search/round-1/run-1.txt
C3: PASS - on the 375px phone the search box and 5 results are dark text on a light panel, long names wrap, and the list ends well above the zoom buttons at the lower right; on desktop nothing overlaps - /home/user/Eden-s-heightmaps/docs/qa/location-search/round-1/search-mobile.png
C4: PASS - map-page, heightmap and satellite tests pass in one run, exit 0; the live export rerun printed "export.test.js: all passed", exit 0 - /home/user/Eden-s-heightmaps/docs/qa/location-search/round-1/run-3.txt
STATUS: pass
