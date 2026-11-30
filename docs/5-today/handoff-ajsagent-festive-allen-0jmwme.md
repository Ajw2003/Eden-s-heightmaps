# Handoff: ajsagent/festive-allen-0jmwme

## What the work is for
Let aj choose which parts of an export are made: the heightmap, the colour picture, and the land masks with roads and rivers, so a colour-only or heightmap-only export is possible.

## Where it stands
Built on this branch, which starts from `ccr-b2c11e22-3y7r7x`. `index.html` has the "Include in the export" tick boxes; `exportHeightmap` in `heightmap.js` skips unticked parts. `tests/export.test.js` passes, including a colour-only zip check. Panel screenshot: `docs/qa/choose-export/panel.png`.

## The next step
aj tries a colour-only and a heightmap-only export. The live site deploys from `ccr-b2c11e22-3y7r7x`, so this branch needs merging there (or a pull request) before it shows up live.

## What is unverified
- The tick boxes in a real browser outside the sandbox (tested in headless Chromium only).
- Everything inherited from `ccr-b2c11e22-3y7r7x`, including the Unity row order and every engine import.

## The issue numbers
None yet. The exporter work is under #1, #6 and #8.
