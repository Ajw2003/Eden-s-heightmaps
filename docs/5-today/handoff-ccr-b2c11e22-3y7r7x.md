# Handoff: ccr-b2c11e22-3y7r7x

## What the work is for
A browser tool that turns a box drawn on a world map into a 16-bit heightmap that Unity or Unreal imports directly, with a settings note giving the real-world scale.

## Where it stands
QA stage. The site is live on GitHub Pages at https://ajw2003.github.io/Eden-s-heightmaps/ (the build succeeded). Every step is built and merged, all five test files pass, and the acceptance round passed 5 of 5 criteria. The QA page is `docs/plans/qa.html`.

## The next step
Location search is built and live once this push deploys. aj tests real searches on the site, using `docs/plans/location-search-qa.html`.

aj imports an export into Unity or Unreal and replies on the QA page. On a pass, open a pull request that says "Refs #1".

## What is unverified
Importing into either engine. The Unity row order and the Unreal Z scale are unverified. Real OpenStreetMap and Esri tiles were faked in tests. Satellite alignment, touch drawing and dark mode were not checked.

## The issue numbers
#1 parent; #2, #3, #4 and #5 are all labelled needs review. Location search: #6 parent, #7 step, both needs review.
