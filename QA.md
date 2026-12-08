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

In the page: `window.__hc = { app, step, newGame, sim, center }`; `center(tx, ty)` centres the camera on a tile and returns its `[x, y]` on screen in CSS pixels (tap there; the tile sits at 42% of the height, not the middle). Selectors: nav `#nav-build|army|learn|realm|menu`; build cards `#card-<type>`; `#confirm`; resource chips `#chip-food|timber|stone|iron|gold|pop|loyalty`; studies `#tech-<id>`; train `#train-<unit>`; companies `#co-<id>`; Army tab toggle for abilities on their own `#autoab`; a deal about to be broken is the event card `oathbreak` (`[data-a="ev:0|1|2"]`: renew, call an ally, make ready); command bar (while companies are selected) `#cmd-amove|stop|patrol|scout|stance|recall`, deselect `#cmd-x`, select all in view `#selall`; foreign company / lair info `#e-attack|#e-close`; war confirmation `#ask-yes|#ask-no`; rally `#rally`; edicts `#ed-<id>`; sheet `#sheet`, cards row `#cards`; title/new-game buttons `[data-s="new"]`, `[data-s="start"]`, `[data-s="tut:0"]`, `[data-s="diff:0|1|2"]`, `[data-s="size:small|medium|large"]`, `[data-s="pace:short|standard|long"]`; any in-game action `[data-a="..."]`.

Missions: `[data-s="start"]` now opens a one-screen briefing; tap `[data-s="brief-go"]` (or `.skipb`) to enter the map. Tracker `#mis` (header `#mis-head`, also the folded one-line tracker, which opens the mission page too; objective rows `#mo-<id>`, each `data-a="mgo:<id>"`); mission page buttons `[data-s="mis-close"]`, `#road-conquest|cathedral|learning`, `#mp-<id>`; keep sheet: rebuild ruins `#rebuild`; Menu entries `#menu-mission`, `#menu-brief`; cathedral `#fund`. Mission state is `window.__hc.app.s.mis`.

Economy round 5: race alert chip in the tracker header `#mis-alert` (only below 780 px of height); fund scholars `#scholars` (Learn); buy stone for the masons' lodge `#lodgestone` (cathedral sheet); a full store is `.chip.full` (badge `.chip i.fl`); the cathedral's stage list while placing it `.pinfo.cst`; the alliance card is the event `alliance` (`window.__hc.app.s.event.id`), its choices `[data-a="ev:0|1|2"]`.

War round 6: kind chips `#cmd .kchips` (one row, scrolls sideways: test with `scrollTest('#cmd .kchips','x')`), each `#selkind-<type>` (e.g. `#selkind-archers`); the chips live in `#cmdk` and the rest of the command bar in `#cmdr`, both inside `#cmd`. `#selall` is labelled "Select all" (tap = companies on screen, long press = every company). In a fight a decision card shows as the slim pill `#evpill.slim`. Event cards ignore taps for 600 ms after they appear: wait about 700 ms before tapping one.
Round 6: bribe an enemy garrison `#bribe-<id>` (Realm, at war); the road buttons `#road-conquest|cathedral|learning` are live on the mission page from chapter 3 or 4:00; the bonus objective to choose early is `#mo-road_early` / `#mp-road_early`; the learning gain badge is `#strip .study .gainb` (inside the study bar). Headless: `npx tsx scripts/courts.ts <games> <difficulty> standin|passive|idle` (wins by court name, seat and road).

## Working alongside others
Build into your own folder and serve that, so you never test someone else's half-finished build:
```
npx vite build --outDir /tmp/qa/<you>/dist --emptyOutDir && DIST=/tmp/qa/<you>/dist PORT=<yours> OUT=/tmp/qa/<you> node scripts/qa.mjs /tmp/qa/<you>/test.mjs
```
