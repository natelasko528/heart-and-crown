# QA harness

`scripts/qa.mjs` serves `dist/` and drives it in headless Chrome with real touch events.

```
npx vite build
PORT=4301 VW=390 VH=844 DPR=2 OUT=/tmp/qa/mine node scripts/qa.mjs /tmp/qa/mine/test.mjs
```
Env: `PORT` (use your own port), `VW`/`VH` viewport, `DPR`, `OUT` screenshot folder, `THROTTLE` CPU slowdown factor.

The test file default-exports `async (api) => {}`. `api`:
- `tapSel(sel)` real tap at the element's current spot. It does NOT scroll it into view: an off-screen target is logged as `OFFSCREEN` and the tap is skipped, as for a real thumb.
- `tapXY(x,y)`, `tapTile(tx,ty)` (map tile), `drag(x1,y1,x2,y2)` one-finger drag (scroll lists, pan map), `pinch(cx,cy,scale)`.
- `rect(sel)`, `shot(name)` (PNG into OUT), `state()` game state summary, `evalJs(fn,...args)`, `wait(ms)`.
- `audit()` lists tappables that are too small, off-screen and unreachable, or covered by another element, and text under 11.5px.
- `scrollTest(sel,'y'|'x')` drags with a finger and reports whether the element scrolled.
- `ff(seconds)` fast-forwards game time. Not a user action; note it when used.
- `fps(ms)` measured frames per second. `errors` collects page errors, failed requests, missing or off-screen tap targets.

In the page: `window.__hc = { app, step, newGame, sim, center }`. Selectors: nav `#nav-build|army|learn|realm|menu`; build cards `#card-<type>`; `#confirm`; resource chips `#chip-food|timber|stone|iron|gold|pop|loyalty`; studies `#tech-<id>`; train `#train-<unit>`; companies `#co-<id>`; command bar (while companies are selected) `#cmd-amove|stop|patrol|scout|stance|recall`, deselect `#cmd-x`, select all in view `#selall`; foreign company / lair info `#e-attack|#e-close`; war confirmation `#ask-yes|#ask-no`; rally `#rally`; edicts `#ed-<id>`; sheet `#sheet`, cards row `#cards`; title/new-game buttons `[data-s="new"]`, `[data-s="start"]`, `[data-s="tut:0"]`, `[data-s="diff:0|1|2"]`, `[data-s="size:small|medium|large"]`, `[data-s="pace:short|standard|long"]`; any in-game action `[data-a="..."]`.

Missions: `[data-s="start"]` now opens a one-screen briefing; tap `[data-s="brief-go"]` (or `.skipb`) to enter the map. Tracker `#mis` (header `#mis-head`, objective rows `#mo-<id>`, each `data-a="mgo:<id>"`); mission page buttons `[data-s="mis-close"]`, `#road-conquest|cathedral|learning`, `#mp-<id>`; Menu entries `#menu-mission`, `#menu-brief`; cathedral `#fund`. Mission state is `window.__hc.app.s.mis`.

## Working alongside others
Build into your own folder and serve that, so you never test someone else's half-finished build:
```
npx vite build --outDir /tmp/qa/<you>/dist --emptyOutDir && DIST=/tmp/qa/<you>/dist PORT=<yours> OUT=/tmp/qa/<you> node scripts/qa.mjs /tmp/qa/<you>/test.mjs
```

Round 7 selectors: Realm rival rows `#bribe-<id>` (bribe a garrison, at war), `#stall-<id>`, `#offwhy-<id>` (the line saying why a button is greyed); mission page roads `#road-*` are enabled from chapter 3 or 4:00. Tracker rows `#mo-gate` (a cathedral stage's city task), `#mo-short` (the road's bottleneck: masons short of a resource, unpaid patrons), `#mo-steward` / `#mo-homes` (what to do with full stores or homes).
Round 8: the failing-assault card's plan steps are buttons `#plan-<n>` (beside `#siege-yes`, `#siege-no`); tracker row `#mo-short` (the road's bottleneck).
