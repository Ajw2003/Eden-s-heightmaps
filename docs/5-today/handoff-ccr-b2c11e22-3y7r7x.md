# Handoff: ccr-b2c11e22-3y7r7x

## What the work is for
A browser tool that turns a box drawn on a world map into a 16-bit heightmap that Unity or Unreal imports directly, with a settings note giving the real-world scale.

## Where it stands
Design approved (1A 2A 3B 4A). Build plan written: `docs/plans/heightmap-exporter-build.html`. System doc: `docs/4-systems/heightmap-exporter.md`. No code yet.

## The next step
aj sends "Build plan approved: heightmap exporter", then build issue #2 (Map page) first.

## What is unverified
The Unreal Z-scale formula, the Unity flip direction and the imagery licence terms come from memory. This sandbox cannot reach OpenStreetMap, Esri or unpkg; only the AWS elevation tiles are reachable, so map and satellite tests use local test tiles.

## The issue numbers
#1 parent; #2, #3, #4, #5 steps.
