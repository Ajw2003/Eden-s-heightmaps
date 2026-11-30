# Handoff: ajsagent/festive-allen-0jmwme

## What the work is for
Let aj choose which parts of an export are made: the heightmap, the colour picture, and the land masks with roads and rivers, so a colour-only or heightmap-only export is possible.

## Where it stands
This branch starts from `ccr-b2c11e22-3y7r7x` (the exporter). One code edit is in: `exportHeightmap` in `heightmap.js` reads `state.include` (heightmap, colour, masks; all true when missing) and the size estimate leaves out unticked parts. Nothing else uses it yet, so exports are unchanged. The design lock allowed only that one edit; the rest waits for aj to type "design loop off" or "Build plan approved: choose what to export".

## The next step
Once aj unlocks edits, add the tick boxes to `index.html`, skip the unticked files in `exportHeightmap` in `heightmap.js`, add a test to `tests/export.test.js`, and update `README.md`.

## What is unverified
- Everything inherited from `ccr-b2c11e22-3y7r7x`, including the Unity row order and every engine import.

## The issue numbers
None yet. The exporter work is under #1, #6 and #8.
