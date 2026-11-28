# Design review loop: deviations and parked decisions

Every change from the approved build plan, and every question parked instead of asked. Each row says what the plan said, what was done, why, and how to undo it. aj reviews this on the QA page.

## Choices

| # | Step | Choice made | Assumption | Why | How to undo |
|---|---|---|---|---|---|
| K1 | #7 Search box | Out-of-range coordinates are searched as text | Numbers like 95, 200 are more likely a mistyped place than coordinates | Simplest; no extra error message | Show 'Not valid coordinates' instead |
| K2 | #7 Search box | Zoom buttons moved to the bottom right of the map | The search box needs the top of the map on a phone | The search box would otherwise cover the zoom buttons | Move the zoom control back to topleft in index.html |

## Deviations

| # | Step | The plan said | What was done | Why | How to undo |
|---|---|---|---|---|---|
| D1 | #7 Search box | Map centre checked exactly after choosing a result | Test allows 0.001 degrees (about 110 m) of difference | Leaflet rounds the map centre to whole screen pixels, about 7 m at zoom 12 | Tighten the tolerance in tests/search.test.js lines 47 and 58 |

## Parked decisions

| # | Step | Question | Default taken for now | What it affects | How to answer |
|---|---|---|---|---|---|
