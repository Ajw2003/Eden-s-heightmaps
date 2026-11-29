# Design review loop: deviations and parked decisions

Every change from the approved build plan, and every question parked instead of asked. Each row says what the plan said, what was done, why, and how to undo it. aj reviews this on the QA page.

## Choices

| # | Step | Choice made | Assumption | Why | How to undo |
|---|---|---|---|---|---|

## Deviations

| # | Step | The plan said | What was done | Why | How to undo |
|---|---|---|---|---|---|
| D1 | #9 Sharper heights | Overpass browser check passes before any other work | Check could not complete from the sandbox; building continues, with both Overpass servers plus the FAILED.txt fallback, and the check moves to aj's live-site QA | overpass-api.de failed the TLS handshake twice (curl exit 35, proxy ws_closed_mid_exchange) and overpass.private.coffee timed out after 50 s | Pause the build until a sandbox route to Overpass works |

## Parked decisions

| # | Step | Question | Default taken for now | What it affects | How to answer |
|---|---|---|---|---|---|
