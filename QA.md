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

## Mouse, keyboard, tablets and desktops (round 9)
`INPUT=mouse` launches with no touch and `isMobile` off (a desktop browser); without it the page is a phone as before. Sizes worth running: 360x640, 390x844 (phone), 768x1024, 820x1180 (tablet portrait, `html.tab`: full-width bottom sheet, wrapped build cards), 1024x768, 1180x820, 1440x900, 1920x1080 (`html.wide`, 900 px and up: sheets, command bar and the decision card are a side panel on the right, the map and the mission/steward/toast column stay on the left). Headless Chrome reports `pointer: none`, so the game treats "no touch points and not coarse" as a mouse (`isFine()` in app.ts: words say Click instead of Tap).
- New `api` helpers (work in both modes): `click(sel)`, `clickXY(x,y,{button})`, `rclick(x,y)`, `clickTile(tx,ty)`, `hover(x,y)`, `wheel(x,y,dy)` (negative zooms in), `key(k,{hold})` (e.g. `'Escape'`, `' '`, `'ArrowLeft'`), `mdrag(x1,y1,x2,y2,{button:'left'|'middle'|'right',key:'Shift'})` (Shift+drag draws the selection box). With `INPUT=mouse` the old `tapSel`, `tapXY`, `tapTile`, `drag` and `pinch` use the mouse (a pinch becomes a wheel turn), so existing scripts run unchanged.
- `audit()` now skips controls scrolled out of their panel and the HUD hidden under a full-screen page.
- Mouse: click selects, places and orders; left drag on empty map pans (so do middle and right drag; a click that drifts under 6 px is still a click); right click orders the selected companies (march, attack, guard, home) or cancels placement and a waiting order; Shift+drag boxes companies, Shift+click adds; the wheel zooms at the cursor. Hover shows `#tip` (what is there and what a click or right click would do) and outlines the tile (green/red while placing).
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
