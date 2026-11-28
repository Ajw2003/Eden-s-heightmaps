# Handoff: ccr-b2c11e22-3y7r7x

## What the work is for
A browser tool that turns a box drawn on a world map into a 16-bit heightmap that Unity or Unreal imports directly, with a settings note giving the real-world scale.

## Where it stands
Build stage. Step 1, the map page (#2), is merged: `index.html` and `vendor/leaflet/`, and `node tests/map-page.test.js` passes. Step 2, height export (#3), is being built by a helper in a separate worktree.

## The next step
Merge the #3 worktree branch, rerun `node tests/heightmap.test.js` and `node tests/export.test.js`, and look at `docs/qa/heightmap-exporter/fuji-preview.png`. Then build #4 (Satellite texture) and #5 (Import guide).

## What is unverified
Touch drawing and dark mode on the map page. The Unreal Z-scale formula, the Unity flip direction and the imagery licence terms come from memory. This sandbox cannot reach OpenStreetMap or Esri, so those tiles are faked in tests.

## The issue numbers
#1 parent; #2 done; #3 building; #4 and #5 waiting.
