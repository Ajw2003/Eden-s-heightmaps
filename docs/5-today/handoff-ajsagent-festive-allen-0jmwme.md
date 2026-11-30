# Handoff: ajsagent/festive-allen-0jmwme

## What the work is for
Let aj choose which parts of an export are made: the heightmap, the colour picture, and the land masks with roads and rivers, so a colour-only or heightmap-only export is possible.

## Where it stands
This branch starts from `ccr-b2c11e22-3y7r7x` (the exporter). No code has changed yet. The plan is proposed in chat: three "Include in the export" tick boxes, all ticked by default. It waits for aj to type "skip design".

## The next step
Once aj types "skip design", add the tick boxes to `index.html`, skip the unticked files in `exportHeightmap` in `heightmap.js`, add a test to `tests/export.test.js`, and update `README.md`.

## What is unverified
- Everything inherited from `ccr-b2c11e22-3y7r7x`, including the Unity row order and every engine import.

## The issue numbers
None yet. The exporter work is under #1, #6 and #8.
