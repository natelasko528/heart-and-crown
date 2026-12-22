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

Missions: `[data-s="start"]` opens the briefing. Use `[data-s="brief-back"]` to revise the setup or `[data-s="brief-go"]` to enter the map. The two actions share a style, so target them by action. Tracker `#mis` (header `#mis-head`, objective rows `#mo-<id>`, each `data-a="mgo:<id>"`); mission page buttons `[data-s="mis-close"]`, `#road-conquest|cathedral|learning`, `#mp-<id>`; Menu entries `#menu-mission`, `#menu-brief`; cathedral `#fund`. Mission state is `window.__hc.app.s.mis`.

## Phone and recovery checks

Run `npm run build` first. Each browser job needs an unused local port and its own output directory.

| Command | What to look for |
| --- | --- |
| `PHONES=1 PORT=4781 OUT=/tmp/hc/phones node scripts/qa.mjs scripts/layout.mjs` | Check four phone sizes from 320×568 to 430×932. On the narrowest phone, check every Build page in both directions and verify that the arrows stop at the ends. In a long Menu, More reaches the bottom and Top returns to the first item. |
| `VW=360 VH=740 DPR=1 PORT=4782 OUT=/tmp/hc/harbor npm run test:river` | In 2D the test taps the center of Build Harbor twice. Only the timber and stone cost should apply. Watch the gold count and check that no demolition prompt opens. Correcting an invalid order should clear its warning. |
| `PORT=4783 npm run test:storage` | Check offline recovery, full or denied storage, interrupted departures, damaged recovery records and stale tabs. Confirm that Cancel, Back and leaving Settings stop a delayed deletion. Erase must clear both the save and the revision. |
| `SAVE_RACES=35 PORT=4784 npm run test:storage` | Run 35 pairs of competing saves with Web Locks and 35 without. Both tabs must agree on the winner’s checkpoint, and the other tab must show a conflict. |
| `npm run test:campaign -- --full` | Simulate nine campaigns across all sizes and difficulties. Test all four endings and verify that serialized checkpoints can resume every 1,500 ticks. |

Set `OLD_SAVE` to an absolute path to a previous v1 game snapshot to test that file in an isolated browser. Without that variable the script generates a v1 fixture. The test intentionally changes its own browser storage.

## Working alongside others
Build into your own folder and serve that, so you never test someone else's half-finished build:
```
npx vite build --outDir /tmp/qa/<you>/dist --emptyOutDir && DIST=/tmp/qa/<you>/dist PORT=<yours> OUT=/tmp/qa/<you> node scripts/qa.mjs /tmp/qa/<you>/test.mjs
```

Round 7 selectors: Realm rival rows `#bribe-<id>` (bribe a garrison, at war), `#stall-<id>`, `#offwhy-<id>` (the line saying why a button is greyed); mission page roads `#road-*` are enabled from chapter 3 or 4:00. Tracker rows `#mo-gate` (a cathedral stage's city task), `#mo-short` (the road's bottleneck: masons short of a resource, unpaid patrons), `#mo-steward` / `#mo-homes` (what to do with full stores or homes).
Round 8: the failing-assault card's plan steps are buttons `#plan-<n>` (beside `#siege-yes`, `#siege-no`); tracker row `#mo-short` (the road's bottleneck).

## Mouse, keyboard, tablets and desktops (round 9)
`INPUT=mouse` launches with no touch and `isMobile` off (a desktop browser); without it the page is a phone as before. Sizes worth running: 360x640, 390x844 (phone), 768x1024, 820x1180 (tablet portrait, `html.tab`: full-width bottom sheet, wrapped build cards), 1024x768, 1180x820, 1440x900, 1920x1080 (`html.wide`, 900 px and up: sheets, command bar and the decision card are a side panel on the right, the map and the mission/steward/toast column stay on the left). Headless Chrome reports `pointer: none`, so the game treats "no touch points and not coarse" as a mouse (`isFine()` in app.ts: words say Click instead of Tap).
- New `api` helpers (work in both modes): `click(sel)`, `clickXY(x,y,{button})`, `rclick(x,y)`, `clickTile(tx,ty)`, `hover(x,y)`, `wheel(x,y,dy)` (negative zooms in), `key(k,{hold})` (e.g. `'Escape'`, `' '`, `'ArrowLeft'`), `mdrag(x1,y1,x2,y2,{button:'left'|'middle'|'right',key:'Shift'})` (Shift+drag draws the selection box). With `INPUT=mouse` the old `tapSel`, `tapXY`, `tapTile`, `drag` and `pinch` use the mouse (a pinch becomes a wheel turn), so existing scripts run unchanged.
- `audit()` now skips controls scrolled out of their panel and the HUD hidden under a full-screen page.
- Mouse: click selects, places and orders; left drag on empty map pans (so do middle and right drag in 2D; a click that drifts under 6 px is still a click); right click orders the selected companies (march, attack, guard, home) or cancels placement and a waiting order; Shift+drag boxes companies, Shift+click adds; the wheel zooms at the cursor. Hover shows `#tip` (what is there and what a click or right click would do) and outlines the tile (green/red while placing).
- Keyboard: Space pause, 1 2 3 speed, B build, T (or Shift+A) army, L learn, R realm, M menu, Esc closes the sheet/placement/selection and then opens the menu, arrows and WASD pan (hold Shift to go faster), + and - zoom, H home, Enter confirms a placement or the steward's Go on. A is a pan key, so Army is T.
- Selectors: `#tip` (tooltip), classes on `<html>`: `wide`, `tab`, `fine`. A locked study in Learn is a button with `aria-disabled="true"` (not `disabled`): tapping it explains why. Tracker row `#mo-short` for a stone shortage now switches on Buy stone when short itself (`#buystone` in the cathedral sheet is the same toggle).
- Backing store: capped at 3.2 megapixels (`MAX_PX` in render.ts), so 1440x900 on a 2x screen paints at 1.57x and 1920x1080 at 1.24x; `__hc.render.scale` shows it. Run `fps(3000)` while panning (`mdrag`) at `DPR=2`.

## Phone HUD diet (round 10, under 600px wide)
Top is three slim rows (resource chips, era/study/clock, one mission line). The objective rows (`.mobj`, `#mo-<id>`) are folded by default: they peek for a few seconds when a step ticks, an alert appears or the chapter changes, or when you tap `#mis-peek` (the ▾ in `#mis-head`; `#mis` gets class `peek`); a touch on the map folds them. Tap `#mis-head` for the full mission page as before. The speed pill is one button until tapped: tap `#speed .on` first, then `[data-a="speed:N"]` (`#speed.open`); the strip clock `#clock` still toggles pause. `#hud` (eye, beside `#home`) toggles `#app.hudoff`, a clean map with the top bars faded (returns on its own when a sheet opens). News is one line at a time with a `+N` chip `#tmore`; while a battle chip is up only the chips show. Rate labels on chips show only when negative.

## Round 11 selectors
Loyalty chip `#chip-loyalty` opens the loyalty panel: action buttons `#ly-tax`, `#ly-feast`, `#ly-festival`, `#ly-edict`, `#ly-farm`, `#ly-alms`, `#ly-mon`, `#ly-cot`, `#ly-idle`, `#ly-peace` (the top three that apply are shown). Army sheet `#capbox` ("Companies 3/5", the limit's sum, what blocks training). Home button `#home` now reads "Keep" and gets class `lost` while the keep is off screen; `#keepar` is the edge arrow (hidden while the keep is in view, tap = centre). Tracker rows say "Show me ›"; the watchtower row starts placement with `app.goal` set (`window.__hc.app.goal`), the lit tiles are drawn on the canvas.

## Round 12 selectors (mid-game pacing)
Tracker row `#mo-road` (no road chosen, from 6:00: a tap takes the road named in it; gone once `mis.road` is set). Toast button `#toast-go` on the "larder is full" / "yards are full" toasts (`data-a` is `feast`, `civic:<id>` or `sellsurplus:<res>`). Keep sheet Great works rows for `guildhall` and `aqueduct`. The first cathedral stage raises a notice card titled "The first stone".

## Round 13 selectors (gold sinks, commissions)
Tracker rows `#mo-quest` (the running commission; a 'give' one pays when tapped) and `#mo-charter` (idle gold beside the road's charter; tap buys it). Realm sheet: `#quest-card`, `#questgive` (send the food), `#charter-buy` (also in the gold breakdown `#chip-gold`, and as `#civic-charter_<road>` in the keep's Great works). A building under construction shows `#rush` (hire artisans, `data-a="rush"`). `window.__hc.app.s.quest` is the running commission (`id`, `until`), `s.questI` the next one, `s.questDone` how many were met. `#selall` ("All in view") is now icon and label side by side, 106x44.

## Round 14 selectors (army control by touch)
Selection bar `#cmd` (while companies are selected): chips row `.kchips` with `#selbox` (touch only, arms a box drag, class `on`, `app.boxNext`), `#selarmy` (all companies), `#selidle` (those holding with no fight), `#selkind-<type>`; `#cmd-pause` beside the chips; buttons `#cmd-amove`, `#cmd-stop`, `#cmd-recall` (labelled Retreat), `#cmd-stance`, `#cmd-ability`, `#cmd-more` (Scout `#cmd-scout`, Patrol, speed, auto skills live behind it), deselect `#cmd-x` (labelled Deselect). Pick radii are `PICK` in data.ts: tap 25 to 40 px off a company and it is still taken. `#mis-peek` is on the one-line and mini trackers too (phones); `audit()` treats `.kchips` as a scroller. A commission row that pays directly shows its action instead of "Show me" (`#mo-quest`: "Send 250 food ›").

## Round 15 selectors (phone calm, readable wide screens)
Steward card `#tut`: portrait button `.tpic` (`data-a="tuttoggle"` folds it to just the portrait, class `fold`; resets each step), class `lo` (phone: card rides above the bottom row because the top spot would cover the control it points at), class `over` (the closing card above the mission page, so `[data-a="tutnext"]` "Begin my reign" is reachable). Hints for dead taps are `warn` toasts (shown even while commanding). A build objective's "Show me" (`#mo-<id>`, `#mp-<id>`) now starts placement (`app.place`, `app.goal` with `within` 99) when the building is unlocked, affordable and has a free tile. On phones the news row is a grid when `#tmore` is up (the chip sits in its own column, never over `#evpill`), news clamps to two lines. The page's "More below" cue `#scrollcue` is a 28 px solid strip in the page flow (never over a button). `render.knownBox`/`fitKnown` give the explored land's size; tablets/desktops start at 1.4x that fit and cannot zoom out below 0.7x of it (max zoom 2).

## Round 15b selectors (multi-select, every unit trainable)
`#seladd` (touch chip `+ Add`, class `on` while adding; `app` add mode is the `addMode` toggle, also `#sel-add` behind More), `#selhint` (the first-selection tip, once, never during the tutorial; `localStorage.hc_selhint`). Mouse: Shift or Ctrl+click adds, Ctrl+A selects the whole army, double-click takes all of that kind in view. Army sheet: locked kind cards `#train-<unit>` carry `aria-disabled="true"` and a tap routes to the next step; the reason rows are `#why-<unit>` (`data-a="unitgo:<unit>"`, inside `#unitwhy`; all barracks-only kinds share the first one's id). Units trainable by players: militia (none), archers (Fletching + barracks, Feudal), knights (Iron Working then Knighthood + barracks, High Middle Ages), siege (Iron Working then Siege Engineering + barracks, Feudal); bandits and brigands are outlaws and cannot be trained.

## Round 16 selectors (compact bar, whole-row sheets, army quick buttons)
Selection bar `#cmd`: the status line `#cmd-info` (not a button: a tap shows or folds the full text; whole segments wrap so no word is cut), the stance button `#cmd-stance` reads "Stance" over its value ("Attack"). The bottom nav is identical in every state (no `selmode` variant). Map buttons beside Keep, shown while nothing is selected: `#armyall` (all companies wherever they are, "All army N"; `#selall` "In view" is tablet/desktop only), `#boxq` (touch: arms a box drag with no prior selection, class `on`). A raid shows `#raid-send` ("Send army", selects the army and centres the raid). Warn hints ("Need 40 more iron.") ride above the event pill and are not hidden by battle chips. Phone sheets end on a whole row (`snapSheet`, inline `max-height` on `#sheet`). `window.__hc.app.s.kingdoms[0].chosen` is true once the player picked a study (no auto-pick before that).

## Release regression checks

Run with Node 24 after `npm ci`. Set `CHROME_PATH` for a nonstandard Chrome or Chromium installation.
The browser tests use disposable profiles. The checks exit with a failing status on errors.

```sh
npm test
npm run test:campaign -- --full
npm run balance -- 30 1
VW=390 VH=844 DPR=1 PORT=4482 node scripts/qa.mjs scripts/layout.mjs
INPUT=mouse VW=1440 VH=900 DPR=1 PORT=4483 node scripts/qa.mjs scripts/layout.mjs
```

- `npm test` checks for swallowed statements, builds the production app, exercises targeted simulation fixtures, plays the two tutorial journeys and a river journey and checks persistence. To rerun only one group after a build, use `npm run test:e2e`, `npm run test:storage` or `npm run test:campaign`. Set `OLD_SAVE` to a prior v1 JSON file for additional migration coverage.
- The two E2E journeys play the tutorial via touch and mouse/keyboard, then save, reload and resume. They advance the remainder with simulation steps before checking the report, rematch, history and unguided replay via the UI. Set `OUT` to keep screenshots in a chosen directory.
- The full campaign option runs nine seeded games with AI in the player's seat, real decision rules and periodic serialization. It skips eligible stalled objectives. Treat win rates as simulation evidence only.
- The layout runs check covered or unreachable controls, horizontal overflow and minimum size for the main HUD and command buttons. They advance training by 19 game seconds. They use 8 touch and 5 desktop configurations across five interface states.

### Selectors added in this pass

| Flow | Selectors |
| --- | --- |
| Mission, placement and news | `#mission-next`, `#suggest`, `#menu-news`, `#news-list` |
| Survey | `#realm-atlas`, `#survey`, `#atlas-zoom` when the map can zoom, `[data-s^="locate:"]`, `[data-s="atlas-close"]` |
| Setup and report | `#seed`, `[data-s="rematch"]`, `[data-s="history"]`, `[data-s="replay:0"]`, `[data-s="history-close"]` |
| Save protection and offline status | `[data-s="replace-cancel"]`, `[data-s="replace-yes"]`, `[data-s="save-back"]`, `[data-s="save-retry"]`, `[data-s="save-discard"]`, `#offline-status` |

### Dense battle performance

```sh
VW=390 VH=844 DPR=2 THROTTLE=4 PORT=4500 node scripts/qa.mjs scripts/battle-perf.mjs
```

This synthetic fixture runs 7,000 simulation steps, reveals the whole map and reloads near
the first keep at 0.54 zoom. The AI still controls all seats. Compare all four consecutive
three-second windows. The first includes cache warmup. The last number in the chunks
array is the renderer's chunk allocation in MiB, not the browser's memory use.
A CPU multiplier in headless Chromium cannot reproduce an individual phone's GPU or thermal limits.

## 3D valley regression checks

Build with `npm run build`. The following checks run against the same simulations and saves as the flat map.

| Command | Coverage |
| --- | --- |
| `npm run test:combat` | Timing, terrain, cohesion, formation counters, forts, cancellations, mid-attack saves and sound cues |
| `PHONES=1 DPR=1 node scripts/qa.mjs scripts/layout.mjs` | Four phone widths with real controls for orders, camera, objectives, menu and the two pickers. Set VIEW=3d for the additional camera checks. |
| `VIEW=3d DPR=1 node scripts/qa.mjs scripts/animation-check.mjs` | Arrange a fixed encounter in the browser, tap Brace, compare paused screenshots, resume through actual impacts and enable reduced motion. Run again with VIEW=2d. |
| `npm run test:camera` | Camera projection, inverse mapping and gestures without a browser |
| `npm run test:art` | GLB dependencies, unique recipes, coverage of every map family, sprite pixels and clipping. Set `ART_OUT` to also export the contact sheet and gallery PDF. |
| `npm run test:e2e` | Explicit 2D on touch plus desktop with WebGL disabled to exercise automatic recovery |
| `VIEW=3d npm run test:e2e` | Phone and desktop journeys in sequence on software WebGL. Exercises the settings switch, projection, camera toolbar, placement while rotated, tutorial, progress, saving and replay. The later simulation is accelerated. |
| `OLD_SAVE=/path/to/earlier-save npm run test:storage` | Include a previous-version save in the storage tests |

In 3D, mouse middle drag and Alt + left drag orbit. Right drag pans. Two fingers can simultaneously move, rotate and zoom around the point under their midpoint. Buttons provide alternatives to gestures. Test **H** and **0** separately. H keeps the current angles, while 0 resets them and restores the starting zoom. Verify focus stays on the unit with **I**, the idle-company shortcut.

On a hardware GPU the scene uses full texture filtering, antialiasing and a 2048-pixel shadow map. Known software renderers keep the source textures, use a static title, lower the raster resolution and limit shadow refresh. To audit the hardware settings in a software session, use `?view=3d&quality=ultra`. This can be very slow. Synthetic tests cannot establish a phone's actual GPU performance. See [the release tasks](docs/3D-ROADMAP.md).

To force a WebGL context loss during play, run `VIEW=3d INPUT=mouse VW=1050 VH=740 DPR=1 node scripts/qa.mjs scripts/graphics-recovery.mjs`. This switches the same paused campaign twice, compares serialized game state, loses the graphics context, checks that the map becomes usable in 2D and resumes the clock.

## Cover, movement and fleets

Run the browser checks after building. Each journey uses a disposable browser profile. The river test uses seed 1739, with a keep at (5, 5) and an inlet at (5, 7). It uses real UI input and advances simulation time for construction and voyages. Run the software WebGL tests one at a time.

| Command | Coverage |
| --- | --- |
| `npm run test:camera` | Projection, sight lines at 48 camera poses, cover selection, ship heights and slopes |
| `npm run test:terrain` | Travel time, charges, route costs, blocked corners, shore raids, spawns and starting claims |
| `npx tsx scripts/waterways-check.ts --full` | Reachability of keeps, resource sites, all water channels and early trading routes |
| `npm run test:navy` | Queue costs, AI construction, targeting, trade, repair, port loss and saved cargo |
| `npm run test:river` | 390 × 844 touch journey from setup to paying for a harbor, orders and reloading a barge on its way home |
| `VIEW=3d INPUT=mouse VW=1366 VH=768 DPR=1 npm run test:river` | WebGL route, including direct pixel checks for the dock, cutter and barge |
| `node scripts/shipyard.mjs --check` | Rig rendering, fading, motion, batching and sprite bounds |

To rebake the six WebP files and produce a proof, run `ART_OUT=/tmp/fleet-art node scripts/shipyard.mjs`. Rebuild before comparing browser captures.

## Overhaul: engine
- `#problem`, `#problem-reload`, `#problem-title-back`: the problem card.
- `#offline-extras`, `#offline-all`: Settings > Offline play.
- `npm run test:storage` now also runs `scripts/engine-check.ts` (versions) and `scripts/engine-play.mjs` (newer save, problem card, offline extras, update carry-over).
- `renderDebug.benchDraw(n)` and `setScale(n)` measure the 2D draw.

## Overhaul: war
- `#loot`: warning chip while your workplace is being looted (tap centres on it). The map shows `Looting Ns` over the building.
- `#rival-N` shows a `SWORN` pill and `#vassal-N` (tribute per minute, revolt countdown) for your vassal; `VASSAL` for another realm's.
- The fealty offer is the event card `fealty` (first choice accepts).
- Checks: `tsx scripts/counters-check.ts`, `tsx scripts/war-rules-check.ts`.

## Overhaul: realm

- Pick cards (oaths, contracts, acts): `#event.pick`, options `#pick-0` / `#pick-1` (`data-a="pick:<key>,<i>"`), `#picklater`; folded as `#evpill`. `pickCard(s)` in `src/sim/picks.ts` says what is waiting.
- The Flowering gate in Learn: `#act-gate`, `#work-0` / `#work-1`. Realm sheet: `#oaths`. Gold breakdown warning: `#wages`.
- Switching studies takes one tap (the old "Tap again to switch" is gone).
- `npx tsx scripts/realm-check.ts` covers the rules; `scripts/measure.ts` reports the longest stretch without a decision after 14:00.
## Overhaul: replay
- Title: `#title-extra`, `#title-daily`, `#title-annals`. Daily page: `#play-daily`, `#play-decree`, `#share-line`, `#share-daily`. End screen: `#annals-end`. Annals: `[data-s="banner:<id>"]`, `.deeds`, `.deed.done`.
- Army sheet: `#house-skill` (Rowan Vale, Greyhaven). Briefing of a daily or decree reign: `#contest-note`.
- Checks: `npx tsx scripts/replay-check.ts`, `npx tsx scripts/events.ts`, `VIEW=2d VW=390 VH=844 DPR=1 node scripts/qa.mjs scripts/replay-play.mjs`.
## Overhaul: looks
- `npx tsx scripts/looks-check.ts` (part of `test:art`): street plan rules and an emblem for every study.
- `scripts/compose-gunnery.mjs` rebuilds `tech_gunnery.webp` from existing emblems.
- Selectors used to look: `.gainb` sits inside `#chip-<resource>`; `#battle .hp`; `.mm-tray` is the area rising lines avoid.
## Overhaul: first

- Selectors: `#play-now`, `#title-extra`, `[data-s="more"]` (`#setup-more`; open it before tapping `pace:`, `layout:`, `journey:`, `house:` or typing `#seed`), `.win-three`, `.brief-more`, `#tut .lesson`, `#tut-resume`, `#banner`, `#lane-more`, `#tip-line`, `#goal-<id>`, `#goal-side`, `#goal-more`.
- Phones fold the minimap by default: tap `.mm-restore` before `.mm-expand`.
- Phones show one alert: a second one (a battle behind a raid, news) is behind `#lane-more`.
- Keys: `hc_setup`, `hc_minimap`, `hc_tips` (all removed by Delete all data).
- Checks: `tsx scripts/first-check.ts` (in `test:first-tap`); `scripts/e2e.mjs` plays the 7-step tutorial.

## Overhaul: alerts

`tsx scripts/news-check.ts` covers the news rules. News chip `#tmore` (`.news-alert` red count when danger is unread, `.news-count` otherwise); toasts carry their tier as a class (`alert`, `decide`, `loss`, `reward`); log headings `#news-list .news-group`, unread mark `.unread`. A test that needs a toast on screen should not use routine news: it only goes to the log.
