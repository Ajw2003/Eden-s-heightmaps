# Handoff: ccr-b2c11e22-3y7r7x

## What the work is for
A browser tool that turns a box drawn on a world map into a 16-bit heightmap that Unity or Unreal imports directly, with a settings note giving the real-world scale. It now has place search too. It is live at https://ajw2003.github.io/Eden-s-heightmaps/ (GitHub Pages, deployed from this branch).

## Where it stands
Three features are in QA on the live site https://ajw2003.github.io/Eden-s-heightmaps/:
- **Heightmap exporter:** `docs/plans/qa.html`.
- **Location search:** `docs/plans/location-search-qa.html`.
- **One-package export:** `docs/plans/one-package-qa.html`; acceptance passed 7 of 7.

This session runs in the personal environment `Eden-s-heightmaps`, which allows 13 hosts.

## The next step
aj tests the one-package export on the live site, above all the OpenStreetMap masks. On a pass, open a pull request into main with "Refs #1", "Refs #6" and "Refs #8".

## What is unverified
- The live Overpass call: unreachable from the sandbox, so masks were tested with a fixture.
- Country photos for France, Spain, Austria and the USA: checked with one tile each, not a full export.
- Switzerland's licence.
- Engine imports and memory use at 8129 pixels.
- The Unity row order and the Unreal Z scale.

## The issue numbers
- Heightmap exporter: #1, with #2 to #5.
- Location search: #6, with #7.
- One package: #8, with #9 to #14.

All are labelled needs review.
