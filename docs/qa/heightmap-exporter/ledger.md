# Design review loop: deviations and parked decisions

Every change from the approved build plan, and every question parked instead of asked. Each row says what the plan said, what was done, why, and how to undo it. aj reviews this on the QA page.

## Choices

| # | Step | Choice made | Assumption | Why | How to undo |
|---|---|---|---|---|---|
| K1 | proposal | Three separate downloads, not a zip | Browsers allow several downloads from one click after one prompt | A zip needs a zip library or extra code; separate files need none | Add a store-only zip writer later |
| K2 | proposal | Selection box is locked square | Engine heightmaps are square | Avoids stretching or cropping the real terrain | Allow rectangles with cropping |
| K3 | smoothing fix | Preview capped at 4096 pixels | Phones cannot build a 66-million-pixel PNG | An 8129 preview needs about 264 MB just for its pixels | Remove the cap in hillshadePng |

## Deviations

| # | Step | The plan said | What was done | Why | How to undo |
|---|---|---|---|---|---|
| D1 | #3 Height export | Refuse an export over the tile limit | Uses coarser elevation data and shows a warning instead of refusing | Refusing would make the largest Unreal size (8129) unusable for any box wider than a few kilometres | Change pickZoom in heightmap.js to throw instead of stepping down |

## Parked decisions

| # | Step | Question | Default taken for now | What it affects | How to answer |
|---|---|---|---|---|---|
