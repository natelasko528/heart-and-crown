# Hearth & Crown — Roadmap

The features of `docs/GDD.md` as a build order. Section numbers in brackets point into the GDD, which holds the rules and numbers.

How to read this
- A **wave** ships on its own and is fun on its own. Each is sized to be built and tested in one pass by two or three engineers working on separate files.
- Order = fun added per unit of work, then dependencies. The owner's four complaints set the first waves: nothing to do, troops cannot be commanded, no clear goals, buildings and upgrades do not feel like they do anything.
- Every item lists: **Player gets**, **Touches**, **Art** (new ids for `art/manifest.json`, in its existing kinds and style), **Tests** (things a tester does with a thumb at 360x640; run the harness with `VW=360 VH=640`), **Risks**.
- Size: S (under half a pass), M (half), L (most of a pass). Fun: 1-5.
- Standing tests for every wave (not repeated below): `audit()` reports no target under 44 px, none off-screen, no text under 12 px; `fps(3000)` with `THROTTLE=4` is at least 30 during the wave's busiest scene; a save made before the wave loads after it; `npm run balance -- 30 1` still ends with every victory road winning at least 4 of 30; with a half sheet open the map window is at least 360x248.
- Standing rule: every new selector goes into `QA.md`; every new number goes into `src/sim/data.ts`; every new rule gets a line in `DESIGN.md`.

Suggested new modules, so engineers do not collide in `sim.ts` and `ui.ts`: `src/sim/combat.ts` (counters, abilities, veterancy, garrisons), `src/sim/town.ts` (villagers, haul, needs, wares, fire, plague, seasons), `src/sim/realm.ts` (diplomacy, villages, sway, charters, wonders), `src/sim/campaign/` (mission data), `src/ui/` split by sheet, `src/store.ts` (IndexedDB saves and profile), `src/codex.ts`, `src/lessons.ts`.

---

## Wave summary

| Wave | Name | What changes for the player | Size |
|---|---|---|---|
| 1 | Command and purpose (**in progress, do not duplicate**) | Select and order troops directly; mission chain; who is winning | - |
| 2 | Command feel | Banners, minimap, alerts, readable fights, battle reports, parallel training, never lose a reign | M |
| 3 | The town comes alive | Visible villagers, upgrades you can see and feel, storage and hauling, first lenses, work priorities, lessons | L |
| 4 | An army with texture | Four new company types, veterancy, abilities, smithy upgrades | L |
| 5 | A map worth fighting over | True vision and ambush, capturable sites, the Marshal, formations | L |
| 6 | Fortress and siege | Two-tap walls, palisades, gatehouses, garrisons, harrying, investment, fire, bombards | L |
| 7 | The turning year | Seasons, roads, Quick pace | M |
| 8 | Homes and needs | Services with coverage, houses that evolve, plague as an outbreak, the remaining lenses | L |
| 9 | Wares | Bread, ale, cloth, tools, arms; market buying and selling; the Ledger | L |
| 10 | The realm explained | Whole study tree with queue, new studies, codex, graphs | M |
| 11 | Four houses | Playable factions, skirmish setup, map options | L |
| 12 | Courts and villages | Opinion, honour, deals, alliances, vassals, villages, sway, friars | L |
| 13 | The crown | Age boons, charters, wonders, the Moot road, rivals who contest every road | L |
| 14 | The Hearthfire Years | 12-mission campaign, challenges, achievements, save slots, profile | L |
| 15 | Ready to sell | Accessibility, offline install, performance and heat pass, settings | M |

---

## Wave 1 — Command and purpose (in progress; listed so nothing here repeats it)

Already being built, seen in the working tree (`src/sim/sim.ts`, `src/sim/missions.ts`, `src/ui.ts`, `src/render.ts`):
- Direct control: tap to select (`app.sel`, `setSel`), tap to move, tap to attack, attack-move (`amove`), patrol, guard, stances (aggressive, defensive, hold fire), automatic formation slots (`formationSlots`, `orderGroup`), realm rally point (`k.rally`), auto-engage, defensive auto-retreat and resume.
- Outlaws: bandit lairs that send raids and ruins that hold loot (`Camp`, `s.camps`, `OUTLAW`).
- Smarter rival AI (muster points, fallbacks).
- Mission chain with chapters, objective tracker, briefing, a chosen road, and the "who is winning" alert (`MissionState`, `ROADS`).

Later waves **extend** these and must not re-implement them: banners sit on top of `app.sel`; formation shapes extend `formationSlots`; sites extend `Camp`-style neutral objects; the campaign reuses the mission tracker and objective types; the victory table feeds the existing race alert.

---

## Wave 2 — Command feel

Goal: commanding three banners at once feels good with one thumb, and the player always knows where the trouble is.

### 2.1 Banners (control groups) [GDD 3.3] — M, fun 5
- **Player gets**: a rail of four buttons (All, I, II, III) on the right edge; long-press to assign, tap to select, double-tap to jump; each shows its make-up, health and whether it is fighting or idle. Double-tap a company selects all of its type on screen.
- **Touches**: `src/app.ts` (banner arrays), `src/sim/sim.ts` (`Company.banner?`, saved), `src/ui.ts` (rail, long-press, command bar "More"), `index.html` (rail CSS), `src/render.ts` (banner pip over companies), `QA.md` (`#ban-all|1|2|3`).
- **Art**: `ui_banner_all` (icon) three crossed pennants; `ui_banner_1`, `ui_banner_2`, `ui_banner_3` (icon) a pennant with one, two, three gold bars; `ui_add` (icon) a gauntlet holding a plus-shaped brooch; `ui_halt` (icon) a raised mailed palm.
- **Tests**: with three companies, tap one, long-press `I` until it fills; tap empty ground; tap `I`: that company is selected. Double-tap `I`: the camera centres on it. Double-tap an archer company with two on screen: both are selected. Assign companies to II and III and order each to a different place within 10 seconds without opening a sheet. Quit and resume: banners are intact. The rail never covers the Confirm button during placement.
- **Risks**: rail overlapping the float row and the sheet on short screens (hide the rail while a sheet taller than the command bar is open); long-press colliding with pan (rail is DOM, not canvas, so it should not; test).

### 2.2 Minimap and alert chips [GDD 3.14, 3.15] — M, fun 4
- **Player gets**: a thumbnail map button that expands to a tappable 112 px map; up to three alert chips at the left edge that jump the camera to the trouble and select the right thing; auto-slow from 2x when a fight starts.
- **Touches**: `src/render.ts` (offscreen minimap canvas at 2 px per tile, redrawn at most twice a second), `src/ui.ts` (button, expanded panel, chips, replacing attack toasts with chips), `src/sim/sim.ts` (alert events with a kind and position; today they are toasts), `src/audio.ts` (one cue per alert kind), `index.html`.
- **Art**: `ui_map` (icon) a rolled parchment map with a red wax seal; `al_attack` (icon) a burning arrow; `al_battle` (icon) two crossed swords with sparks; `al_idle` (icon) a soldier dozing on his shield; `al_calamity` (icon) a black raven on a bare branch; `al_offer` (icon) a sealed letter with a ribbon; `al_race` (icon) a small golden crown with a laurel.
- **Tests**: tap the map button: a map appears bottom-left; tap its far corner: the view moves there; tap outside: it collapses. Let a lair raid hit a farm: a chip appears within a second; tap it: the farm is centred. At 2x, when the raid lands the speed shows 1x. Swipe a chip left: it goes. With the minimap open, open Build: the minimap closes.
- **Risks**: minimap redraw cost on large maps (cap the rate, draw from the explored array); chips hiding the tutorial card (stack below it).

### 2.3 Readable fights and battle reports [GDD 3.15] — M, fun 4
- **Player gets**: health bars and type glyphs over fighting companies, a green/grey/red matchup marker over a target before committing, range rings, short banners for decisive moments, and a one-line report after every fight with a card behind it.
- **Touches**: `src/render.ts` (bars, glyph shapes, markers, rings), `src/sim/sim.ts` or new `src/sim/combat.ts` (per-fight tally: participants, losses, damage by type, started/ended), `src/ui.ts` (report toast and card), `src/sim/data.ts` (marker thresholds 1.3 / 0.8).
- **Art**: `gl_spear`, `gl_bow`, `gl_horse`, `gl_siege` (icon) each a single white heraldic charge on a dark roundel: spearhead, drawn bow, horse head, sling arm; `mk_good` (icon) a green upward chevron on a shield; `mk_bad` (icon) a red downward chevron on a cracked shield; `ui_report` (icon) a scroll with a quill and a drop of red wax.
- **Tests**: select spearmen and tap enemy knights: a green marker shows over the knights before contact. Select archers, tap the same knights: red. After the fight a toast names both sides' losses; tap it: the card lists losses by type. Zoom out fully: companies are still tappable and their type is still readable.
- **Risks**: clutter at low zoom (bars only for selected or fighting companies); tally bugs when three sides meet (define a fight by proximity and time window).

### 2.4 Parallel training and rally to a banner [GDD 3.3, 4.9] — S, fun 3
- **Player gets**: each barracks trains one company at a time, so two barracks train two at once; a repeat toggle; new companies can be told to join a banner; the Army sheet shows every slot with a progress ring.
- **Touches**: `src/sim/sim.ts` (`k.training` becomes slots keyed by building; spawn at that barracks; optional per-barracks rally and banner), `src/sim/ai.ts` (use slots), `src/ui.ts` (Army sheet, building panel), `src/render.ts` (ring over a training barracks).
- **Art**: `ui_repeat` (icon) two arrows chasing each other around a helmet.
- **Tests**: with two barracks, queue two spearmen: both rings turn at once. Set a barracks to "join banner II", train: the new company appears already in II. Turn on repeat with enough resources: a second company starts without a tap; turn it off: it stops.
- **Risks**: changes the measured balance (armies form faster); rerun `scripts/measure.ts` and adjust training times if conquest wins rise above 12 of 30.

### 2.5 Never lose a reign [GDD 2.2, 6.6] — S, fun 2 (but it removes the worst kind of loss)
- **Player gets**: autosave every 30 s and whenever the page is hidden; the game pauses itself when hidden; reopening resumes where it was.
- **Touches**: `src/main.ts` (`visibilitychange`, `pagehide`, timer, idle-callback serialisation).
- **Art**: none.
- **Tests**: mid-fight, switch to another app for a minute and return: the clock has not advanced and nothing was lost. Kill the tab and reopen: Continue restores the fight within 30 s of where it was.
- **Risks**: serialising mid-frame causing a hitch (do it in an idle callback; skip while a finger is down).

---

## Wave 3 — The town comes alive

Goal: answer "buildings and upgrades do not feel like they do anything". After this wave the player can see why every number is what it is.

### 3.1 Visible villagers and hauling [GDD 4.2, 4.4] — L, fun 5
- **Player gets**: people walking from home to work to the store carrying what they made; tap one for a name, home and job; idle people standing about; workers fleeing when raiders come.
- **Touches**: new `src/sim/town.ts` (villager records, home and job assignment, per-store flow field), `src/sim/sim.ts` (hook from `econ`, save), `src/render.ts` (pooled sprites, carry icons, bob), `src/ui.ts` (villager card), `src/sim/data.ts` (sprite budget numbers).
- **Art**: `folk_farmer` (unit) a peasant in a straw hat with a sickle and a wheat sheaf; `folk_woodcutter` (unit) a bearded man with an axe and a log on his shoulder; `folk_mason` (unit) a quarryman pushing a barrow of stone; `folk_miner` (unit) a miner with a pick and a lantern; `folk_carrier` (unit) a woman carrying a wicker basket on her back; `folk_monk` (unit) a tonsured monk with a book; `folk_merchant` (unit) a merchant with a hand cart of goods; `folk_idle` (unit) a villager leaning on a fence chewing straw.
- **Tests**: build a farm five tiles from the keep: within 20 s a farmer walks from a cottage to the farm, then to the keep with a sheaf. Tap the farmer: a card names them and their farm; tap the job: the farm is selected. Demolish the farm: that farmer becomes idle and the People chip shows one idle. Pan across a 40-person town at 2x speed with no stutter.
- **Risks**: frame cost (hard cap, one sprite per building beyond it, battery saver halves it); villagers appearing to walk through buildings (flow field over walkable tiles only); determinism (villagers are derived from sim state, never feed back into it except through the haul formula in 3.3).

### 3.2 Building upgrades you can feel [GDD 4.9] — M, fun 5
- **Player gets**: levels 2 and 3 for every production building, with a before/after line, a scaffold, a visible new building, a burst and a floating gain; an arrow badge on anything upgradable; move a building once.
- **Touches**: `src/sim/data.ts` (level table, costs, age gates), `src/sim/sim.ts` (`Building.lvl?`, upgrade job, `yieldAt` and `computeRates` multipliers, move), `src/sim/ai.ts` (upgrade when rich), `src/render.ts` (sprite by level instead of by age: base/`_e1`, `_late`, `_e3`; scaffold; floaters), `src/ui.ts` (building panel), `src/sim/missions.ts` (an "upgrade a building" objective).
- **Art**: `scaffold` (sprite) a timber scaffold frame with ladders and a pulley, open in the middle; `ui_upgrade` (icon) a golden arrow rising out of a stone block; `ui_move` (icon) a house on a sledge pulled by an ox; `sheepfold_late`, `sheepfold_e3` are not needed until wave 9.
- **Tests**: in the Feudal Age tap a farm: the panel shows "54 -> 73 food a minute" (numbers vary) and a cost. Tap Upgrade: scaffold appears; when done the farm looks different, a number floats up, and the Food chip's rate has risen by the stated amount. Tap a second farm in the Dark Age: Upgrade is greyed with "Needs the Feudal Age". Move a cottage: it relocates and Move is gone from its panel.
- **Risks**: age looks are currently tied to age for every realm; decoupling changes how rival towns look (intended, but check the keep sets still follow age); balance (upgrades are a large economy boost: rerun measure, expect to raise age study costs 10-15%).

### 3.3 Storage, storehouse and haul efficiency [GDD 4.4] — M, fun 3
- **Player gets**: stores have caps shown on the chips; a storehouse building; producers far from a store work slower and say so; raiders can empty a storehouse.
- **Touches**: `src/sim/data.ts` (`storehouse`, caps), `src/sim/sim.ts` (`computeRates` caps and haul factor; path distance from the flow field in 3.1), `src/sim/ai.ts` (build storehouses near remote camps), `src/ui.ts` (chip shows stock/cap, amber at 90%; building panel haul line), `src/sim/missions.ts` (tolerate caps in objectives).
- **Art**: `storehouse` (sprite) a long timber warehouse with a stone base, barrels and crates stacked outside; `storehouse_late`, `storehouse_e3` (sprite) larger half-timbered and then stone-arched versions; `ui_full` (icon) an overflowing crate.
- **Tests**: place a lumber camp 12 tiles from the keep: its panel reads "Haul 12 tiles, 68%". Build a storehouse beside it: it reads 100% and the woodcutters now walk to the storehouse. Let timber reach its cap: the chip turns amber, then the camp shows a full-crate icon and its workers idle.
- **Risks**: caps can soft-lock a build that costs more than the cap (validate: no cost in `data.ts` may exceed the base cap of the age that unlocks it); AI stalls at cap (teach it to spend or build stores).

### 3.4 Lens framework and the Yield lens [GDD 4.12] — S, fun 3
- **Player gets**: a Lens button; the Yield lens shows every built producer's adjacency score and haul % on the map.
- **Touches**: `src/render.ts` (offscreen lens canvas at 8 px per tile, patterns), `src/ui.ts` (lens chip row), `src/app.ts`.
- **Art**: `ui_lens` (icon) a brass magnifying glass over a map; `lens_yield` (icon) a wheat sheaf on a balance scale.
- **Tests**: tap Lens, tap Yield: every farm shows its percentage; the best and worst are obvious without reading. Tap Yield again: the map is clean. With the lens on, pan and pinch without stutter.
- **Risks**: lens drawn into chunks by mistake (must be a layer above them).

### 3.5 Work priorities and pausing a building [GDD 4.2] — S, fun 3
- **Player gets**: five sector rows with High/Normal/Low; a pause button on each building.
- **Touches**: `src/sim/sim.ts` (staffing by sector instead of one shared `staff`), `src/ui.ts` (Realm -> People), `src/sim/ai.ts` (food High when short).
- **Art**: `ui_priority` (icon) three stacked chevrons, the top one gold.
- **Tests**: with fewer people than jobs, set Food to High: farms show 100% staffed and lumber camps drop. Pause a quarry: its masons walk to other jobs.
- **Risks**: `computeRates` currently uses one staffing figure in many places; a careful refactor with the balance runner as the safety net.

### 3.6 Lessons [GDD 6.8] — S, fun 2 (multiplies every later wave)
- **Player gets**: a short Steward tip, with the control highlighted, the first time each system matters; replayable from the menu.
- **Touches**: new `src/lessons.ts` (trigger, text, highlight selector, done-when), `src/ui.ts` (reuse the tutorial card and highlight), profile storage. Ship with: Banners, Counters, Haul distance, Upgrade.
- **Art**: none (uses `advisor`, `advisor_worried`, `advisor_happy`).
- **Tests**: train a third company in a fresh profile: the Banners tip appears once, points at the rail, and goes when a banner is assigned. Start a second game: it does not appear again. Menu -> Lessons -> Banners replays it.
- **Risks**: tips firing during a fight (suppression rule); tips piling up (20 s spacing).

---

## Wave 4 — An army with texture

### 4.1 Four new companies and the wider counter table [GDD 3.5] — L, fun 5
- **Player gets**: Outriders (fast scouts and raiders), Men-at-arms (armoured foot), Crossbowmen (armour-piercing), Rams (arrow-proof gate breakers), with the counter table and one-line rules on every card.
- **Touches**: `src/sim/data.ts` (`UType`, `U`, `COUNTER`, three studies: Horse Breeding, Swordsmiths, Crossbow Makers), `src/sim/sim.ts` (ram cannot target companies; sight per type), `src/sim/ai.ts` (composition by what the enemy fields), `src/ui.ts` (Army sheet becomes a two-row scroll), `src/render.ts`, `src/sim/missions.ts`, `scripts/balance.ts`.
- **Art**: `outriders` (unit) three light horsemen in leather with short spears and a hunting horn; `menatarms` (unit) three foot soldiers in mail with kite shields and swords; `crossbowmen` (unit) three crossbowmen in kettle helmets winding their bows; `ram` (unit) a roofed battering ram on wheels pushed by two men; `card_outriders`, `card_menatarms`, `card_crossbowmen`, `card_ram` (illus) each type in action; `tech_horse_breeding`, `tech_swordsmiths`, `tech_crossbow_makers` (icon); `gl_shield`, `gl_bolt`, `gl_ram`, `gl_rider` (icon) glyphs as in 2.3.
- **Tests**: train outriders and send them across the map: they arrive well before spearmen sent at the same time. Attack archers with men-at-arms: the marker is green and the men-at-arms win. Attack the same men-at-arms with crossbowmen: they lose. Send a ram at a wall under tower fire: it reaches the wall. Long-press any unit card: the counter sentence is shown.
- **Risks**: balance surface triples (run 30-game sets per personality; keep the three existing triangle cells unchanged); Army sheet width on 360 px (two rows of 72 px cards).

### 4.2 Veterancy and healing [GDD 3.8] — M, fun 4
- **Player gets**: chevrons earned by fighting, with real bonuses; healing at home; a reason to retreat.
- **Touches**: `src/sim/combat.ts` (`Company.xp?`, ranks), `src/sim/sim.ts` (healing rules replace the current near-keep heal), `src/render.ts` (chevrons), `src/ui.ts` (company card, battle report line), `src/sim/ai.ts` (pull back Veterans under 40%).
- **Art**: `rank_1`, `rank_2`, `rank_3` (icon) one, two, three gold chevrons on a dark shield.
- **Tests**: fight two lairs with one company: a chevron appears and the report says so; its card shows +10%. Walk it home hurt: its health rises faster beside the barracks than in a field. Lose it: the replacement has no chevron.
- **Risks**: snowballing (cap at +30%; XP only from damage dealt).

### 4.3 Abilities with an auto setting [GDD 3.7] — M, fun 4
- **Player gets**: one ability per type on the command bar with a cooldown ring; auto by default; Brace, Volley, Charge, Shield wall, Torch, Plant pavise.
- **Touches**: `src/sim/combat.ts`, `src/sim/data.ts` (ability table), `src/ui.ts` (command bar cell, per-type auto toggle in settings and on the card), `src/render.ts` (ability effects using `fx_*`), `src/audio.ts`, `src/sim/ai.ts` (uses them from Knight difficulty up).
- **Art**: `ab_brace` (icon) spears planted in the ground behind a shield; `ab_volley` (icon) a cloud of arrows falling; `ab_charge` (icon) a lance tip with speed streaks; `ab_shieldwall` (icon) three overlapping shields; `ab_torch` (icon) a hand holding a burning brand; `ab_pavise` (icon) a tall standing shield with a crossbow resting on it; `fx_fire_arrow` (sprite) a single flaming arrow.
- **Tests**: with auto on, march knights at archers: they charge without a tap and the cooldown ring starts. Turn auto off for knights, select them, tap Charge, tap the archers: they dash. Tap Charge again at once: it is refused and shows the seconds left. Select spearmen as knights approach: Brace fires and the knights' charge does no bonus (report card shows it).
- **Risks**: auto rules feeling wrong (each rule is one line in `data.ts`; log uses in the battle report so players see why).

### 4.4 Smithy and army upgrades [GDD 3.6, 4.6] — M, fun 3
- **Player gets**: a Smithy building that researches Blades, Points and Mail (three tiers) and four one-offs; pips on unit cards.
- **Touches**: `src/sim/data.ts` (`smithy`, upgrade table), `src/sim/sim.ts` (per-realm upgrade levels applied in damage), `src/ui.ts` (smithy panel), `src/sim/ai.ts`. The Tools/Arms modes arrive in wave 9; until then the smithy is the war workshop only.
- **Art**: `smithy` (sprite) an open-fronted forge with a glowing hearth, an anvil and a rack of blades; `smithy_late`, `smithy_e3` (sprite); `up_blades`, `up_points`, `up_mail`, `up_stirrups`, `up_pavises`, `up_counterweights`, `up_ironram` (icon).
- **Tests**: build a smithy, tap Blades I: a bar runs; when done every melee company's card shows one Blades pip and +10%. Tap Blades II in the Feudal Age: greyed, "Needs the High Middle Ages".
- **Risks**: iron becomes contested between knights, trebuchets and upgrades (intended; check the merchant AI still reaches its cathedral, which needs 50 iron a stage).

---

## Wave 5 — A map worth fighting over

### 5.1 True vision, memory and ambush [GDD 3.12] — M, fun 4
- **Player gets**: three fog states; sight per company and building; hills see farther, forest hides; hidden companies strike first.
- **Touches**: `src/sim/sim.ts` (`reveal` becomes per-realm watched and remembered arrays; targeting rules), `src/render.ts` (ghost buildings in remembered tiles; the existing dimming image), `src/sim/ai.ts` (no cheating: AI targets what it has seen; uses outriders), `src/sim/mapgen.ts` (nothing), minimap.
- **Art**: `ui_eye` (icon) an open eye inside a tower window; `ui_hidden` (icon) a hooded face among leaves.
- **Tests**: scout a rival town, walk away: its buildings stay as dim ghosts and its troops vanish. Stand archers in forest: they show a hidden icon; an enemy walking past is hit first and the report says "ambush". Move outriders near a forest: hidden outlaws in it appear.
- **Risks**: AI quality drops when it stops seeing everything (give it remembered state and scouting orders first, measure before switching); vision cost (2.5 Hz, byte arrays).

### 5.2 Capturable sites [GDD 3.13] — M, fun 5
- **Player gets**: mills, toll bridges, seams, standing stones and beacons between the realms; stand on one to raise your flag; each pays every second and counts for prestige; rivals come for them.
- **Touches**: `src/sim/mapgen.ts` (placement rules), `src/sim/sim.ts` (`s.sites`, capture timer, income lines in `computeRates`, prestige), `src/sim/ai.ts` (take two early, contest), `src/render.ts`, `src/ui.ts` (site panel, capture ring), `src/sim/missions.ts` ("hold a site" objective), minimap.
- **Art**: `site_mill` (sprite) an old stone watermill with a turning wheel and a sagging roof; `site_bridge` (sprite) a stone toll bridge with a small gate hut; `site_seam` (sprite) a dark mine mouth with rusted carts; `site_stones` (sprite) a ring of mossy standing stones; `site_beacon` (sprite) a hilltop beacon brazier on a timber platform; `site_abbey` (sprite) a roofless ruined abbey with a single arch; `relic` (icon) a jewelled reliquary casket; `flag_pole` (sprite) a bare flagpole with a neutral grey pennant (tinted in code).
- **Tests**: send outriders to the mill and wait: a ring fills in about 8 s, your flag rises, the Food breakdown gains "Old Mill". Let a rival company step on it while you are away: an alert chip appears and the flag changes. Open the minimap: sites show with their owner's colour.
- **Risks**: income snowball for the first to arrive (sites are mid-map and unguarded, so they change hands; cap site income at roughly one building's worth each).

### 5.3 The Marshal [GDD 3.9] — M, fun 5
- **Player gets**: a commander on the field with an aura, Rally, five levels, a choice at level 3, and a trip home instead of death.
- **Touches**: `src/sim/combat.ts`, `src/sim/data.ts`, `src/sim/sim.ts` (spawn with the first barracks, respawn timer, loyalty line), `src/render.ts` (aura ring, larger sprite, banner), `src/ui.ts` (Marshal card, level-up choice card), `src/sim/ai.ts` (keep the Marshal with the main army; retreat under 35%).
- **Art**: `marshal` (unit) a mounted commander in a surcoat holding a tall banner; `card_marshal` (illus) a commander rallying troops on a hill at dawn; `ab_rally` (icon) a raised banner with a horn; `pas_quartermaster`, `pas_engineer`, `pas_warden`, `pas_reaver` (icon); `ev_marshal_falls` (illus) soldiers carrying their wounded commander on a shield.
- **Tests**: build a barracks: the Marshal arrives. Select the Marshal and two companies, attack a lair: a ring shows around the Marshal and the companies inside it show a small banner mark. Tap Rally: they heal. Let the Marshal fall: a banner says so, the loyalty breakdown shows -6, and about 75 s later the Marshal stands at the keep.
- **Risks**: one super-unit deciding fights (attack 14 is a company's worth; the value is the aura); players leaving the Marshal at home (lesson; aura makes the difference visible in the report).

### 5.4 Formation shapes and Muster [GDD 3.4, 3.11] — S, fun 3
- **Player gets**: Line, Column, Wedge, Ring; "keep together"; Muster here.
- **Touches**: `src/sim/sim.ts` (`formationSlots` gains a shape and a facing; group speed), `src/ui.ts` (command bar cell), `src/sim/combat.ts` (formation bonuses).
- **Art**: `fm_line`, `fm_column`, `fm_wedge`, `fm_ring` (icon) small pennants arranged in each shape.
- **Tests**: select spearmen, archers and a trebuchet, choose Line, tap a far point: they arrive with spears in front and the engine behind. Choose Column: they string out along the path and arrive sooner on a road (after wave 7).
- **Risks**: slot assignment thrash while moving (assign once per order, as wave 1 does).

---

## Wave 6 — Fortress and siege

### 6.1 Two-tap walls, palisades and gatehouses [GDD 3.10] — L, fun 4
- **Player gets**: draw a wall by tapping its two ends, see the route and cost, confirm once; cheap palisades from the start; gatehouses your people and allies walk through and that shut on enemies.
- **Touches**: `src/sim/data.ts` (`palisade`, `gatehouse`, Carpentry study), `src/sim/sim.ts` (route builder, job queue, gate pass rules in `tileCost`, market choke relief in `yieldAt`), `src/ui.ts` (wall placement flow), `src/render.ts` (wall pieces joining by neighbour mask; gate open/shut), `src/sim/ai.ts` (rings with gates).
- **Art**: `palisade` (sprite) a section of sharpened log palisade; `gatehouse` (sprite) a stone gatehouse with twin turrets and open oak doors; `gatehouse_shut` (sprite) the same with doors barred and portcullis down; `gatehouse_e3` (sprite); `tech_carpentry` (icon); `ui_gate_lock` (icon) an iron padlock on a door ring.
- **Tests**: tap Build -> Defence -> Wall, tap a tile, tap a tile eight away: a ghost wall with a total cost appears; tap one ghost segment: it becomes a gate; tap Confirm: all pieces start building. Walk your company through the gate: it passes. Bring an enemy near: the gate shuts and they stop at it. Place a market beside a wall with a gatehouse adjacent: the "walls choke trade" line is gone.
- **Risks**: pathfinding around closed rings for villagers (flow field must treat own gates as open); the wall route crossing forest or water (preview refuses and shows why).

### 6.2 Garrisons and sally [GDD 3.10] — M, fun 4
- **Player gets**: put companies inside towers, gatehouses and the keep; archers shoot from inside, farther and harder; Sally to come out.
- **Touches**: `src/sim/combat.ts`, `src/sim/sim.ts` (`Building.gar?`), `src/ui.ts` (building panel list and Sally), `src/render.ts` (heads on the battlements, count badge), `src/sim/ai.ts`.
- **Art**: `ui_garrison` (icon) a helmet looking over a battlement; `ui_sally` (icon) a gate bursting open with a sword.
- **Tests**: select archers, tap your tower: they enter and a badge shows 1. An attacker in range is shot from farther than the tower's ring shows without them. Tap the tower, tap Sally: they stand beside it. Let the tower fall with them inside: they come out hurt, not dead.
- **Risks**: turtling (garrisoned companies still cost upkeep and people; engines out-range).

### 6.3 Harrying, shelter and investment [GDD 3.10, 3.11] — M, fun 4
- **Player gets**: raiders beside a farm stop it and send its people running to the keep; raiders at a storehouse drain it; an army camped at every gate cuts trade.
- **Touches**: `src/sim/town.ts`, `src/sim/sim.ts` (`computeRates`: harried buildings, invested flag), `src/render.ts` (fleeing villagers, "invested" banner), `src/ui.ts`, `src/sim/ai.ts` (outrider raids on unwalled farms; relieve its own gates).
- **Art**: `ev_invested` (illus) a walled town at dusk ringed by enemy campfires; `al_harried` (icon) a peasant running with a child.
- **Tests**: stand your outriders beside a rival farm: its villagers run home and (with sight) its panel says "Harried". Stand companies by each of a rival's gates for 30 s: a banner says the town is invested and its gold rate falls. Move one company away: the banner goes.
- **Risks**: frustration when raided (alert chip jumps to it; palisades are cheap from the Dark Age; lesson).

### 6.4 Fire [GDD 4.10] — M, fun 4
- **Player gets**: fires that start, spread through timber, and are fought with wells and bucket chains; Torch and Fire pots become real weapons.
- **Touches**: `src/sim/town.ts`, `src/sim/data.ts` (`well`, fire numbers), `src/render.ts` (`fire`, `fx_smoke` exist), `src/ui.ts` (Bucket chain button), `src/sim/sim.ts` (replace the `fire` decision card's abstract effect), `src/sim/ai.ts` (wells; torches on Knight and up).
- **Art**: `well` (sprite) a round stone well with a roof and bucket; `ui_bucket` (icon) a wooden bucket splashing; `lens_fire` (icon) a flame over a thatched roof; `charred` (sprite) a blackened timber frame with embers.
- **Tests**: torch a rival cottage with outriders: it burns and, with no well, the cottage beside it may catch. In your own town tap a burning building, tap Bucket chain: four villagers run to it and it is out in 15 s. Build a well, start a fire within four tiles: it goes out by itself.
- **Risks**: fire wiping out a town while the player is elsewhere (alert chip; spread is 25% per 10 s per neighbour; stone does not burn).

### 6.5 Bombards and siege polish [GDD 3.5, 3.11] — S, fun 2
- **Player gets**: a Renaissance siege gun; trebuchet set-up time and minimum range; Breach shot and Fire pots.
- **Touches**: `src/sim/data.ts`, `src/sim/combat.ts`, `src/sim/ai.ts`, `scripts/siege.ts` (new bench cases).
- **Art**: `bombard` (unit) a banded iron bombard on a timber sled with two gunners; `card_bombard` (illus); `ab_breach` (icon); `ab_firepots` (icon); `gl_gun` (icon).
- **Tests**: with Master Gunners, train a bombard and attack a wall: it falls faster than to a trebuchet. Order a trebuchet to shoot a company one tile away: it refuses and says "too close".
- **Risks**: the siege bench in `DESIGN.md` shifts; rerun and record.

---

## Wave 7 — The turning year

### 7.1 Seasons [GDD 4.11] — M, fun 4
- **Player gets**: a four-minute year with a dial; harvest in autumn, hunger and firewood in winter, attrition for armies abroad, fire in summer; the hard-winter calamity becomes a severe winter.
- **Touches**: `src/sim/town.ts`, `src/sim/sim.ts` (`computeRates` season multipliers, attrition in `tickCompany`, calamity rewrite), `src/render.ts` (one full-screen tint layer and decor; no chunk repaint), `src/ui.ts` (dial on the objective strip, warning), `src/audio.ts` (seasonal bed), `src/sim/ai.ts` (stock food before winter; do not start assaults in late autumn), `src/sim/missions.ts`.
- **Art**: `sea_spring`, `sea_summer`, `sea_autumn`, `sea_winter` (icon) a blossom, a sun, a red leaf, a snowflake; `decor_snow_1`, `decor_snow_2` (sprite) drifts of snow; `decor_leaves` (sprite) scattered autumn leaves; `ev_severe_winter` (illus) villagers hauling firewood through deep snow.
- **Tests**: watch the dial reach autumn: the Food rate rises and the breakdown says "Harvest". At winter the map cools in colour, the Food rate drops, the Timber breakdown shows "Firewood". March a company into rival land in winter: its health ticks down and the card says why. Fifteen seconds before winter a warning appears.
- **Risks**: starvation spirals for new players (first winter of a game is always mild; granary lesson); tint layer cost on low-end phones (battery saver removes it).

### 7.2 Roads [GDD 4.3] — M, fun 3
- **Player gets**: dirt paths that wear in where people walk; two-tap paving; faster hauling and marching; markets reach houses along a road.
- **Touches**: `src/sim/town.ts` (wear, road tiles), `src/sim/sim.ts` (`tileCost`, haul distance, market reach in `yieldAt`), `src/render.ts` (roads painted into chunks, batched invalidation), `src/ui.ts` (road placement flow shared with walls), `src/sim/ai.ts`, Paved Roads study.
- **Art**: `tex_road_plank` (texture) weathered timber planks laid crosswise; `tex_road_stone` (texture) worn cobblestones; `ui_road` (icon) a winding cobbled road with a milestone; `tech_paved_roads` (icon); `lens_roads` (icon).
- **Tests**: play five minutes: a brown path appears between the houses and the keep. Tap Build -> Works -> Road, tap the keep, tap a distant lumber camp: a route previews with a cost; Confirm. The camp's haul % rises and its woodcutters visibly walk faster. March troops along it and beside it at once: the road group arrives first.
- **Risks**: chunk invalidation storms as paths appear (one chunk a second at most); road tiles blocking building placement (roads can be built over at no cost).

### 7.3 Quick pace [GDD 6.2] — S, fun 3
- **Player gets**: a 15-25 minute match option.
- **Touches**: `src/sim/data.ts` (`PACE.quick`), `src/main.ts`, `src/ui.ts`, `scripts/measure.ts`.
- **Art**: `pace_quick` (icon) an hourglass nearly run out.
- **Tests**: start a Quick game on a small map with one rival: someone wins or the clock ends it inside 25 minutes.
- **Risks**: some roads becoming unwinnable at this pace (measure; scale cathedral and Flowering costs as `pace` already does).

---

## Wave 8 — Homes and needs

### 8.1 Services and coverage [GDD 4.6, 4.8] — M, fun 4
- **Player gets**: wells, chapels, watch posts (and the existing infirmary, towers, barracks, monastery) each cover houses within a radius, shown by a lens that switches on while placing.
- **Touches**: `src/sim/data.ts` (`chapel`, `watchpost`, radii, capacity 8), `src/sim/town.ts` (coverage per house), `src/render.ts` (five lenses), `src/ui.ts` (Build category tabs arrive here: the list is now too long for one row), `src/sim/ai.ts`.
- **Art**: `chapel` (sprite) a small stone chapel with a bell-cote and a yew tree; `chapel_late`, `chapel_e3` (sprite); `watchpost` (sprite) a timber lookout platform with a bell and a spearman; `need_water`, `need_faith`, `need_ale`, `need_safety`, `need_health`, `need_cloth`, `need_bread` (icon) a bucket, a small cross on a hill, a foaming mug, a shield with a lantern, a herb bundle, a bolt of cloth, a round loaf; `lens_water`, `lens_faith`, `lens_safety`, `lens_health`, `lens_homes` (icon); `tab_homes`, `tab_food`, `tab_works`, `tab_crafts`, `tab_services`, `tab_defence`, `tab_great` (icon).
- **Tests**: tap Build -> Services -> Well: the map washes with water coverage and uncovered houses are marked. Place it: houses within four tiles lose the mark. Open Lens -> Faith with no chapel: every house is marked.
- **Risks**: build sheet navigation getting deeper (tabs are one row; remember the last tab; the mission "where" pointers must open the right tab).

### 8.2 Houses that evolve [GDD 4.7] — L, fun 5
- **Player gets**: cottages become townhouses and then burgher houses by themselves when their needs are met, with more people and more tax; a pulsing icon says what is missing; they slip back if neglected. In this wave the needs are water, faith, safety, health and desirability; ale, cloth and bread join in wave 9.
- **Touches**: `src/sim/town.ts` (tier state machine, timers), `src/sim/sim.ts` (`computeRates`: housing, tax by tier, the loyalty line), `src/render.ts` (sprite by tier: `cottage_0/1`, `cottage_2`, `cottage_3`; need icon), `src/ui.ts` (house panel with a needs checklist), `src/sim/ai.ts`, `src/sim/missions.ts` (objective: evolve N houses), Realm -> People.
- **Art**: none new (reuses `cottage_0`-`cottage_3` and the `need_*` icons); `fx_evolve` (sprite) a puff of golden dust with small stars.
- **Tests**: build four cottages, a well and a chapel within reach in the Feudal Age: within about 30 s each cottage puffs and becomes a townhouse, "+2 people" floats up and the Gold rate rises. Demolish the well: a bucket icon pulses over them; after about 90 s they shrink back. Tap a house: a checklist shows which needs are met.
- **Risks**: the loyalty line changes the measured balance (keep its range -10..+12); oscillation at thresholds (30 s up, 90 s down); population dropping when houses devolve (people leave only if no room anywhere).

### 8.3 Plague as an outbreak [GDD 4.10] — M, fun 3
- **Player gets**: sickness that starts in houses without water and spreads between close houses; infirmaries and space slow it; a Quarantine toggle.
- **Touches**: `src/sim/town.ts`, `src/sim/sim.ts` (calamity rewrite, Quarantine edict), `src/render.ts` (sick-house marker, lens), `src/ui.ts`, `src/sim/ai.ts`.
- **Art**: `need_sick` (icon) a black cross painted on a door; `ed_quarantine` (icon) a barred town gate with a yellow flag; `lens_plague` (icon).
- **Tests**: when plague is announced, open Lens -> Fire & plague: houses without water are marked at risk. When it lands, marked houses show a door cross and their workers stay home. Tap Realm -> Quarantine: the Gold rate falls and fewer new houses sicken.
- **Risks**: death spiral in dense towns (recovery is guaranteed after 40 s; deaths are one per 20 s per sick house; the existing infirmary halving stays).

---

## Wave 9 — Wares

### 9.1 Wares, the second chip page and the Ledger [GDD 4.5, 4.13] — M, fun 3
- **Player gets**: Ale, Cloth, Tools, Arms on a second page of the top bar; a Ledger page listing every good with made, used and "runs out in".
- **Touches**: `src/sim/data.ts` (`ResKey` grows or a parallel `Ware` type; decide once), `src/sim/sim.ts` (`computeRates` conversion step with soft failure), `src/ui.ts` (chip paging, Ledger full page), `src/sim/missions.ts`, save migration.
- **Art**: `ico_ale` (icon) a foaming wooden tankard; `ico_cloth` (icon) a folded bolt of red cloth; `ico_tools` (icon) crossed hammer and saw; `ico_arms` (icon) a sword across a round shield; `ico_flour` (icon) a tied sack with a wheat ear; `ico_wool` (icon) a fleece bundle; `ico_bread` (icon) a round loaf; `ico_grain` (icon) a wheat sheaf; `ui_ledger` (icon) an open account book with coins.
- **Tests**: swipe the chip row left: four new chips appear and a dot shows page two. Tap Realm -> Ledger: every good is listed; a good with a negative net shows a time. Tap a row: the breakdown opens.
- **Risks**: widening `ResKey` touches every cost loop (`RES.every`...); prefer a separate ware store so existing costs are untouched.

### 9.2 Bread, ale and cloth [GDD 4.5, 4.6, 4.7] — L, fun 4
- **Player gets**: mill and bakery nearly double what a farm feeds; brewery and alehouse; sheepfold and weaver; townhouses now want ale and burgher houses want cloth and bread.
- **Touches**: `src/sim/data.ts` (six buildings, three studies: Milling, Brewing, Weaving; Shepherding), `src/sim/town.ts` (needs), `src/sim/sim.ts`, `src/sim/ai.ts` (build chains by population), `src/render.ts`, `src/ui.ts` ("Waiting for flour (60%)").
- **Art**: `mill` (sprite) a post windmill with canvas sails on a stone base; `bakery` (sprite) a bakehouse with a domed oven and loaves on a shelf; `brewery` (sprite) a brewhouse with copper vats and stacked barrels; `alehouse` (sprite) a cheerful timber tavern with a bush on a pole and benches outside; `sheepfold` (sprite) a wattle pen with sheep and a shepherd's hut; `weaver` (sprite) a weaver's cottage with a loom in the doorway and cloth drying; plus `_late` and `_e3` of each (12 sprites); `tech_milling`, `tech_brewing`, `tech_weaving`, `tech_shepherding` (icon); `folk_baker`, `folk_brewer`, `folk_shepherd`, `folk_weaver` (unit).
- **Tests**: build a mill within two tiles of two farms and a bakery near it: carriers take sacks farm -> mill -> bakery, and the Food breakdown gains a "Bread" line larger than the grain it used. Build a brewery and an alehouse near townhouses: the mug icon stops pulsing. Demolish the mill: the bakery panel reads "Waiting for flour" and the town still eats grain.
- **Risks**: too much to build on a small map (chains are optional below tier 3; buildings are 1 tile); AI ignoring chains and falling behind on tax (scripted thresholds).

### 9.3 Tools and arms [GDD 4.5, 3.5] — M, fun 4
- **Player gets**: the smithy's Tools/Arms switch; upgraded workshops want tools; heavy troops cost arms.
- **Touches**: `src/sim/data.ts` (unit costs iron -> arms for men-at-arms, knights, crossbowmen), `src/sim/sim.ts` (`costOfU`, `canAfford` with wares), `src/ui.ts` (mode switch), `src/sim/ai.ts` (mode by aim), `scripts/balance.ts`.
- **Art**: `ui_mode_tools`, `ui_mode_arms` (icon) a hammer on an anvil; a sword on an anvil.
- **Tests**: set the smithy to Arms: iron falls, Arms rises; train knights: Arms is spent. Switch to Tools: after 10 s Tools rises and level 2 farms show "+25% tools". Let Tools reach zero: the farms' panels show the bonus lost, output continues.
- **Risks**: conquest becomes slower (measure; arms rate 0.25/s is the tuning knob).

### 9.4 Buying and selling [GDD 4.5] — S, fun 3
- **Player gets**: sell or buy any good at a market at a moving price.
- **Touches**: `src/sim/sim.ts`, `src/ui.ts` (market panel), `src/sim/ai.ts` (sell at cap, buy a missing good).
- **Art**: `ui_sell` (icon) a hand dropping goods onto a scale; `ui_buy` (icon) a hand dropping coins onto a scale.
- **Tests**: tap a market, tap Sell 25 stone three times: gold rises each time by a little less. Wait a minute: the price has recovered.
- **Risks**: gold loops (buy is 2.2x sell).

---

## Wave 10 — The realm explained

### 10.1 The whole study tree, with a queue [GDD 5.2] — M, fun 4
- **Player gets**: a full-page tree in four age bands and three columns, exclusive pairs shown, filters, and a three-deep queue; the remaining new studies.
- **Touches**: `src/sim/data.ts` (`TDef.col`, remaining studies), `src/sim/sim.ts` (`k.queue`), `src/ui.ts` (new full page; the sheet list stays), `src/sim/ai.ts`.
- **Art**: `tech_watchmen`, `tech_heraldry`, `tech_chivalric_orders`, `tech_free_companies`, `tech_guild_halls`, `tech_hospitallers`, `tech_canon_law`, `tech_common_law`, `tech_concentric_walls`, `tech_standing_army`, `tech_cartography` (icon); `col_hearth`, `col_crown`, `col_sword` (icon) a hearth fire, a crown, a sword; `ui_forbid` (icon) a shield split down the middle.
- **Tests**: Learn -> See the whole tree: scroll from Dark Age to Renaissance with one thumb. Tap Folk Moots, tap Study; Levy Law greys with "Forbidden by Folk Moots". Tap two more studies and Queue each: badges 1 and 2 show; when the first finishes the next starts with no tap. Tap the "unlocks troops" filter: only those nodes stay bright.
- **Risks**: node tap size with three columns on 360 px (three 104 px cells with 64 px icons fit); lines between nodes costing layout time (draw once to a canvas behind the DOM nodes).

### 10.2 Codex [GDD 6.5] — M, fun 3
- **Player gets**: a searchable encyclopedia generated from the live data, opened by long-press on anything.
- **Touches**: new `src/codex.ts`, `src/ui.ts` (full page, long-press hook everywhere), `src/sim/data.ts` (a `lore` line per entry).
- **Art**: `ui_codex` (icon) a thick leather book with a clasp; `screen_codex` (screen) a candle-lit scriptorium desk with open books.
- **Tests**: long-press the Knights card: the codex opens on Knights with the same numbers as the card and links to Spearmen ("countered by"); tap the link. Change a number in `data.ts` in a dev build: the codex shows the new number.
- **Risks**: long-press conflicting with scroll (cancel on 8 px of movement).

### 10.3 Graphs and the People page [GDD 4.13] — S, fun 3
- **Player gets**: line charts of people, food, gold, learning, army, prestige, loyalty over the match, with rivals where known; a People page ranking unmet needs with "show me".
- **Touches**: `src/sim/sim.ts` (15 s samples, ring of 240), `src/ui.ts` (canvas chart in a full page; end-of-match chronicle).
- **Art**: `ui_graph` (icon) a parchment with a rising inked line.
- **Tests**: after ten minutes open Realm -> Ledger -> Graphs: a line shows; tap Gold: it changes. A rival you have never met shows "?". On the People page tap "show me" beside Faith: the Faith lens opens on the map.
- **Risks**: save size (7 series x 4 realms x 240 numbers; store as rounded integers).

---

## Wave 11 — Four houses

### 11.1 Playable houses [GDD 5.1] — L, fun 5
- **Player gets**: choose Highmere, Wolfmark, Staghold or Port Aurel; each has a passive, a unique company, a unique building, a Marshal ability, a weakness and its own look; rivals are houses too.
- **Touches**: `src/sim/data.ts` (`HOUSES`, replaces `STYLES`), `src/sim/sim.ts` (modifiers threaded through `computeRates`, `costOfU`, territory radius, attrition), `src/sim/combat.ts`, `src/sim/ai.ts` (house-aware build and army), `src/render.ts` (trim tint, keep sets), `src/ui.ts`, `scripts/balance.ts` (house-vs-house matrix).
- **Art**: `house_highmere`, `house_wolfmark`, `house_staghold`, `house_aurel` (illus) a river castle among wheat fields; a longhall under snow with wolf banners; a timber hall deep in an old forest; a harbour town of arcades and striped awnings; `ruler_0` (portrait) a calm young monarch in a blue mantle with a lion clasp, plus `ruler_0_war`, `ruler_0_pact`; `hearth_knights` (unit) three knights in blue surcoats with a hearth-fire device; `huscarls` (unit) three mailed axemen with round shields; `foresters` (unit) three hooded longbowmen in green; `condotta` (unit) three crossbowmen behind tall painted pavises; `chapter_house` (sprite) a cloistered stone hall with a scriptorium wing; `mead_hall` (sprite) a carved longhall with smoke rising and shields on the walls; `hunting_lodge` (sprite) a log lodge hung with antlers and drying racks; `counting_house` (sprite) a stone bank with barred windows and a guarded strongbox; `ab_standard`, `ab_warcry`, `ab_horn`, `ab_purse` (icon); `card_hearth_knights`, `card_huscarls`, `card_foresters`, `card_condotta` (illus).
- **Tests**: start as Wolfmark: the keep, banner and unit trim are red and northern; the Army sheet offers Huscarls instead of Men-at-arms; a winter march costs no health. Start as Port Aurel: tap Hire on the Army sheet with enough gold: a company appears at once. Long-press the house card: passive, unique company, unique building and weakness are all stated with numbers.
- **Risks**: balance (target 45-55% win rate for each house against each other over 30 AI games; ship numbers conservative); art volume (four units, four buildings, one portrait set, four illustrations).

### 11.2 Skirmish setup and map options [GDD 5.10, 6.2] — M, fun 4
- **Player gets**: Quick/Standard/Grand presets and a Custom page: land type, riches, rivals with houses and difficulty, villages, outlaws, start, seasons and calamities, victory roads, fog, shareable seed code.
- **Touches**: `src/sim/mapgen.ts` (land types, guarantees, reseed), `src/sim/sim.ts` (`GameOpts`), `src/main.ts`, `src/ui.ts` (setup page), `scripts/balance.ts` (per land type).
- **Art**: `land_valley`, `land_highlands`, `land_greatwood`, `land_lakeland`, `land_marches` (icon) tiny map vignettes of each; `preset_quick`, `preset_standard`, `preset_grand` (icon).
- **Tests**: New game -> Custom -> Highlands -> Start: the map is visibly hillier with narrow passes. Copy the seed code, start again and paste it: the same map. Untick the Sword road and storm a rival keep: it stops at 1 HP and the realm stays in the game (from wave 12 it yields instead, GDD 5.6), and the victory panel no longer lists the Sword road.
- **Risks**: generator producing unfair starts (the guarantees and the reject-and-reseed rule; a script that generates 500 maps per land type and asserts them).

---

## Wave 12 — Courts and villages

### 12.1 Opinion, honour and the deal table [GDD 5.6] — L, fun 4
- **Player gets**: a page per rival showing why they feel as they do; a two-column deal builder with an acceptance bar that tells the truth; trade deals, gifts, demands, shared maps, open gates, join-my-war; honour that every court remembers.
- **Touches**: new `src/sim/realm.ts` (opinion modifiers, honour, deal evaluation, deal ticking), `src/sim/sim.ts` (move `declareWar`, `makePeace`, `proposePact` behind it; keep the measured tribute rules), `src/sim/ai.ts` (`diplomacy` uses the same evaluator), `src/ui.ts` (full page), `src/sim/missions.ts`.
- **Art**: `ui_deal` (icon) two hands clasped over a sealed charter; `ui_honour` (icon) a white shield with a gold border; `ui_gift` (icon) a small chest with a ribbon; `ui_demand` (icon) a mailed fist on a table; `ui_opengates` (icon); `ui_sharemap` (icon); `ruler_1_ally`, `ruler_2_ally`, `ruler_3_ally`, `ruler_0_ally` (portrait) each ruler warm and open-handed.
- **Tests**: Realm -> tap a ruler: opinion shows as a bar with at least three reasons in words. Drag nothing: tap "+ I give", choose 60 timber; tap "+ I get", choose 0.2 iron for 5 minutes: the bar reads "They need +N more"; add gold until it reads "They accept"; tap Offer: the deal starts and the Iron breakdown shows it. Arm a war declaration during a truce: the confirm text states the honour cost.
- **Risks**: AI exploitable by deal spam (60 s cooldown per ruler; acceptance uses honour); the page is dense on 360 px (three stacked blocks, deal builder is its own sub-page).

### 12.2 Alliances, calls to arms, vassals and betrayal [GDD 5.6] — M, fun 4
- **Player gets**: defensive pacts and alliances with shared sight; allies ask for help and judge the answer; beaten rivals can yield and serve; allies turn on a leader, and say so first.
- **Touches**: `src/sim/realm.ts`, `src/sim/sim.ts` (yield instead of `eliminate` when accepted; `checkVictory`), `src/sim/ai.ts`, `src/ui.ts`, Heraldry study.
- **Art**: `ev_call_to_arms` (illus) a rider handing a sealed summons to a lord at table; `ev_betrayal` (illus) a torn treaty pinned to a door with a dagger; `ev_yield` (illus) a defeated lord kneeling to offer his sword; `ui_ally` (icon) two shields side by side; `ui_vassal` (icon) a small crown beneath a large one; `ruler_0_yield`-`ruler_3_yield` (portrait).
- **Tests**: with opinion above 50 and Heraldry, offer an alliance: accepted; their lands become watched on your map. Get attacked: within 30 s the ally's companies march toward you. Bring a rival keep under 30%: an offer to yield appears; accept: they turn your colour's trim, pay you gold in the breakdown, and stay on the map.
- **Risks**: allied AI doing nothing useful (its "help" is one explicit order: send the field army to the alarm point); vassal edge cases in victory checks (unit tests in the balance runner).

### 12.3 Villages [GDD 5.7] — M, fun 4
- **Player gets**: neutral hamlets with a trait; favour raised by gifts, requests and protection; patronage with a real benefit; or seize them and pay in honour.
- **Touches**: `src/sim/mapgen.ts`, `src/sim/realm.ts` (favour, requests), `src/sim/sim.ts` (income lines, outlaw raids target villages), `src/sim/ai.ts`, `src/render.ts`, `src/ui.ts` (village panel), `src/sim/missions.ts`, minimap.
- **Art**: `vil_hall` (sprite) a modest timber village hall with a bell; `vil_miners`, `vil_abbey`, `vil_horse`, `vil_weavers`, `vil_charcoal` (sprite) a pit-head and huts; a tiny walled priory; paddocks and stables; cottages with dyed cloth hung between them; smoking charcoal mounds; `ui_favour` (icon) a wreath of oak leaves; `ev_village_request` (illus) a village elder holding out a letter at the roadside.
- **Tests**: find a village, tap it: its trait, favour bars for each realm and one request are shown. Tap Gift 50 gold twice (a minute apart): your bar grows. Clear the lair it asks about: the bar jumps and "Patron" appears; the breakdown gains its resource. Attack its hall instead: the confirm states -15 honour.
- **Risks**: gift races that only gold decides (cooldowns, decay above 50, requests and protection are worth more than gifts).

### 12.4 Sway and friars [GDD 5.8, 3.5] — M, fun 3
- **Player gets**: chapels, monasteries, wonders and relics push sway across the map; it wins villages and unsettles a rival's border houses; Friars heal, carry sway and take shrines; a Sway lens.
- **Touches**: `src/sim/realm.ts` (coarse grid), `src/sim/sim.ts` (loyalty line, cathedral stage discount), `src/sim/data.ts` (`friars`), `src/render.ts` (lens), `src/ui.ts` (Sway chip), `src/sim/ai.ts`.
- **Art**: `friars` (unit) three robed friars with staffs and a small banner of a dove; `card_friars` (illus); `ico_sway` (icon) a bell with rays; `lens_sway` (icon); `ab_blessing` (icon) an open hand over a kneeling soldier; `gl_cross` (icon).
- **Tests**: Lens -> Sway: your colour pools around your monastery and thins with distance. Build a chapel near a village: the village's favour for you ticks up by itself. Bring friars beside hurt companies: their health rises; tap Blessing: it jumps.
- **Risks**: a hidden penalty feels unfair (the rival's loyalty breakdown names it; yours names theirs; the lens shows where).

---

## Wave 13 — The crown

### 13.1 Age boons [GDD 5.3] — S, fun 4
- **Player gets**: a choice of two rewards on entering each age; rivals choose too.
- **Touches**: `src/sim/data.ts`, `src/sim/sim.ts` (on advance), `src/ui.ts` (choice card), `src/sim/ai.ts`.
- **Art**: `boon_town_charter`, `boon_marcher_oath`, `boon_guild_privileges`, `boon_castellans`, `boon_patronage`, `boon_condottieri` (illus).
- **Tests**: finish Swear the Oaths: the game pauses on a card with two halves; tap Marcher oath: a barracks site and two spearmen with a chevron appear at the keep. Realm sheet shows what each rival chose.
- **Risks**: one boon always better (track pick rates in `scripts/measure.ts`).

### 13.2 Charters [GDD 5.5] — M, fun 3
- **Player gets**: one to four standing laws slotted from twelve, at a price to change.
- **Touches**: `src/sim/data.ts`, `src/sim/realm.ts`, `src/sim/sim.ts` (effects), `src/ui.ts` (full page with sockets at the bottom), `src/sim/ai.ts`.
- **Art**: `ch_common_fields`, `ch_forest_law`, `ch_staple_right`, `ch_guild_monopoly`, `ch_tithes`, `ch_sanctuary`, `ch_free_towns`, `ch_royal_roads`, `ch_muster_rolls`, `ch_castle_guard`, `ch_scutage`, `ch_marcher_lords` (icon); `ui_charter` (icon) a charter with a hanging seal; `ed_opengates` (icon).
- **Tests**: Realm -> Charters: one socket in the Dark Age; tap Common Fields, tap the socket: the Food breakdown gains its line. Tap another charter onto the same socket: a cost and a three-minute lock are stated; confirm; the socket shows a timer.
- **Risks**: overlap with edicts confusing players (edicts are one row of stances; charters are sockets; the lesson says so in one sentence).

### 13.3 Wonders [GDD 5.4] — M, fun 4
- **Player gets**: five one-in-the-world great works to race for, each with a strong effect and prestige.
- **Touches**: `src/sim/data.ts`, `src/sim/sim.ts` (world-unique rule, refund, effects; reuse the cathedral's stage funding), `src/render.ts`, `src/ui.ts`, `src/sim/ai.ts`, minimap.
- **Art**: `won_fair`, `won_tourney`, `won_bridge`, `won_library`, `won_hospital` (sprite) a great fairground of striped pavilions; a tiltyard with grandstands and pennants; a many-arched fortified stone bridge; a domed library with tall windows; a long cloistered hospital with a herb garden; each with `_1` (sprite) under scaffolding; `ev_wonder_lost` (illus) builders downing tools as a messenger brings bad news.
- **Tests**: begin the Great Fair: every realm gets a notice. Fund its second stage: markets within six tiles show "+50% Great Fair". As a rival finishes one you had begun: a notice explains the 50% refund and the gold arrives.
- **Risks**: losing a race feels bad (refund, clear progress bars for all known wonders on the victory panel).

### 13.4 The Moot road and rivals who contest every road [GDD 5.9, 9] — M, fun 4
- **Player gets**: a fourth way to win by patronage, alliance and honour, with a public 180 s countdown; rivals that take the specific counter to whoever leads on any road; "what to do about it" lines for all four.
- **Touches**: `src/sim/sim.ts` (`checkVictory`, `victoryInfo`, `prestige` additions), `src/sim/missions.ts` (`ROADS` gains `moot`; race alert text from the GDD 5.9 table), `src/sim/ai.ts` (counter table), `src/ui.ts`.
- **Art**: `vic_moot` (icon) a ring of banners around a standing stone; `screen_moot` (screen) lords and village elders gathered at a great stone under many banners; `moot_stone` (sprite) a tall carved stone hung with pennants.
- **Tests**: become patron of two of three villages and ally one of two rivals with honour above 60: "Call the Great Moot" appears; tap it: a countdown shows to you and a notice goes out. Within a minute a rival sends gifts to a village or marches on the stone. Hold all three conditions for 180 s: victory screen.
- **Risks**: Moot too easy against a passive AI (the AI counter table is part of this item, not a follow-up); measure that each of four roads wins at least 4 of 30.

---

## Wave 14 — The Hearthfire Years

### 14.1 Campaign framework and missions 1-6 [GDD 6.1] — L, fun 5
- **Player gets**: a campaign road page with stars; six authored missions with story cards, a primary and two optional objectives each.
- **Touches**: new `src/sim/campaign/` (map arrays, start states, trigger scripts built on the wave 1 objective types), `src/sim/sim.ts` (`newGame` from a mission), `src/main.ts`, `src/ui.ts` (campaign page, briefing, debrief), `src/store.ts`.
- **Art**: `screen_campaign` (screen) a painted road winding from a village hearth up to a distant crowned castle; `cam_01`-`cam_06` (illus) one story picture per mission: first smoke over a new hut; a toll bridge in mist; a baker handing loaves to villagers; a caravan under escort in a forest; a palisade under snow with wolves' banners beyond; an abbot receiving gifts; `ui_star` (icon) a gold star; `ui_star_empty` (icon).
- **Tests**: Title -> Campaign: twelve banners down a road, only the first open. Play First Smoke to its end: a debrief shows stars; the second banner opens. Quit mid-mission and return: Continue resumes it. Replay mission 2 and complete an optional objective: its star fills.
- **Risks**: authored maps going stale as rules change (missions are data; a script loads and simulates each with the stand-in human to prove it is winnable).

### 14.2 Missions 7-12 [GDD 6.1] — L, fun 4
- **Player gets**: the second half, ending in an open match.
- **Touches**: `src/sim/campaign/`, `src/sim/ai.ts` (scripted rival stances for missions 9 and 11).
- **Art**: `cam_07`-`cam_12` (illus) rams at a hill castle gate; a quarantined town with yellow flags; three crowned figures at one table; a cathedral rising above a besieged town; scholars fleeing a burning library with books; a crown resting beside a hearth fire; `screen_campaign_end` (screen).
- **Tests**: mission 7 starts with an army and no Build tab objectives; mission 9 cannot be finished by fighting both rivals (try it: the debrief says why). Finishing mission 12 shows the end screen and unlocks the Chronicle achievements.
- **Risks**: difficulty spikes (Storyteller setting; par times set from the stand-in human runs).

### 14.3 Save slots, profile and export [GDD 6.6] — M, fun 2
- **Player gets**: three named skirmish slots with thumbnails, per-mode autosaves, lifetime statistics, and a save file to keep.
- **Touches**: new `src/store.ts` (IndexedDB, migration from the `localStorage` key), `src/main.ts`, `src/ui.ts`.
- **Art**: `ui_save` (icon) a wax-sealed scroll in a pigeonhole; `ui_export` (icon) a carrier pigeon with a message tube.
- **Tests**: Menu -> Save -> slot 2: a card with house, age, time and a tiny map appears. Start a new game, then load slot 2: the old reign returns. Export: a file downloads; erase the profile; Import the file: slot 2 is back.
- **Risks**: IndexedDB unavailable in private browsing (fall back to memory with a clear notice); migration losing the one existing save (keep the old key until the new save is verified).

### 14.4 Challenges and achievements [GDD 6.3, 6.4] — M, fun 3
- **Player gets**: ten one-rule scenarios with medals and a daily date-seeded realm; forty achievements with their rules visible.
- **Touches**: `src/sim/campaign/challenges.ts`, `src/store.ts`, `src/ui.ts`, hooks in `src/sim/sim.ts` (achievement events).
- **Art**: `chal_01`-`chal_10` (icon) one emblem per challenge; `medal_bronze`, `medal_silver`, `medal_gold` (icon); `ach_hearth`, `ach_sword`, `ach_crown`, `ach_chronicle` (icon) family emblems (individual achievements reuse existing icons); `screen_challenges` (screen).
- **Tests**: Title -> Challenges -> Twelve Companies: the Army sheet has no Train buttons. Finish it: a medal shows with your result and the next target. Open Daily Realm on two phones on the same day: the same map. Earn "win a fight with no losses": a toast, and it is ticked in the list.
- **Risks**: date-seeding across time zones (use the local calendar date and say so).

---

## Wave 15 — Ready to sell

### 15.1 Accessibility and settings [GDD 6.7] — M, fun 2 (and it widens who can play)
- **Player gets**: left-handed layout, text at 115% and 130%, high contrast, three colour-blind palettes, reduce motion, captions for sound cues, long-press time, frame cap, battery saver, Storyteller difficulty.
- **Touches**: `index.html` (CSS variables for scale and side), `src/ui.ts`, `src/render.ts` (palettes, motion), `src/audio.ts` (caption events), `src/app.ts`.
- **Art**: `ui_lefthand` (icon); `ui_textsize` (icon); `ui_contrast` (icon); `ui_palette` (icon); `ui_motion` (icon); `ui_captions` (icon); `ui_battery` (icon).
- **Tests**: turn on Left-handed: the banner rail and minimap swap sides and nothing overlaps. Set text to 130%: open every sheet and full page; nothing is cut off and every button is still on screen (`audit()` at 130%). Turn on a colour-blind palette: realm colours and lens colours change and patterns remain. Turn sound off and captions on: an attack shows a text chip.
- **Risks**: 130% text breaking fixed-height rows (design rows to wrap from wave 2 on, which is why this is a standing rule and not only a late item).

### 15.2 Offline install [GDD 8.1] — S, fun 2
- **Player gets**: add to home screen; plays in aeroplane mode.
- **Touches**: `vite.config.ts`, `public/` (manifest, service worker), `index.html`, `vercel.json` (cache headers), `src/boot.ts` (update prompt).
- **Art**: `app_icon` exists; `app_icon_maskable` (icon) the same crest with safe padding; `splash` (screen).
- **Tests**: load once, turn on aeroplane mode, reopen from the home screen: the title appears, a new game starts, all art shows. Deploy a new build: a "new version" prompt appears on next open and saves survive.
- **Risks**: stale caches serving old code against new saves (version the cache; saves carry `v`).

### 15.3 Performance and heat pass [GDD 8] — M, fun 2
- **Player gets**: a steady frame rate and a cool phone through a 20-minute Grand match.
- **Touches**: `src/render.ts` (sprite batching, chunk LRU, budget counters in `renderDebug`), `src/sim/sim.ts` (path queue, tick spreading), `scripts/qa.mjs` (a soak test: 20 minutes at `THROTTLE=4`, recording `fps` every 30 s and heap size).
- **Art**: none.
- **Tests**: play a Grand match to the Renaissance with 12 companies and 60 people: pan and pinch stay smooth; a fight at a burning wall stays above 30 fps; after 20 minutes the phone is warm, not hot, and the battery has fallen by no more than about 8%.
- **Risks**: budgets found too late (which is why every wave carries an `fps` line; this item is the final sweep, not the first look).

---

## Dependencies at a glance

```
W1 (in progress)
 ├─ W2 banners, minimap, alerts, reports
 │   ├─ W4 roster, veterancy, abilities, smithy
 │   │   └─ W5 vision, sites, Marshal, formations
 │   │       └─ W6 walls, gates, garrisons, harrying, fire
 │   └─ W3 villagers, upgrades, storage, lenses, priorities, lessons
 │       ├─ W7 seasons, roads, Quick pace
 │       └─ W8 services, housing tiers, plague
 │           └─ W9 wares (needs W4 smithy for tools and arms)
 ├─ W10 tree, codex, graphs (after W9 so the data is complete)
 ├─ W11 houses, setup, map options (after W4-W9 so houses have things to differ on)
 ├─ W12 diplomacy, villages, sway (villages need W5 sites and W1 lairs)
 ├─ W13 boons, charters, wonders, Moot (needs W12)
 ├─ W14 campaign, challenges, slots (needs everything it teaches)
 └─ W15 accessibility, offline, performance
```

Waves 3 and 4 can be built at the same time by different engineers (town files against combat files). So can 7 and 8, and 10 and 11.

## What was deliberately left out of the backlog
See GDD section 11: online multiplayer, accounts and cloud saves, native store builds and payments, naval play, a map editor, two further houses, landscape and tablet layouts, localisation, voice acting, replays. Each has its reason and its unlock condition there.
