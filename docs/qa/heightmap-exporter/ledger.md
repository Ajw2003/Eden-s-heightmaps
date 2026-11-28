# Design review loop: deviations and parked decisions

Every change from the approved build plan, and every question parked instead of asked. Each row says what the plan said, what was done, why, and how to undo it. aj reviews this on the QA page.

## Choices

| # | Step | Choice made | Assumption | Why | How to undo |
|---|---|---|---|---|---|
| K1 | proposal | Three separate downloads, not a zip | Browsers allow several downloads from one click after one prompt | A zip needs a zip library or extra code; separate files need none | Add a store-only zip writer later |
| K2 | proposal | Selection box is locked square | Engine heightmaps are square | Avoids stretching or cropping the real terrain | Allow rectangles with cropping |

## Deviations

| # | Step | The plan said | What was done | Why | How to undo |
|---|---|---|---|---|---|

## Parked decisions

| # | Step | Question | Default taken for now | What it affects | How to answer |
|---|---|---|---|---|---|
