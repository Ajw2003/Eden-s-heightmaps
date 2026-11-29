# Handoff: ccr-b2c11e22-3y7r7x

## What the work is for
A browser tool that turns a box drawn on a world map into a 16-bit heightmap that Unity or Unreal imports directly, with a settings note giving the real-world scale. It now has place search too. It is live at https://ajw2003.github.io/Eden-s-heightmaps/ (GitHub Pages, deployed from this branch).

## Where it stands
Both features are in QA. The heightmap exporter waits on aj's Unity or Unreal import test: `docs/plans/qa.html`. Location search waits on aj's real-search test on the live site: `docs/plans/location-search-qa.html`. All 6 test files pass. The Pages build for commit 2749584 succeeded.

## The next step
Open picks: route on `docs/plans/how-others-do-it.html`. Fix first: sharper heights, aj picks A/B/C on `docs/plans/sharper-heights.html` (replaces heightmap-smoothing.html). Then shippable textures. aj answers `docs/plans/shippable-texture.html`.

aj reports on either QA page. On a pass, open a pull request into main that says "Refs #1" and "Refs #6". Pushing to this branch redeploys the live site in about a minute.

## What is unverified
Engine imports, the Unity row order and the Unreal Z scale. Real OpenStreetMap, Esri and Photon responses were faked in tests, because this sandbox blocks those hosts and github.io. Satellite alignment and dark mode were not checked.

## The issue numbers
Heightmap exporter: #1 parent, #2 to #5 steps. Location search: #6 parent, #7 step. All are labelled needs review.
