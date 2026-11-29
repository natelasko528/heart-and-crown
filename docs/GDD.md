# Hearth & Crown — Game Design Document

Status: design for the full game. Written 2026-11-29 against the repo as it stands (commit `205654b` plus the wave 1 work in progress in `src/sim/sim.ts`, `src/sim/missions.ts`).
Companion: `docs/ROADMAP.md` (the same features as a build order). Existing rules and measured balance: `DESIGN.md`. All numbers below are starting values for `src/sim/data.ts`; they are chosen to sit beside the numbers already there and must go through `scripts/balance.ts` and `scripts/measure.ts` before they are trusted.

Conventions used here
- "Company" = the game's unit of troops (one sprite of three or so figures, one health bar). The game never controls single soldiers.
- Rates are per second of game time unless stated; the HUD shows them per minute, as it does today.
- "Tile" distances are Chebyshev unless a path distance is named.
- Screen sizes are CSS pixels on the 360x640 reference phone, portrait.
- **[W1]** marks things the wave 1 engineers are already building. **[NOW]** marks things that already ship. Everything else is new.

---

## 0. What the research says (and what we take from it)

Sources are listed in section 12. The patterns that drive this design:

1. **On a phone, command groups of troops, not soldiers.** The makers of one large mobile RTS said box-select-and-drag from PC was close to impossible on a phone, and settled on about five troop groups per battle. A long hands-on of a faithful PC-to-phone RTS port found the opposite approach "fiddly": double-tap box select failed more often than it worked, panning opened the radial menu by accident, every ability needed a confirming tap, and the HUD ate about 30% of the view. A reviewer of a well-liked Viking RTS port praised exactly that it needs no micromanagement and has a richer economy than a typical RTS. A small mobile RTS was praised because its panels live on the screen edges and only pop out when needed, with one button per unit type to select all of that type.
   -> Companies, banners (control groups) as on-screen buttons, no box select, no confirm taps on orders, edge-docked HUD, tactical pause.
2. **The RTS games that top current lists** are praised for readable counters, factions that play differently, walls/gates/towers and siege, terrain that matters, control points on the map, hero units, veterancy, and campaigns with varied objectives. They are criticised for bad pathfinding and for strategy layers where the enemy barely fights back.
   -> Counter triangle kept and widened, capturable sites, commander, veterancy, fortress play, a campaign whose missions each change the rules, rivals who contest every victory road.
3. **City builders and colony sims** are praised when townspeople are the resource, jobs are assigned and visible, supply chains exist, settlements visibly change as they grow, seasons and weather press on the economy, and there is a constant, announced threat. They are criticised when the player must attend to every small detail and one mistake collapses the chain, and for "a lot to manage".
   -> Visible villagers, short chains (at most three steps), housing that evolves on its own when needs are met, seasons, priorities instead of per-villager orders, soft failure (output falls, it does not zero).
4. **4X and grand strategy** are praised for asymmetric factions with real drawbacks, more than one way to win, diplomacy with memory and character, events that tell stories, nested tooltips that explain the rules in place, and automation options. They are criticised for dull late games and for being overwhelming.
   -> Four houses with a strength, a unique unit, a unique building and a weakness; four victory roads plus prestige; reputation and betrayal; explain-in-place tooltips; a hard match clock.
5. **Premium mobile strategy** is praised for one price with everything unlocked, offline play, sessions "long enough to feel satisfying but short enough for commutes", pause, portrait support, simple big readable art, and depth chosen on purpose rather than maximised. It is criticised for small touch targets, events buried in menus, no colour-blind mode, and heat/battery drain as the town grows. Free-to-play strategy is criticised for gacha, grinding and slow progress.
   -> No timers-for-money, no energy, no shop. Everything in this document is in the one game.

---

## 1. Core fantasy and loops

### 1.1 Fantasy
You are the ruler of a small medieval realm that fits in your hand. You lay out a town where every tile matters, watch your people work it, lead your banners in person, bargain with and betray rival courts, and choose which road takes you to the crown. A whole reign fits in a lunch break; a campaign mission fits in a bus ride.

### 1.2 Three pillars, one board
| Pillar | The verb | The question it asks every minute |
|---|---|---|
| Hearth (city) | Place, upgrade, supply | Where does this go, and who works it? |
| Sword (RTS) | Scout, march, hold, storm | Where are my banners, and what are they guarding or taking? |
| Crown (Civ) | Study, decree, bargain | What am I becoming, and who is with me? |

All three play on the same map in the same real time. There is no separate battle screen and no separate city screen.

### 1.3 Loops
**30-60 seconds (the thumb loop).** Read one signal (an objective, an alert, a full store, an idle banner) -> make one placement or give one order -> see it happen (villagers walk, numbers float, banners move) -> the next signal arrives. Target: the player makes a meaningful tap at least every 20 seconds and is never waiting on a bar with nothing else to do.

**5-10 minutes (the season loop).** One year lasts 4 minutes at Standard pace (spring, summer, autumn, winter, 60 s each, section 4.11). Each year: grow in spring, campaign in summer, harvest and stock in autumn, hold through winter. Inside that, each age takes 8-14 minutes: fill the age's three studies, meet its problem (winter, plague, crowding, patrons), take its age boon, and reach the next mission chapter **[W1]**.

**Whole match (20-60 minutes, three acts).**
- Act I, Settle (Dark Age): scout the fog, claim the nearest sites, set the food and timber base, clear the first outlaw lair **[W1]**.
- Act II, Contend (Feudal, High Middle Ages): chains and housing tiers, walls and gates, first wars over sites and villages, alliances form, a victory road is chosen.
- Act III, Decide (late High Middle Ages, Renaissance): someone starts a cathedral, The Flowering or the Moot; everyone else must stop them or outrun them. The match clock guarantees an ending.

### 1.4 How the systems lock together
Every system must create a decision in at least two others. This table is the test for any new feature: if a row cannot be written for it, it is decoration.

| This... | ...forces a decision in... | Rule that makes it so |
|---|---|---|
| Layout (adjacency) | Defence | Walls choke markets **[NOW]**; a gatehouse beside a market lifts the choke. Houses hate barracks; barracks protect houses (safety need). Compact towns defend well but burn and sicken faster. |
| Layout | War | Storage distance sets output (4.4). A raider standing beside a workplace stops it (3.10). Farms outside the wall are rich and exposed. |
| Economy | War | Soldiers cost people (2 per company) and upkeep **[NOW]**; heavy troops need Arms, which need iron, timber and a staffed smithy (4.5). Winter attrition punishes long campaigns (4.11). |
| War | Economy | Plunder **[NOW]**, captured sites (3.12), burned storehouses lose their stock, war weariness lowers loyalty and so output **[NOW]**. |
| War | Diplomacy | Reputation falls for surprise attacks and broken truces (5.6); allies are called to arms; coalitions form against a leader **[NOW]**. |
| Diplomacy | Economy | Trade deals move goods you cannot make; open gates let caravans through; patron villages supply a resource (5.7). |
| Studies | All | Exclusive pairs **[NOW]**; age boons (5.3); each age unlocks a tier of housing, a unit tier, a wall tier and a charter slot. |
| People | All | One pool of people works, fights and pays tax. Every company and every building draws from it **[NOW]**. |
| Faith and sway | Diplomacy, loyalty | Sway from monasteries and wonders pulls villages toward you and lowers a rival's loyalty at the border (5.8). |
| Seasons | War, city | Winter: farms at 25%, firewood burned, attrition outside your lands. Summer: fire risk doubles, armies march freely. |
| Vision | War, diplomacy | You cannot target what you cannot see; outriders, towers and beacons buy sight; shared maps are a diplomatic good. |
| Victory roads | Everything | Each road has a visible, physical thing rivals can attack (5.9). |

---

## 2. Screen, touch and HUD rules (they constrain everything after)

### 2.1 The 360x640 budget
| Zone | Size | Contents |
|---|---|---|
| Top bar | 360x44 | Seven resource chips **[NOW]**, horizontally scrollable when wares are shown (4.5) |
| Objective strip | 360x28 | Current objective, progress, tap to open the mission page **[W1]** |
| Map window (idle) | 360x512 | At least 80% of the screen with nothing selected |
| Banner rail | 44x188, right edge, y 344-532 | All, I, II, III (3.3). Mirrors to the left edge in left-handed mode |
| Float row | above nav | Home, speed/pause **[NOW]**, minimap button (3.14), lens button (4.12) |
| Command bar | 360x56, replaces the sheet when troops are selected | Mode, stance, formation, ability, halt, more (3.2) |
| Sheet | up to 264 high above the nav | Build, Army, Learn, Realm, building panels **[NOW]** |
| Nav | 360x56 | Build, Army, Learn, Realm, Menu **[NOW]** |

Hard rules
1. With a half sheet open the map window is never smaller than 360x248. Anything that needs more room (tech tree, diplomacy table, graphs, codex, campaign map) is a **full page** that pauses the game and has its Back button bottom-left and its primary action bottom-right.
2. Every tap target is at least 44x44 with 4 px between targets; text is at least 12 px (the QA `audit()` already checks 11.5 px).
3. Everything the player acts with sits in the lower 60% of the screen. The top bar and objective strip are for reading; tapping them only opens explanations.
4. No order needs a confirming tap. Destructive realm actions (demolish, declare war, break a deal) keep the existing tap-again-to-confirm with the 450 ms guard **[NOW]**.
5. Long-press (0.4 s, adjustable 0.3-0.8 s) replaces hover everywhere: long-press any chip, card, unit, building or word underlined in a tooltip to get its explanation. Tooltips can nest one level.
6. A drag on the map always pans. Nothing else is ever bound to a one-finger drag on the map. Pinch zooms. This is non-negotiable; it is what broke the PC port described in section 0.
7. Colour never carries meaning alone: every state also has a shape, icon or pattern.

### 2.2 Session rules
- Autosave every 30 s and on `visibilitychange`/`pagehide` **[NOW: on quit]**; reopening the page resumes in under 3 s on the same frame.
- The game pauses itself when the page is hidden. Nothing ever advances while the player is away. No notifications, no timers that run in real time.
- Pause is a first-class way to play: every order, placement and menu works while paused.

---

## 3. RTS layer

### 3.1 Selection on touch
| Gesture | Result |
|---|---|
| Tap a company **[W1]** | Select it (replaces the selection). Command bar appears. |
| Tap a selected company again | Opens its card: type, rank, health, stance, ability, upkeep. |
| Double-tap a company | Select all your companies of that type on screen. |
| Tap a banner button (3.3) | Select that banner's companies. |
| Tap the `+` toggle on the command bar, then companies | Add or remove from the selection. The toggle stays on until tapped off or the selection is cleared. |
| Tap empty ground with nothing selected | Clear / close sheets, as today. |
| Tap the selection chip's `x` | Deselect. |

There is **no drag box** (rule 2.1.6). The replacement is three things together: double-tap by type, banners, and the `All` button. Hit testing: a tap picks the nearest company within 0.9 tile, then the nearest building within 0.6 tile, then the ground; companies win ties. Below zoom 0.72 companies draw as their banner icon at a fixed 36 px so they stay tappable.

### 3.2 Commands
With a selection, a tap on the map is the order **[W1]**: ground = move, enemy company or building = attack, own tower/keep/gatehouse = garrison (3.9), own barracks = set as rally, capturable site = capture, outlaw lair = attack.

Command bar, left to right (six 56 px cells):
1. **Mode**: March / Attack-move (sticky toggle; shows a boot or a sword) **[W1 has both orders]**.
2. **Stance**: Aggressive / Defensive / Hold fire **[W1]**.
3. **Formation**: Line / Column / Wedge / Ring (3.4).
4. **Ability**: the selected type's ability (3.7); if types are mixed, a strip of up to three.
5. **Halt**.
6. **More**: Patrol (tap two points) **[W1]**, Guard (tap a building) **[W1]**, Retreat to keep, Set as banner I/II/III, Disband.

Queued orders: with the `+` toggle on, taps on the ground append waypoints (up to 4), drawn as a dotted line. This is the phone form of shift-queueing.

Feedback for every order: a ground marker at the target (green move, red attack, amber attack-move), a line from the selection for 1 s, the company's voice cue, and a 15 ms haptic tick. A refused order (unreachable, no sight) shows a red `x` at the tap and says why in a toast.

### 3.3 Banners (control groups)
- Three banners (I, II, III) plus `All`. Four is the most that fits the rail without covering the map; it is also the "about five groups" figure from the research.
- Assign: select companies, long-press a banner button (0.5 s). The button fills with the banner's composition as up to three tiny type pips and a health ring.
- Tap = select. Double-tap = select and centre the camera. A banner under attack pulses red; a banner with an idle company shows a small `z`.
- A barracks can be told "new companies join banner II" from its panel, so reinforcements arrive already grouped.
- Companies belong to at most one banner. Banners persist in the save.

### 3.4 Formations
A banner moves as one body at the speed of its slowest member when given a single order (toggle "keep together" in More; off = each at own speed). `formationSlots` **[W1]** gives each company a tile; this adds shapes:
| Formation | Layout | Effect |
|---|---|---|
| Line | Melee front, ranged one tile behind, engines two behind | Default. Ranged companies take 25% less melee damage while a friendly melee company is adjacent and nearer the enemy. |
| Column | Single file on the path | +15% speed on roads, -20% damage dealt for 3 s when attacked. For marching. |
| Wedge | Cavalry point, foot on the flanks | Charge ability damage +25%; takes +15% ranged damage. |
| Ring | Around the commander or engines | Engines and commander cannot be targeted in melee while two or more ring companies live. Cannot move faster than 0.8. |

### 3.5 Roster, roles and counters
Ten company types (four exist). Numbers for the existing four are unchanged.

| Type | Role | HP | Atk | Bld | Speed | Range | Sight | Cost | Upkeep (food/gold) | Needs |
|---|---|---|---|---|---|---|---|---|---|---|
| Spearmen **[NOW]** | Cheap line, anti-cavalry | 110 | 7 | 6 | 1.1 | 1.1 | 4 | 40 food, 20 timber | 0.10 / 0.03 | Keep |
| Archers **[NOW]** | Ranged, anti-light-foot | 75 | 9 | 5 | 1.1 | 2.4 | 4.5 | 30 food, 40 timber, 25 gold | 0.10 / 0.045 | Barracks, Fletching |
| Outriders | Scout, raider, site-taker | 80 | 6 | 3 | 2.3 | 1.1 | 6.5 | 45 food, 15 gold | 0.12 / 0.03 | Barracks |
| Men-at-arms | Armoured foot, anti-foot, wall-stormer | 165 | 11 | 9 | 1.0 | 1.1 | 4 | 50 food, 30 arms, 30 gold | 0.12 / 0.06 | Barracks, Swordsmiths (Feudal) |
| Knights **[NOW]** | Shock cavalry | 170 | 12 | 9 | 1.8 | 1.1 | 4.5 | 60 food, 50 arms, 80 gold | 0.16 / 0.09 | Barracks, Knighthood |
| Crossbowmen | Armour-piercing ranged, slow | 90 | 12 | 5 | 1.0 | 2.2 | 4.5 | 35 food, 40 timber, 25 arms, 35 gold | 0.10 / 0.06 | Barracks, Crossbow Makers (High Middle Ages) |
| Friars | Healer, sway carrier, shrine-taker | 60 | 0 | 0 | 1.2 | - | 4 | 30 food, 50 gold | 0.08 / 0.04 | Monastery (Feudal) |
| Ram | Gate and wall breaker, arrow-proof | 280 | 0 | 24 | 0.7 | 1.1 | 3 | 120 timber, 20 gold | 0.06 / 0.04 | Barracks (Feudal) |
| Trebuchet **[NOW]** | Long-range wall and tower breaker | 120 | 2 | 20 | 0.6 | 3.2 | 3 | 110 timber, 50 iron, 80 gold | 0.08 / 0.09 | Barracks, Siege Engineering |
| Bombard | Late siege, splash | 150 | 3 | 32 | 0.5 | 3.6 | 3 | 60 timber, 120 iron, 150 gold | 0.08 / 0.14 | Barracks, Master Gunners (Renaissance) |

Until wave 7 (wares) ships, read "arms" as iron at the same number.

Counter multipliers, attacker (row) against defender (column). Bold cells already exist in `COUNTER`.

| Atk \ Def | Spear | Arch | Outr | M-a-a | Knight | Xbow | Friar | Ram | Treb | Bomb |
|---|---|---|---|---|---|---|---|---|---|---|
| Spearmen | **1** | **0.8** | 1.4 | 0.7 | **1.7** | 0.9 | 1 | 1.2 | **1.6** | 1.6 |
| Archers | **1.6** | **1** | 1.1 | 0.7 | **0.7** | 1 | 1.2 | 0.3 | **1.6** | 1.6 |
| Outriders | 0.6 | 1.4 | 1 | 0.5 | 0.6 | 1.4 | 1.5 | 0.8 | 1.8 | 1.8 |
| Men-at-arms | 1.4 | 1.2 | 0.8 | 1 | 0.9 | 1.2 | 1.2 | 1.5 | 1.6 | 1.6 |
| Knights | **0.7** | **1.7** | 1.3 | 1.2 | **1** | 1.5 | 1.5 | 1.2 | **1.8** | 1.8 |
| Crossbowmen | 1.2 | 1 | 1 | 1.5 | 1.4 | 1 | 1.2 | 0.4 | 1.6 | 1.6 |
| Engines | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |

How to read it in one sentence each (this is the copy for the unit cards): spears stop horses; arrows stop spears; horses ride down arrows; mail shrugs off arrows and beats spears; bolts punch through mail; fast horses kill engines and healers; rams ignore arrows; nothing but engines breaks stone.

Company cap stays `2 + 2 x barracks` **[NOW]**, plus 1 per age from the Feudal Age, hard ceiling 14 for the player (performance and thumb budget, section 8).

### 3.6 Smithy upgrades
A Smithy (4.6) researches army upgrades while it also makes wares. One upgrade at a time per smithy; each shows on every company card as pips.

| Line | Tier 1 (Feudal) | Tier 2 (High Middle Ages) | Tier 3 (Renaissance) | Effect per tier |
|---|---|---|---|---|
| Blades (melee) | 60 iron, 40 gold, 30 s | 120 iron, 90 gold, 45 s | 200 iron, 160 gold, 60 s | +10% melee attack |
| Points (ranged) | 60 timber, 40 gold, 30 s | 120 timber, 90 gold, 45 s | 200 timber, 160 gold, 60 s | +10% ranged attack, +0.1 range at tier 3 |
| Mail (armour) | 80 iron, 40 gold, 30 s | 150 iron, 90 gold, 45 s | 240 iron, 160 gold, 60 s | -8% damage taken from companies |

One-offs (each 100 iron, 80 gold, 40 s): **Stirrups** (cavalry +10% speed, Charge cooldown -5 s), **Pavises** (ranged foot take 25% less ranged damage), **Counterweights** (trebuchets set up in 1.5 s instead of 3 s), **Iron-shod rams** (rams +30% vs gates).

Times scale with pace like studies do. Existing army studies (Militia Drill, Crusading Zeal, Levy Law) stay as they are; they are realm choices, the smithy is the war budget.

### 3.7 Active abilities
One ability per type. Each has an **auto** setting (default on for new players, off in "Veteran controls"): on auto the company uses it by the listed rule. This is the honest phone answer to ability micro: the depth exists, and the game will press the button for you if you would rather command than twitch.

| Type | Ability | Effect | Cooldown | Auto rule |
|---|---|---|---|---|
| Spearmen | Brace | 8 s: cannot move, +50% vs cavalry, cavalry Charge does no bonus | 30 s | Cavalry within 2 tiles and closing |
| Archers | Volley | One salvo at a 1.5-tile circle, x2 damage to everything in it | 25 s | Two or more enemies in the circle |
| Outriders | Torch | Sets an adjacent unfortified building alight (4.10) | 40 s | Never (player only) |
| Men-at-arms | Shield wall | 10 s: -40% ranged damage, speed x0.6 | 35 s | Under ranged fire, no melee contact |
| Knights | Charge | Dash up to 4 tiles in a line, first hit x2.5 | 30 s | Target 2-4 tiles away, not braced spears |
| Crossbowmen | Plant pavise | Toggle: immobile, +0.4 range, -30% ranged damage | 3 s to toggle | When holding or garrisoned |
| Friars | Blessing | Heal 25% of max HP to companies within 2 tiles | 60 s | Two or more allies under 60% |
| Trebuchet | Fire pots | Next 3 shots start fires where they land | 60 s | Never |
| Bombard | Breach shot | One shot x2 vs walls and gates | 45 s | Target is a wall or gate |
| Ram | (passive) Roofed | Takes 30% damage from arrows and tower fire | - | - |

### 3.8 Veterancy
- XP = damage dealt to companies and camps, plus 0.5 x damage dealt to buildings.
- Ranks: Seasoned at 100 XP (+10% HP and attack), Veteran at 250 (+20%), Elite at 500 (+30%, ability cooldowns -20%). Shown as 1-3 chevrons over the health bar and on the banner pip.
- A company heals 2 HP/s inside your lands when out of combat for 6 s, 5 HP/s beside your keep or a barracks, 0 outside your lands (Friars excepted). Healing keeps rank.
- A destroyed company's rank is gone. This is the point: it makes "pull them back" a real decision and makes the Defensive stance's auto-retreat **[W1]** valuable.
- The Tourney decision card **[NOW]** additionally grants 60 XP to every company.

### 3.9 The Marshal (commander unit)
One per realm, free, arrives with the first barracks. Represented as a mounted figure with the realm's banner.

| Stat | Value |
|---|---|
| HP 420, attack 14, speed 1.6, range 1.1, sight 5 | Counts as cavalry for counters; does not count against the company cap |
| Aura | Companies within 2.5 tiles: +15% attack, +10% speed, and they do not lose formation bonuses when hit |
| Rally (ability, 60 s) | Companies within 3 tiles heal 15% and gain +25% speed for 8 s |
| House ability (60-90 s) | One per house, see 5.1 |
| Levels | 1-5 from XP earned by companies inside the aura (200, 500, 900, 1,400). Each level: +8% HP and attack, +0.1 aura radius; level 3 unlocks a second passive chosen from two |
| Falling | The Marshal is carried home, not killed: returns at the keep after 75 s + 15 s per level. While away, loyalty -6 and no aura. The slayer's realm gains 40 prestige. |

Level 3 passives (choose one, permanent for the match): **Quartermaster** (companies in the aura cost no food upkeep), **Engineer** (engines in the aura set up and fire 20% faster), **Warden** (aura also applies to towers and gatehouses within it), **Reaver** (plunder from buildings razed in the aura +100%).

The Marshal is the reason to be on the field: the aura makes "where is my commander" a constant question, and the respawn makes losing them a setback rather than a restart.

### 3.10 Garrisons, walls and gates
**Walls.** Two tiers. Drawn as a line: tap Wall in Build, tap a start tile, tap an end tile; the game previews the route (straight or one bend, avoiding occupied tiles), shows the total cost and segment count, and one Confirm builds the lot as a job queue. Tap a preview segment to toggle a **gatehouse** there. This replaces dragging tile by tile, which fights with panning.

| Piece | Cost | HP | Notes |
|---|---|---|---|
| Palisade (Dark Age) | 12 timber | 220 | Burns (4.10). Not fortified: all troops do full damage. Upgrades in place to stone for 20 stone. |
| Stone wall **[NOW]** | 20 stone (+3% per wall owned) | 520 (832 with Stone Fortification) | Fortified: non-engines do 28% **[NOW]**. |
| Gatehouse | 60 stone, 40 timber | 700 (1,120) | Own and allied troops and villagers pass. Shuts by itself when an enemy is within 3 tiles; can be locked open or shut. Holds 1 company. Counts as a road. Lifts the market choke of walls adjacent to it. |
| Watchtower **[NOW]** | 45 stone, 30 timber | 480 | Shoots within 3 tiles. Holds 1 company. |
| Keep **[NOW]** | - | 3,200 | Holds 3 companies. |

**Garrison.** Tap a tower, gatehouse or keep with a selection to enter. Inside: the company cannot be hurt; ranged companies shoot from it with +0.6 range and +25% damage; melee companies add 3 damage/s to the building's own fire; each garrisoned company repairs the building 2 HP/s out of combat. When the building falls the companies come out at half their current HP. Tap the building, then Sally, to leave. Villagers within 4 tiles of a keep or gatehouse shelter inside when an enemy is within 3 tiles of their workplace (their workplace stops; they survive).

**Raiding (the reason walls matter).** An enemy company within 1.5 tiles of an unfortified workplace **harries** it: output stops and its villagers run home. A harried storehouse or granary loses 2% of its stock per second to the raider. This is how raids hurt without the player having to watch villagers die.

### 3.11 Siege
- Order of answers: palisade <- anything, fire; gate <- ram; stone wall and tower <- trebuchet; everything, faster, late <- bombard.
- Trebuchets and bombards have a minimum range of 1.5 tiles and take 3 s to set up after moving.
- **Investment (starving a town).** While enemy companies stand within 2 tiles of every gatehouse of a walled town (or of the keep if there are no walls) for 30 s, the town is "invested": caravans and trade deals stop, markets earn 50%, no patron-village goods arrive. A banner at the top of the screen says so to both sides. Breaking one gate free lifts it.
- Keep rules stay as measured in `DESIGN.md` (levy at 60%, loot on capture). Add: a realm whose keep falls below 30% HP may **yield** (5.6) instead of being destroyed, if the attacker accepts.
- The existing rule that an assault forms up outside bowshot until its trebuchets arrive **[NOW]** stays for the AI and becomes the "Muster here" order for the player (More -> Muster: selected companies wait at a point until all have arrived, then the next queued order starts).

### 3.12 Scouting and vision
Three states per tile: **unknown** (parchment fog **[NOW]**), **remembered** (terrain and last-seen buildings shown dimmed; no companies), **watched** (inside sight of something of yours or an ally's).
- Sight: company value in 3.5; keep 5; tower 6; gatehouse 4; other buildings 2; beacon site 8. Standing on a hill +1. Forest tiles block sight beyond the first forest tile.
- **Ambush.** A company standing still in forest is hidden unless an enemy is adjacent or an Outrider is within 3 tiles. Its first attack from hiding does x1.5.
- You may only target what is watched. Buildings in remembered tiles can be attacked (the company marches there and engages what it finds).
- Rival victory projects (cathedral, Moot, wonders) are always announced **[NOW for cathedral]**, but their location is only shown if remembered or watched. Finding it is a scouting job.
- The `scout` order **[NOW]** stays as "explore on your own"; Outriders do it 2x faster and never auto-engage.

### 3.13 Outlaw lairs and capturable sites
Lairs and ruins exist **[W1]** (`Camp` kind `camp` | `ruin`). This adds **sites**: neutral map features that pay whoever holds them.

| Site | Per map (S/M/L) | Holding it gives | Notes |
|---|---|---|---|
| Old Mill | 1/1/2 | +0.5 food | Counts as a Mill for one Bakery (4.5) |
| Toll Bridge (on a ford) | 1/2/2 | +0.25 gold; watched radius 4; your caravans +20% | Enemy companies crossing are announced |
| Lost Seam | 1/1/1 | +0.2 iron | |
| Standing Stones | 0/1/1 | +0.25 learning, +3 loyalty | Friars capture it in half the time |
| Beacon Hill | 1/1/2 | Sight 8 | |
| Ruined Abbey | 0/0/1 | A relic: carry it (any company, speed x0.8) to a monastery for +10% learning and +2 sway; can be stolen back by razing that monastery | |

Capture: a company stands within 1 tile for 12 s with no enemy company within 2 tiles (Outriders 8 s). A flag in your colour rises. Sites are held without a garrison until someone else captures them. Each site held: +15 prestige. Sites are placed by the map generator at least 6 tiles from any keep and biased toward the midpoints between realms, so they are what the first wars are about.

### 3.14 Minimap
- A 44 px button in the float row, bottom-left, showing a tiny live map. Tap to expand to 112x112 anchored bottom-left above the nav; tap the map to jump the camera; tap outside or the button to collapse. It auto-collapses when a sheet opens.
- Shows: terrain in 4 flat colours, fog, realms' buildings as coloured dots, your companies as bright dots, watched enemy companies, sites, lairs, villages, the camera rectangle, and alert pings.
- Rendered to an offscreen canvas at 2 px per tile, redrawn at most twice a second.
- Honest trade-off: a permanent minimap would cost 9% of the map window on this screen. Collapsed-by-default plus alert chips (3.15) gives the same awareness for 1%.

### 3.15 Alerts, readability and feedback
**Alert chips.** Up to three stacked at the left edge below the objective strip (each 44x32): attack on a building, banner in combat, idle banner, calamity warning, deal offered, victory project started. Tap = camera jumps there and selects the relevant thing; swipe a chip left = dismiss. Each has its own sound. When more than three are live, the oldest non-combat chip collapses into a `+n`.

**Auto-slow.** If the game is at 2x and a fight starts involving the player, speed drops to 1x and the speed button flashes. Optional "pause on attack" in settings.

**Reading a fight at a glance.**
- Health bar over every company in combat or selected; rank chevrons; a type glyph (spear, bow, horse, shield, bolt, cross, ram, sling, gun) inside a shape that encodes the class (circle foot, diamond horse, square engine).
- When your selection is told to attack, a matchup marker appears over the target: green up-chevron (you counter it, multiplier >= 1.3), grey dash, red down-chevron (it counters you, <= 0.8). The same marker appears over enemies near your selection while it is selected.
- Floating damage is not shown per hit (unreadable on a phone). Instead: hit flashes, `fx_arrows`/`fx_dust`/`fx_spark` **[NOW]**, a shrinking health bar, and a short camera-space banner for decisive moments ("Knights broken", "Gate down", "Marshal has fallen").
- Range rings for the selected ranged company and for towers when placing or selecting them.
- **Battle report.** When a fight involving the player ends (no combat for 8 s), a one-line toast: "Skirmish at the ford: you lost 1, they lost 2. Archers earned Seasoned." Tap for the full card (losses by type, damage by type, the counter that decided it, XP).

---

## 4. City layer

### 4.1 Principle
The town is a machine the player can see working. Rates stay aggregate (cheap, deterministic, balance-testable), and the villagers on screen are a truthful picture of those rates, not a separate simulation. Depth comes from where things are, not from how many things there are to click.

### 4.2 Villagers with visible jobs
- Each person in `pop` exists as a record: home (a house), job (a building or "idle" or "soldier"), name (generated), and a mood face derived from the house's needs (4.7).
- Drawn villagers: one per filled job plus haulers, up to the sprite budget (section 8). They walk home -> workplace -> nearest storage -> workplace on the road network, carrying an icon of what they made. Walk time equals the haul time used in the rate formula (4.4), so what the player sees is why the number is what it is.
- Tap a villager: a small card with name, home, job and what they are missing. Tap the job to jump to the building.
- **Work priorities, not job assignment.** Realm sheet -> People: five rows (Food, Timber & Stone, Iron & Crafts, Faith & Learning, Trade), each High / Normal / Low. When there are fewer people than jobs, High rows fill to 100% first, then Normal, then Low. Today staffing is one shared percentage **[NOW]**; this makes a labour shortage a choice. Any single building can also be paused (its workers go elsewhere).
- Idle people show as a number on the People chip; long-press explains what would employ them.
- Soldiers are people: disbanding a company returns 2 people.

### 4.3 Roads
Honest trade-off: free-hand road drawing is one of the genre's pleasures on a mouse and one of its worst chores under a thumb, and one-finger drag must stay pan. Replacement:
- **Paths wear in by themselves.** Tiles that villagers walk gain wear; at a threshold they show as a dirt path (`tex_dirt` **[NOW]**). Paths are cosmetic plus +10% walk speed.
- **Paving is the decision.** Build -> Road: tap a start, tap an end; the game routes along existing paths, previews it, shows the cost (3 stone per tile, 1 timber per tile for a plank road in the Dark Age), Confirm. Paved road: villagers and companies +35% speed, path distance counts each tile as 0.6.
- Roads cannot be built outside your lands. Enemy companies use your roads too.
- A market counts cottages within 1 tile **[NOW]** plus, with roads, houses within 3 road tiles at half value. This rewards a high street without forcing one.

### 4.4 Storage and hauling
- Stores: Keep (400 each of timber, stone, iron; 250 food **[NOW]**; 150 of each ware), Granary (+250 food **[NOW]**), **Storehouse** (+300 each raw, +150 each ware; 50 timber, 30 stone; Dark Age).
- Caps are new for timber, stone and iron. At the cap production of that good pauses and its workers idle (they show standing about, with a full-crate icon over the building). This closes the "stone piles up" soft spot noted in `DESIGN.md`.
- **Haul efficiency.** Each producing building's output is multiplied by `clamp(1 - 0.04 x max(0, d - 4), 0.6, 1)` where `d` is the path distance in tiles to the nearest store that accepts its good (roads count 0.6). Four tiles are free; a camp 14 tiles from a store runs at 60%. Shown in the building panel as "Haul: 6 tiles, 92%".
- A razed storehouse or granary loses the stock it held (its share of the total), half of it to the attacker.

### 4.5 Production chains and wares
Raw goods stay as they are (food, timber, stone, iron, gold). Five **wares** are added, with two intermediates. Chains are at most three steps; the research is clear that long chains where one slip collapses everything are what players resent.

| Chain | Steps | Rates per staffed building | What it is for |
|---|---|---|---|
| Bread | Farm -> grain; **Mill** 0.8 grain -> 0.8 flour; **Bakery** 0.5 flour + 0.05 timber -> 0.9 bread | Mill 2 workers, Bakery 2 | People eat bread first, then grain, 1:1. A full chain makes each farm worth 1.8x. Needed for tier 3 houses. |
| Ale | **Brewery** 0.12 grain -> 0.06 ale (+25% beside water) | 2 workers | Tier 2+ houses drink 0.004 each; alehouses serve it; +25 XP festival option. |
| Cloth | **Sheepfold** -> 0.10 wool (+0.02 per open grass tile adjacent, max 5); **Weaver** 0.12 wool -> 0.06 cloth | 1 and 2 workers | Tier 3 houses use 0.003 each; sells well by caravan. |
| Tools | **Smithy** (Tools mode) 0.1 iron + 0.1 timber -> 0.1 tools | 2 workers | Any production building at level 2+ uses 0.01 and gets +25% while supplied. |
| Arms | **Smithy** (Arms mode) 0.3 iron + 0.1 timber -> 0.25 arms | 2 workers | Men-at-arms, knights, crossbowmen cost arms instead of iron. |

- "Food" on the top bar is bread + grain. Flour and wool are never shown on the top bar; they appear in the Ledger (4.13) and on the building panels.
- The top bar gains a second page: swipe the chip row left for Ale, Cloth, Tools, Arms, Sway. A dot under the row shows which page. Any ware below 20 while something wants it turns its chip amber and adds an alert chip once.
- A missing input never zeroes a chain: the building works at the rate its input arrives, and its panel says "Waiting for flour (60%)".
- The Smithy's mode switch is deliberate friction: tools make the town richer, arms make it dangerous, and one smithy cannot do both at once. Switching takes 10 s.
- Sell and buy: a Market lets the player sell any ware or raw good for gold at a posted price that falls 4% per lot sold and recovers over 60 s, and buy at 2.2x the sell price. One lot = 25. This is the pressure valve for a lopsided map and a gold sink.

### 4.6 Buildings: full list
Existing 15 **[NOW]** plus 16. The Build sheet gains category tabs (a row of seven 44 px icons above the cards): Homes, Food, Works, Crafts, Services, Defence, Great works.

| Building | Tab | Cost | Workers | Age / study | What it does, adjacency |
|---|---|---|---|---|---|
| Storehouse | Works | 50 timber, 30 stone | 0 | Dark | Storage (4.4) |
| Well | Services | 30 stone | 0 | Dark | Water within 4; fights fire within 4 |
| Chapel | Services | 40 timber, 30 stone | 1 | Dark | Faith within 5; +0.5 sway. Monastery gives faith within 4, Cathedral within 8 |
| Alehouse | Services | 60 timber, 20 stone | 1 | Feudal | Ale within 5 while ale is in store; +2 loyalty each (max 3) |
| Watch post | Services | 40 timber | 1 | Dark | Safety within 5; sees 4. Towers give safety within 5, barracks within 4 |
| Infirmary **[NOW]** | Services | as now | 1 | Feudal, Herbalism | Health within 6; halves plague **[NOW]** |
| Mill | Food | 60 timber, 30 stone | 2 | Feudal, Milling | Wants 2+ farms within 2 (+10% each, max 3); on a hill or beside water +20% |
| Bakery | Food | 50 timber, 40 stone | 2 | Feudal, Milling | Fire risk x2; houses within 1 gain +3 desirability |
| Brewery | Crafts | 60 timber, 30 stone | 2 | Feudal, Brewing | Beside water +25% |
| Sheepfold | Food | 30 timber | 1 | Dark | Open grass around it; hates forest |
| Weaver | Crafts | 60 timber, 30 stone | 2 | Feudal, Weaving | Next to houses +10% each (max 2) |
| Smithy | Crafts | 60 timber, 60 stone | 2 | Feudal, Iron Working | Tools or Arms; army upgrades (3.6). Noisy like a mine |
| Palisade | Defence | 12 timber | 0 | Dark | 3.10 |
| Gatehouse | Defence | 60 stone, 40 timber | 0 | Dark, Masonry | 3.10 |
| Road | Works | 3 stone or 1 timber per tile | 0 | Dark | 4.3 |
| Wonders (five) | Great works | 5.4 | 0 | various | 5.4 |

Each house has one unique building (5.1).

### 4.7 Housing tiers and needs
Houses evolve by themselves; the player never taps "upgrade house". This is the genre's most-loved loop and it suits a phone because the reward arrives without an input.

| Tier | Art | People | Tax | Needs (all of) | Uses |
|---|---|---|---|---|---|
| 1 Cottage | `cottage_0`, `cottage_1` **[NOW]** | 6 | x1 | Food | - |
| 2 Townhouse (Feudal) | `cottage_2` **[NOW]** | 8 | x1.6 | Tier 1 + water + faith + ale + desirability >= 0 | 0.004 ale |
| 3 Burgher house (High Middle Ages) | `cottage_3` **[NOW]** | 10 | x2.4, +0.05 learning | Tier 2 + safety + health + cloth + bread is at least half the food in store + desirability >= 6 | + 0.003 cloth |

- **Desirability** is today's cottage adjacency score **[NOW]** (market +6, bells and books +6, mine or quarry -8, barracks -4) plus: bakery +3, well +2, road +2, smithy -6, palisade or wall 0, fire-damaged neighbour -4, wonder within 4 tiles +6. So the existing layout puzzle becomes the gate to the top tier rather than being replaced.
- A house whose needs for the next tier are all met for 30 s evolves (a 2 s build puff, a chime, a floating "+2 people"). A house missing a need of its current tier for 45 s shows a pulsing icon of the missing need; at 90 s it devolves. Devolving displaces people (they leave if there is no room).
- Age no longer changes how cottages look; tier does. Other buildings' age looks are re-used as upgrade levels (4.9).
- Loyalty: the "Where the cottages stand" line **[NOW]** becomes "How your people live": the average over houses of (+4 per tier above 1, -5 per unmet need of the current tier), clamped to -10..+12 as today.
- People move in to the highest tier with room first.

### 4.8 Service coverage
Coverage is a radius from a service building, not wandering walkers (walkers that turn the wrong way are the best-known frustration of the classic form, and they cost pathfinding). A house is covered if it is within the radius by Chebyshev distance. The lens (4.12) paints it. Water: Well 4, river tile 1. Faith: Chapel 5, Monastery 4, Cathedral 8. Ale: Alehouse 5 with ale in store. Safety: Watch post 5, Watchtower 5, Barracks 4, garrisoned Gatehouse 4, Keep 5. Health: Infirmary 6.

Each service building serves at most 8 houses (Cathedral 30); beyond that the farthest houses are uncovered. This stops one chapel serving a city.

### 4.9 Building upgrades
Every production building (farm, lumber camp, quarry, mine, market, monastery, mill, bakery, brewery, weaver, smithy, sheepfold) has three levels. This is the direct answer to "upgrades do not feel like they do anything".

| Level | Art | Cost | Time | Effect |
|---|---|---|---|---|
| 1 | base / `_e1` **[NOW]** | - | - | - |
| 2 (Feudal) | `_late` **[NOW]** | 80% of base cost + 30 stone | 12 s | +35% output, +1 job, uses tools |
| 3 (High Middle Ages) | `_e3` **[NOW]** | 150% of base cost + 60 stone + 40 gold | 20 s | +35% again (x1.82 total), +1 job |

- Barracks: level 2 trains 25% faster and adds 1 company cap; level 3 lets two companies train at once. Watchtower: level 2 range 3.5, level 3 holds 2 companies. Storehouse and granary: +50% capacity per level. Infirmary, chapel, alehouse, well: +2 radius at level 2.
- The building panel shows the upgrade as a before/after line in the building's own numbers: "Farm: 54 -> 73 food a minute, 2 -> 3 workers". When it completes: scaffold comes down, the sprite swaps, `fx_spark` and a floating "+19/min" rise from it, the villagers resume. An up-arrow badge sits on any building that can be upgraded and afforded (can be switched off).
- Buildings can be **moved** once for 25% of their cost within your lands (a phone kindness: mis-taps happen).

### 4.10 Fire and disease
**Fire.** Each timber building (cottages, tier 2 houses, lumber camps, farms, palisades, bakeries x2, breweries, storehouses, sheepfolds) has a 0.3% chance per minute to catch fire, x2 in summer, x0 in rain events. Enemy Torch and Fire pots start fires. A burning building loses 6 HP/s and stops working. Every 10 s it has a 25% chance to spread to each adjacent timber building. A well within 4 puts it out in 8 s and stops spread; with no well it burns until destroyed or until the player taps it and chooses **Bucket chain** (pulls 4 workers from the nearest jobs for 15 s, then it is out). Stone buildings and tier 3 houses do not catch. Replaces the `fire` decision card's abstract loss with something the player can see and answer.

**Disease.** Replaces the flat plague calamity with an outbreak the layout shapes. When plague arrives (announced 25 s ahead as today **[NOW]**), it seeds in 1-3 houses, preferring houses without water. A sick house: its people do not work, and one person dies every 20 s. Every 15 s each sick house infects each house within 2 tiles with 35% chance, or 8% if the target has health coverage. A house recovers after 40 s, or 20 s with health coverage. The player can **Quarantine** (edict-like toggle, Realm sheet): gates shut to trade, markets -50%, spread chance x0.3. Dense, pretty towns are rich and fragile; that is the trade.

### 4.11 Seasons
A year is 240 s x pace/1.5 (4 minutes at Standard). The season shows as a small sun/leaf/snow dial on the objective strip, with the next season's warning 15 s ahead.
| Season | Effect |
|---|---|
| Spring | Farms x1.0; population grows 20% faster |
| Summer | Farms x1.2; fire risk x2; companies +5% speed |
| Autumn | Farms x1.5 (harvest); caravans carry +25% |
| Winter | Farms x0.25; each house burns 0.01 timber; companies outside their own or allied lands lose 1 HP/s and heal nothing; rivers stay passable only at fords as now |

The "hard winter" calamity **[NOW]** becomes a severe winter (farms x0, firewood x2) that the granary softens as it does today. Skirmish setup can turn seasons off.

Rendering note: the ground is chunk-cached, so seasons must not repaint chunks. Season look = one full-screen colour multiply layer plus a handful of snow/leaf decor sprites drawn above the ground, cross-faded over 3 s.

### 4.12 Lenses (data overlays)
One **Lens** button in the float row opens a row of 44 px chips above the nav; tap one to wash the map with it; tap again to clear. Each lens also draws a pattern (dots, hatching, crosses) so it works without colour.
| Lens | Shows |
|---|---|
| Yield | Each producer's adjacency score and haul % (the placement numbers **[NOW]**, on demand for built buildings) |
| Water, Faith, Ale, Safety, Health | Coverage radius and uncovered houses |
| Homes | Desirability per tile, house tier, the missing need icon |
| Fire & plague | Risk per building, well cover, sick houses |
| Lands & sight | Territory borders, watched area, tower and keep ranges |
| Sway | Whose sway leads on each tile (5.8) |
| Roads | Road network, wear, haul routes of the selected building |

Placing a service building turns its lens on automatically for the duration of placement.

### 4.13 Statistics and graphs
A full page (Realm -> Ledger), three tabs:
- **Ledger**: every good with stock, cap, made, used, net, and "runs out in 2:10" where negative. Tap a row for the existing breakdown **[NOW]**.
- **Graphs**: one line chart at a time, 360 wide, 180 high, with a row of chips to choose the series: people, food, gold, learning, army strength, prestige, loyalty. Sampled every 15 s into a 240-point ring per realm (one hour). Rival lines appear only for realms you have an envoy or pact with, or that you are watching; otherwise the last known value with a "?".
- **People**: jobs by sector, idle, houses by tier, unmet needs ranked by how many houses they hold back, each with a "show me" button that opens the right lens.

The end-of-match Chronicle **[NOW]** gains the graphs and a timeline of key events.

---

## 5. Civilization layer

### 5.1 Houses (playable factions)
Four at ship. Each has a passive, a unique company (replaces a standard one), a unique building, a Marshal ability, a weakness, and a look (keep set, banner, trim colour on units, portrait). The three rival courts that exist today become playable; a fourth is new.

| House | Passive | Unique company | Unique building | Marshal ability | Weakness |
|---|---|---|---|---|---|
| **Highmere** (river crown, blue; the default) | Farms +15%; houses evolve in 20 s instead of 30 | **Hearth Knights** (knights: heal out of combat anywhere, -10% speed) | **Chapter house**: a monastery that also counts as a school and trains Friars at half cost | Royal Standard: 10 s, companies in aura cannot drop below 1 HP | Companies cost +10% gold |
| **Wolfmark** (northern jarls, red) | Spearmen and men-at-arms -20% cost; plunder x2; no winter attrition | **Huscarls** (men-at-arms: +20% HP, speed 1.2, no arms cost, 20 iron instead) | **Mead hall**: alehouse that also adds 1 company cap and heals companies within 2 | War cry: enemy companies within 3 tiles deal -25% for 8 s | Learning -15%; markets -10% |
| **Staghold** (forest duchy, green) | Lumber camps +20%; buildings claim land 3 tiles out instead of 2; companies hide in forest while moving | **Foresters** (archers: range 2.8, x1.5 from ambush, 60 HP) | **Hunting lodge**: makes food from forest tiles around it (0.08 each, max 6), no farm soil needed | Horn of the wood: all companies in aura become hidden for 6 s | Stone buildings cost +15%; knights +20% cost |
| **Port Aurel** (merchant republic, purple) | Markets +20%; trade deals +1 slot; may hire a company instantly for 2.5x cost in gold only | **Condotta** (crossbowmen: pavise always up, no arms cost, 60 gold instead) | **Counting house**: gold in store earns 1% a minute up to +0.6/s; unlocks buying at 1.8x | Purse: bribe an enemy company under 50% HP in aura to stand down for 15 s (40 gold) | Company cap -1; loyalty -4 while at war |

AI personalities map to houses by default (warlord -> Wolfmark, expansionist -> Staghold, merchant -> Port Aurel) but skirmish setup can mix them. Two more houses are designed and held back (section 11): a hill-mason house and a horse-lord house.

### 5.2 Studies: the whole tree, visible
- A full page, opened from Learn -> "See the whole tree". Vertical scroll through four age bands (the natural portrait direction), three columns: **Hearth** (economy and town), **Crown** (law, faith, trade, learning), **Sword** (war). Lines join prerequisites. Exclusive pairs are drawn side by side with a split-shield between them; taking one greys the other with "Forbidden by ...".
- Each node: 64x64 icon, name, cost, and a one-line "unlocks" with the icons of the buildings or companies it opens. States: mastered (gold frame), available, locked (with the reason), forbidden.
- Tap a node for its page; "Study" starts it; "Queue" appends it (up to 3 queued, shown as 1-2-3 badges). Queued studies whose prerequisites are also queued are allowed.
- A filter chip row: All / unlocks buildings / unlocks troops / needed for my road (uses the mission road **[W1]**).
- The in-sheet Learn list **[NOW]** stays as the quick picker.

Tree growth from 27 to 44 studies. New ones (cost before pace; column):
| Age | New studies |
|---|---|
| Dark | Carpentry (40, H: palisades, plank roads, storehouse +100), Shepherding (40, H: sheepfold +25%), Watchmen (40, S: watch post, +1 sight for buildings), Horse Breeding (45, S: outriders +15% speed, cost -10 food) |
| Feudal | Milling (100, H: mill, bakery), Brewing (90, H: brewery, alehouse), Weaving (100, H: weaver), Swordsmiths (110, S: men-at-arms; needs Iron Working), Paved Roads (90, H: stone roads), Heraldry (100, C: second charter slot effects +, envoys; needed for alliances), Chivalric Orders *or* Free Companies (120, S, exclusive: veterancy XP +30% *or* hire mercenaries anywhere for gold) |
| High Middle Ages | Crossbow Makers (320, S), Guild Halls (340, H: level 3 workshops, tools use -25%), Hospitallers (320, C: infirmary radius +2, friars heal +50%), Canon Law *or* Common Law (340, C, exclusive: sway +30% *or* loyalty +6 and riots never burn buildings), Concentric Walls (340, S: gatehouses +40% HP, garrison fire +25%; needs Stone Fortification) |
| Renaissance | Master Gunners **[NOW]** now also unlocks bombards; Standing Army (800, S: +2 company cap, upkeep +20%), Cartography (600, C: whole map remembered, sites and villages revealed) |

### 5.3 Ages and age boons
Four ages stay **[NOW]**. On entering an age the player picks **one of two boons** (a full-width card with two illustrated halves; the game pauses). Rivals pick too, and the Realm sheet shows what they chose.
| Entering | Boon A | Boon B |
|---|---|---|
| Feudal | **Town charter**: a free market, +1 trade deal slot | **Marcher oath**: a free barracks and two spearmen companies at Seasoned |
| High Middle Ages | **Guild privileges**: all workshops +15%, one free level 2 upgrade | **Castellans**: keep +800 HP, a free gatehouse and tower |
| Renaissance | **Patronage**: Renaissance studies need no patron gold | **Condottieri**: three Veteran companies of your choice arrive at once, upkeep x1.5 for them |

The existing "three studies before you may advance" rule **[NOW]** stays. Each age also raises: housing tier cap, upgrade level cap, charter slots (5.5), company cap (+1), caravan size **[NOW]**.

### 5.4 Wonders
The Great Cathedral **[NOW]** remains the victory wonder. Five more, each **one in the world**: the first realm to finish it has it; a rival's unfinished one refunds 50%. Two stages each (lay, then fund, like the cathedral's stages). All show on the minimap and are announced when begun, as the cathedral is.

| Wonder | Age | Total cost | Effect | Prestige |
|---|---|---|---|---|
| Great Fair | Feudal | 300 timber, 200 stone, 250 gold | Markets within 6 tiles +50%; caravans x1.5; +1 trade deal slot | 60 |
| Tourney Field | Feudal | 250 timber, 150 stone, 200 gold | New companies start Seasoned; Tourney card costs nothing | 60 |
| Stone Bridge (on a ford) | High Middle Ages | 500 stone, 150 timber, 200 gold | A second crossing you own: toll +0.4 gold, enemies cannot cross while its gatehouse stands | 70 |
| Great Library | High Middle Ages | 300 stone, 250 timber, 350 gold | Learning +20%; study queue length 5; rival studies visible | 70 |
| Hospital of the Poor | High Middle Ages | 350 stone, 200 timber, 300 gold | Health everywhere in your lands; plague cannot kill; loyalty +5 | 70 |

Wonders must stand at least 3 tiles from the keep (the cathedral's 4-tile rule in a lighter form), so each one is a thing to defend.

### 5.5 Edicts and charters
- **Edicts** **[NOW]**: one realm-wide stance at a time, two-minute cooldown. Add two: **Quarantine** (4.10) and **Open Gates** (caravans +30%, gatehouses do not shut by themselves).
- **Charters** (new, the slow lever): standing laws slotted into the realm. Slots: 1 in the Dark Age, 2 Feudal, 3 High Middle Ages, 4 Renaissance. Changing a charter costs 50 gold x age number and locks that slot for 180 s. Charters are unlocked by studies and by wonders, and come in the tree's three colours; no more than two of one colour may be slotted.

| Charter | Colour | Effect | Unlocked by |
|---|---|---|---|
| Common Fields | Hearth | Farms within 2 of another farm +10% | Crop Rotation |
| Forest Law | Hearth | Lumber +15%; houses -1 desirability beside forest | Forestry |
| Staple Right | Hearth | Sell prices +20% | Guilds |
| Guild Monopoly | Hearth | Wares +20%; tool use +25% | Guild Halls |
| Tithes | Crown | Each chapel and monastery +0.08 gold; loyalty -3 | Scriptoria |
| Sanctuary | Crown | Plague and fire cost no loyalty; sway +20% | Herbalism |
| Free Towns | Crown | Tier 2+ houses +10% tax; company cap -1 | Folk Moots |
| Royal Roads | Crown | Roads cost half; caravans +20% speed | Paved Roads |
| Muster Rolls | Sword | Companies train 25% faster | Militia Drill |
| Castle Guard | Sword | Garrisoned companies cost no upkeep | Masonry |
| Scutage | Sword | Company gold upkeep -30%; XP gain -25% | Levy Law |
| Marcher Lords | Sword | Captured sites give double; site capture 30% faster | Watchmen |

Edicts answer "what is happening this minute"; charters answer "what kind of realm is this". Both live on the Realm sheet; charters open a full page with the slots as four large sockets at the bottom and the cards in a scroll above.

### 5.6 Diplomacy
One full page per rival (Realm -> tap a ruler), with the ruler's portrait **[NOW]**, their mood, and three blocks: **Standing**, **Deals**, **Talk**.

**Standing.**
- *Opinion* (-100..+100) of you, shown as a bar with every modifier listed in words and numbers (long-press any line): shared border +/-, trade pact +15 **[NOW]**, gifts, you razed their buildings, you hold a site they want, same enemy +20, you are winning -10 to -40, broken promise, house likes and dislikes (Wolfmark respects strength: +10 if your army is larger; Port Aurel dislikes war with anyone: -10 per war you are in; Staghold dislikes neighbours whose land touches theirs: -15).
- *Honour* (0-100, starts at 70) is yours across all courts. It moves on: attacking without a declared war or inside a truce -30; breaking an alliance -40; breaking a trade deal early -10; ignoring an ally's call -15; keeping a deal to its end +3; answering a call +10; freeing a yielded realm +10; seizing a village -15. Below 40, rivals refuse alliances and demand 50% more in any deal. Above 85, deals are 15% cheaper. Honour recovers +1 per minute toward 70.

**States** between two realms: War, Truce (timed, from peace or tribute **[NOW]**), Peace, Trade pact **[NOW]**, Defensive pact (called if either is attacked; needs Heraldry), Alliance (shared sight, open gates, called to all wars, cannot be signed with a realm at war with your ally; needs Heraldry and opinion >= 50), Overlord/Vassal.

**Deals.** A two-column table, "I give" / "I get", built from chips: a lump of any good, a rate of any good for 5 minutes (a trade deal; slots: 1 + age boons and wonders), gold, shared map, open gates, join my war against X, make peace with X, end your pact with X, a site, tribute. Below it a single **acceptance bar** with a number: "They need +14 more" or "They accept". It updates as chips are added. The AI's reasons are listed ("wants iron", "does not trust you", "fears Wolfmark"). No hidden dice: if the bar says yes, they say yes.

**Demands.** The player can demand tribute, as rivals already do **[NOW]**: the AI pays if `your strength > 1.6 x theirs within reach` or they are at war elsewhere; each paid demand costs -15 opinion and they remember (the escalation rule in `DESIGN.md` applies in both directions).

**Yield and vassalage.** A realm whose keep is under 30% HP, or which is offered it in a deal at opinion-irrelevant overwhelming strength (3x), may yield: it becomes a vassal (pays 20% of its gold income, joins your wars, keeps playing, cannot win). A vassal breaks free if your strength falls below theirs or your honour below 30. Vassals count as taken keeps for the Sword road at half prestige. This gives conquest an ending that is not always a three-minute keep siege.

**Betrayal.** Only one realm wins. When any ally reaches 75% on any victory road, the alliance gets an "ambition" modifier of -40 opinion per minute elapsed after that point, and the AI will break it and say so in character. The player can do the same, at the honour cost above. The betrayed realm gets a 60 s "Treachery!" bonus: +20% attack against the traitor.

**Talk.** Short in-character lines for every transition (existing portrait variants `_war`, `_pact` **[NOW]**; add `_ally`, `_yield`).

### 5.7 Villages (minor powers)
Neutral hamlets on the map: 2 on small, 3 medium, 4 large. Each is a 3-tile cluster with a small hall (800 HP, shoots like a tower), two cottages and its trait building.
| Village | Patron gets | Likes |
|---|---|---|
| Miners' Steading | +0.25 iron, +0.15 stone | Gifts of food |
| Abbey Cell | +0.3 learning, +1 sway | Friars visiting; a relic |
| Horse Fair | Outriders and knights -25% cost; +10% cavalry speed | Clearing lairs |
| Weavers' Row | +0.05 cloth; sell prices +10% | Gifts of gold; open trade |
| Charcoal Burners | +0.3 timber; smithies +20% | Protection (a company within 3 when raided) |

**Favour** per realm, 0-100. Raise it: gift 50 gold or 60 of a liked good (+10, 60 s cooldown per village), complete its request (one at a time, from a small pool: clear the nearest lair, deliver 80 timber, escort its caravan, drive off a raid; +25), keep a company within 3 tiles when outlaws or enemies attack it (+15), pave a road to it (+10), your sway leads on its tile (+2 a minute). Lower it: marching an army through at war with its patron, razing things nearby (-10), favour decays 1 a minute above 50.
- **Patron** = highest favour, at least 60, and at least 10 ahead. One patron per village. The patron gets the benefit, sight around it, and its vote for the Moot (5.9).
- **Seize** it instead: destroy the hall. You get the trait at 150% and 40 gold a minute plunder for 2 minutes; honour -15; every other realm's opinion -10; the village stops existing as a vote.
- Outlaw raids **[W1]** target villages as well as realms, which is what makes "protect" a real verb.
- Villages are also where the first diplomacy lesson happens (6.7).

### 5.8 Faith and sway (culture pressure)
- Each realm emits **sway** from: chapel 0.5, monastery 1, chapter house 1.5, cathedral 1.5 per finished stage, each wonder 2, a relic 2, friars company 0.3 (mobile), Canon Law +30%.
- A source's pull on a tile = `strength x max(0, 1 - distance/8)`. A realm's sway on a tile is the sum over its sources. Computed on a coarse 4x4-tile grid every 5 s.
- Effects: (1) villages: +2 favour a minute to whoever leads on the village tile; (2) border loyalty: for each rival house where your sway is at least twice theirs, that rival's "How your people live" line gets -0.5, up to -8 ("They pray toward your spires"); (3) cathedral stages cost 10% less per 5 total sway, up to -20%; (4) the Sway lens shows it.
- Defence against sway is your own chapels near the border, or burning theirs.
- This is deliberately a pressure, not a religion-management game: no missionaries to micro (friars are just companies), no separate faith currency.

### 5.9 Victory roads and how they are contested
Every road has a public progress bar on the "who is winning" panel **[W1]**, a physical object on the map, and at least three ways for rivals (and the player) to stop it. The panel's "what to do about it" line **[W1]** draws from the last column.

| Road | Win by | Physical thing | How it is contested |
|---|---|---|---|
| **Sword** **[NOW]** | Take or vassalise every rival keep | Keeps | Walls, gates, garrisons, investment relief, defensive pacts, coalition against the leader **[NOW]**, winter attrition, yielding to a third realm for protection |
| **Spire** **[NOW]** | Finish the cathedral's five stages | Cathedral, 4+ tiles from the keep | Raid or torch it; invest the town so gold stops; out-sway them (stage cost); buy up stone on the market; relic theft |
| **Book** **[NOW]** | Complete The Flowering | Universities and the patrons' gold | Burn universities (visible on the minimap during The Flowering); invest to cut gold so patrons go unpaid **[NOW]**; a deal demanding they end it; Great Library gives the rival the same speed-up |
| **Moot** (new) | Be patron of at least two-thirds of surviving villages, hold an alliance or vassalage with at least half the surviving rivals, honour >= 60; then call the Great Moot and keep all three true for 180 s | Moot stone raised beside your keep; the villages | Flip one village (gifts, sway, or seize it); break the alliance (make the ally a better offer, or attack them so the call to arms costs honour); provoke the caller into an honour loss; raze the Moot stone (800 HP) |
| **Prestige** **[NOW]** | Highest prestige at the time limit | - | Everything. Prestige adds: +15 per site, +60-70 per wonder, +20 per patron village, +40 per Marshal slain, +2 per point of honour above 70 |

Rules for a good ending: any realm starting a final project is announced to all with its location hint; the AI at Knight and King **[NOW: unites against a leader]** redirects to the specific counter in this table; the last 5 minutes of a road show a countdown to everyone.

### 5.10 Map generation options
Skirmish setup exposes:
| Option | Values |
|---|---|
| Size | Small 28, Medium 34, Large 42 **[NOW]**. Nothing larger: see section 8. |
| Land | River valley **[NOW]**; Highlands (hill threshold 0.55, passes as chokepoints); Greatwood (forest threshold 0.5, clearings); Lakeland (two lakes, more fords); Open marches (little forest, fertile belts, no natural defences) |
| Riches | Sparse / Normal / Rich (scales fertile and hill area and site count +/-1) |
| Rivals | 1-3, each with a house, personality and difficulty; "random" for each |
| Villages | None / Few / Normal / Many |
| Outlaws | None / Quiet / Normal / Many **[W1 adds lairs]** |
| Start | Balanced (mirrored resources within 6 tiles) / Wild |
| Seasons, calamities, fire and plague | On / off each |
| Victory roads | Tick each; time limit Short / Standard / Long **[NOW]** / None |
| Fog | Unknown **[NOW]** / Remembered (terrain known) / Open |
| Seed | Shown as a six-letter code; "copy" and "paste" to share a map |

The generator must guarantee for every start: at least 6 fertile tiles, 4 hill tiles and 8 forest tiles within 6 tiles; a path to every other keep; no site within 6 tiles of a keep. Reject and reseed otherwise (deterministic: seed+1).

---

## 6. Modes and meta

### 6.1 Campaign: "The Hearthfire Years"
Twelve authored missions in three acts on hand-made maps (`src/sim/campaign/*.ts`, each a map array, a start state and a script of triggers). 10-20 minutes each. Each mission teaches or twists one system and has one primary objective, two optional ones and a par time; stars (1-3) are for the optional objectives, never for speed alone. The wave 1 mission chain **[W1]** is the in-skirmish guide; the campaign is separate authored content that reuses its tracker, briefing page and objective types.

| # | Name | Twist | Primary objective | Teaches |
|---|---|---|---|---|
| 1 | First Smoke | Tiny map, no rivals | Reach 20 people and survive the first winter | Placement, adjacency, seasons |
| 2 | The Ford | One lair, one toll bridge | Clear the lair and hold the bridge for 3 minutes | Selection, orders, sites |
| 3 | Bread and Ale | No enemies; a village asks for bread | Evolve 4 townhouses and deliver 100 bread | Chains, needs, lenses |
| 4 | The Long Road | Escort: no building after the start | Bring 3 caravans across the map alive | Formations, stances, outriders, ambush |
| 5 | Wolf Winter | Wolfmark raids every winter | Hold for 4 winters; no keep damage for a star | Palisades, gates, garrisons, fire |
| 6 | The Abbot's Favour | Two rivals court one abbey | Become patron of all three villages | Favour, sway, gifts, friars |
| 7 | Stone Against Stone | Start with an army and no economy | Take the hill castle with what you are given | Rams, trebuchets, muster, breach |
| 8 | Plague Year | Outbreak at minute 2; trade shut | Lose fewer than 15 people; reach High Middle Ages | Wells, infirmary, quarantine, layout |
| 9 | Three Crowns | Full diplomacy; war with both is unwinnable | End the mission allied to one rival and with the other yielded | Deals, honour, betrayal |
| 10 | The Spire | You build a cathedral; everyone comes | Finish stage 5 | Defence in depth, investment, charters |
| 11 | The Book-Burners | A rival is two studies from The Flowering | Stop it before the bar fills, by any of three listed ways | Reading the victory panel, raiding |
| 12 | Hearth and Crown | Large map, three rivals, all roads open | Win by a road you have not yet won with (or any, on first play) | Everything |

Between missions: a campaign page (vertical scroll of twelve banners down a painted road, stars under each, a two-paragraph story card before and after). No carried-over army or resources (keeps every mission balanced and replayable); the only carry-over is unlocks for the codex and achievements.

### 6.2 Skirmish
Setup page: house (four cards), then map options (5.10) folded under three presets, **Quick** (small, 1 rival, Short), **Standard** (small, 2 rivals), **Grand** (large, 3 rivals, Long), and "Custom" which unfolds everything. "Play again" and "Same map, new house" on the end screen.

Add a **Quick** pace below Short (pace 0.6, limit 25 minutes): `DESIGN.md` measures Short at 34 minutes average, which is still too long for the session this game is for.

### 6.3 Challenges
Ten one-rule scenarios, 5-15 minutes, each with bronze/silver/gold targets and a local best. Examples: **Bare Hills** (no forest: timber only by trade), **Twelve Companies** (fixed army, no reinforcements, three lairs and a keep), **The Fire Summer** (fire risk x6), **No Walls**, **Pilgrim's Pace** (win by Spire without ever declaring war), **Regent** (start in the Renaissance with a failing realm; get loyalty above 70), **King of the Ford** (hold all sites for 5 minutes), **Last Winter** (endless severe winters; survive longest), **One Banner** (Marshal and three companies only), **Daily Realm** (a skirmish whose seed and options come from today's date; same for everyone, compared by word of mouth because there is no server).

### 6.4 Achievements
40, stored locally. Four families: Hearth (e.g. 10 burgher houses at once; a farm at 150% yield; no house ever devolved), Sword (win a fight with no losses; take a keep without engines by investment and yield; an Elite company survives a whole match), Crown (win by each road; win with each house; end a match at honour 100; betray an ally and still win), and Chronicle (finish the campaign; three stars on six missions; gold on five challenges). Each shows its rule in the codex before it is earned; none are hidden; none ask for grinding (no "play 100 matches").

### 6.5 Codex
A full page, searchable, with five shelves: Buildings, Troops, Studies, Realm rules (loyalty, needs, seasons, fire, plague, sway, honour, victory), and Houses & Rulers. **Every number in it is generated from `data.ts` at runtime**, so it cannot go out of date. Each entry has: the picture, one paragraph in the storybook voice, the exact rules, "works well with / countered by" links, and a "Show me" button when the thing exists on the current map. Long-press on anything in the game opens its codex entry. Entries unlock when first seen; locked entries show as silhouettes with the unlocking condition.

### 6.6 Saves, profile, statistics
- Storage moves from one `localStorage` key **[NOW]** to IndexedDB: one **autosave** per mode, **three manual slots** for skirmish (name, house, age, time, thumbnail of the minimap), per-mission campaign progress, and the profile. `localStorage` stays for settings only. Old saves migrate once.
- Saves carry a schema version (`v` **[NOW]** = 1) and every new field is optional with a default, as wave 1 already does. A save that cannot be migrated is kept and labelled "from an older version", never deleted silently.
- **Export / import**: a save can be downloaded as a file and loaded back (the only backup available with no accounts).
- **Profile statistics**: matches played and won by house and road, fastest win per road, total buildings, companies trained and lost, favourite opening study, longest reign, campaign stars, challenge medals.

### 6.7 Settings and accessibility
| Group | Settings |
|---|---|
| Play | Default speed; pause on attack; auto-slow in battle; auto abilities (per type); confirm destructive actions; show upgrade arrows; long-press time 0.3-0.8 s |
| Controls | Left-handed layout (mirrors banner rail, minimap, float row); haptics on/off; "tap ground to deselect" on/off |
| Display | Text size (100%, 115%, 130%; layouts must hold at 130%); high-contrast HUD; colour-blind palettes (three, changing realm colours and lens colours; patterns always on); reduce motion (no camera shake, no cross-fades, static villagers option); frame cap 30/60; battery saver (30 fps, half sprite budget, no season layer) |
| Sound | Music, effects **[NOW]**; separate alert volume; captions for sound cues (a text chip for every alert sound) |
| Data | Save slots, export/import, reset tutorial lessons, erase profile (tap-again confirm) |

Also: all text reachable to screen readers on full pages (the HUD is DOM **[NOW]**, so this is mostly labels and roles); no information by sound alone; no timed reaction is ever required (pause works everywhere); difficulty is three levels **[NOW]** plus a "Storyteller" setting for the campaign (rivals 30% slower to decide, calamities halved).

### 6.8 Onboarding: teach each system when it first matters
The existing Steward tutorial **[NOW]** and mission chain **[W1]** stay as the spine. Added is a **lesson** system: each system has one lesson of at most three steps that fires the first time the system matters, in any mode, once per profile.
- A lesson is: a trigger, one sentence from the Steward (portrait `advisor` **[NOW]**), a highlight on the exact control, and a "done when" condition. It never blocks input and can be dismissed; dismissed lessons live in the codex under "Lessons" and can be replayed.
- No lesson fires during a fight or within 20 s of another.

| Lesson | Fires when |
|---|---|
| Banners | The player owns three companies for the first time |
| Counters | The player's selection first faces a company that counters it |
| Garrison | A tower exists and an enemy is within 8 tiles |
| Haul distance | A producer is first placed more than 6 tiles from a store |
| Needs | The first house shows a missing-need icon |
| Upgrade | The player can first afford a level 2 upgrade |
| Fire | The first fire |
| Seasons | 20 s before the first winter |
| Sites | The first site becomes remembered |
| Villages | The first village becomes remembered |
| Deals | The first offer arrives, or opinion first passes +30 |
| Honour | The player arms a war declaration inside a truce |
| Charters | The second slot opens |
| Sway | A rival's sway first leads on one of the player's houses |
| Victory watch | Any realm passes 50% on a road |

---

## 7. Mobile specifics: what does not fit, and what replaces it

| Genre staple | Why it is wrong on a 360x640 phone | What we do instead |
|---|---|---|
| Drag-box selection | One-finger drag must pan; the port study found double-tap-drag unreliable | Tap, double-tap by type, three banners, All |
| Hotkeys and control groups 0-9 | No keyboard | Banner rail (3), on-screen, with status |
| Per-soldier micro, high APM | Fat fingers, small targets, one thumb | Companies; auto abilities; formations do the positioning; tactical pause; auto-slow |
| Right-click context orders, hover tooltips | No second button, no hover | Tap is the smart order; sticky mode toggle; long-press explains |
| Edge scrolling, keyboard camera | - | Drag pan, pinch zoom, minimap jump, alert chips, double-tap banner |
| Always-on minimap and big command card | Would take 25-30% of the screen | Collapsed minimap; 56 px command bar only when troops are selected |
| Free-hand roads and tile-by-tile walls | Fights with panning; imprecise | Two-tap routed roads and walls with a preview and one confirm; paths wear in |
| Twenty-good production webs | Needs spreadsheets and a wide screen | Five wares, chains of three steps at most, soft failure |
| Assigning each villager | Too many taps | Sector priorities and pause-a-building |
| Service walkers | Unpredictable, path-heavy | Radius coverage with a capacity |
| A tech web that scrolls sideways | Portrait is tall | Vertical tree in three columns, filters, queue |
| Multi-hour matches | Sessions are 5-25 minutes | Quick pace, 30 s autosave, instant resume, hard match clock, campaign missions of 10-20 minutes |
| Eight-player maps, huge maps | Performance, and nothing can be found | Up to four realms on at most 42x42 |
| Naval layer | A second unit set, pathing and art for a map that is 28-42 tiles wide | Rivers, fords, toll bridges and the Stone Bridge wonder carry the "water matters" role |
| Online multiplayer, leaderboards | Needs servers and accounts (section 11) | Strong AI houses, daily seed, exportable saves |
| Morale and flanking simulation | Unreadable at company-sprite size | Counters, formations, Brace/Charge, Marshal aura, ambush from forest |
| Real-time notifications, wait timers | Free-to-play habits the research shows players resent | Nothing advances while the page is hidden |

Things that fit a phone *better* than a PC and that we lean on: pause-and-plan, one-handed play in short bursts, haptics on orders and hits, long-press-anything to learn, portrait vertical lists (tree, campaign road, ledger).

---

## 8. Performance budgets

The map is a 2D canvas with chunk-cached ground **[NOW]** (4x4-tile chunks at 64 world px per tile, cached per resolution step). Budgets are for a mid-range Android phone from about 2022 at device pixel ratio capped to 2.

| Budget | Limit |
|---|---|
| Frame rate | 60 fps target; never below 30 in a 12-company fight with fire on screen. QA: `api.fps()` with `THROTTLE=4` stays >= 30 |
| Sim step (5 Hz, `DT` 0.2 **[NOW]**) | <= 4 ms average, <= 10 ms worst, on the reference phone; AI think spread across ticks **[NOW: cadence]** |
| Companies on the map | <= 14 per realm, <= 48 in total including outlaws |
| Pathfinding | <= 6 `findPath` calls per tick, queued; group orders share one path plus slot offsets; villagers never call `findPath`: they follow a per-store flow field recomputed only when buildings or roads change |
| Drawn villagers | <= 60 on screen, <= 120 in the world; beyond that jobs are represented by one sprite per building. Battery saver halves both |
| Sprites drawn per frame | <= 350 |
| Chunk repaints | <= 2 per frame **[NOW: pending queue]**. Chunks may be invalidated only by: exploration, a building placed/removed/upgraded, a road paved, a path crossing the wear threshold (batched, at most one chunk per second). Seasons, lenses, fire, coverage, territory tint, sway, selection and range rings are drawn *above* the chunks and never invalidate them |
| Lenses | One offscreen canvas at 8 px per tile, rebuilt on change, drawn scaled |
| Fog / vision | Vision recomputed at 2.5 Hz on a per-tile byte array; "remembered" dimming stays one scaled image **[NOW]** |
| Sway, coverage | Coarse grids, every 5 s and on building change |
| Memory | <= 180 MB total; decoded art <= 90 MB; chunk cache LRU-capped at 64 chunks per layer |
| Download | First playable <= 6 MB; all art <= 30 MB, lazily fetched by mode (campaign illustrations with the campaign); installed PWA works fully offline |
| Save | <= 400 KB per slot; autosave serialisation <= 12 ms (do it in an idle callback, never mid-fight frame) |
| Heat | A 20-minute match must not trigger thermal throttling on the reference phone; the frame cap setting and battery saver exist for this |

The reviewed premium mobile city builder was criticised precisely for heat and battery drain as towns grew. Every wave's acceptance tests include an `fps` line for that reason.

### 8.1 Offline
The game is a static build **[NOW]**. Add a service worker that precaches the shell and art manifest and caches art on first use, and a web app manifest so it installs to the home screen in portrait. There are no network calls at runtime. Everything, including the daily challenge (date-seeded), works with no connection.

---

## 9. The AI must play all of it
The rivals pay the same prices as the player **[NOW]** and difficulty changes how they think **[NOW]**. Each new system needs an AI rule or it becomes a player-only exploit:
- Uses banners internally (a field army, a home guard, a raiding pair of outriders) **[W1: smarter rival AI]**.
- Garrisons its towers when an enemy is within 8 tiles; builds a gatehouse on every wall ring; paves a road keep -> market -> nearest store.
- Builds each chain when it has the people: bread at 25 people, ale and cloth when it has tier 1 houses with the other needs met.
- Captures the nearest two sites early; contests a site if it holds fewer than the player.
- Courts the village whose trait fits its house; seizes one only as a warlord at honour above 50.
- Picks charters and boons from a per-personality table; changes edicts by need **[NOW]**.
- Reads the victory table (5.9) and takes the listed counter against whoever passes 60%.
- Breaks alliances by the betrayal rule, with a line of dialogue 30 s before, so it is a story and not a cheat.
- On Squire it skips abilities, does not ambush and never invests a town.

---

## 10. Art direction and asset rules
- Style stays as defined in `art/manifest.json`: hand-painted storybook, three-quarter top-down, thick dark outline, warm palette. All motion is coded **[NOW]**; there are still no animation frames. Villagers and companies move by position, bob, lean and a two-pose flip at most.
- New art follows the existing kinds and sizes: `sprite` (out 192), `unit` (out 128), `icon` (out 96-128, model `flare`), `illus` (640x427), `portrait` (256), `screen` (portrait).
- Naming: buildings `<type>`, `<type>_late`, `<type>_e3` (levels 2 and 3); units `<type>`; unit cards `card_<type>`; studies `tech_<id>`; charters `ch_<id>`; wonders `won_<id>`, `won_<id>_1` (under construction); sites `site_<id>`; villages `vil_<id>`; villagers `folk_<job>`; lenses `lens_<id>`; needs `need_<id>`; abilities `ab_<id>`; campaign `cam_<nn>`; houses `house_<id>`, keeps as today.
- House identity is carried by: the keep set **[NOW: `keep_*`, `keepr*`]**, the banner, a trim colour on companies (tinted in code from one neutral sprite), one unique building sprite, one unique unit sprite, one portrait set.
- The full list of new ids, wave by wave, is in `docs/ROADMAP.md`.

---

## 11. Out of scope for now, and why

| Not now | Why | What would unlock it |
|---|---|---|
| Online multiplayer (live or asynchronous), accounts, cloud saves, leaderboards | Needs servers, identity, anti-cheat, matchmaking and ongoing cost; the sim is deterministic and serialisable, so the door is open, but nothing in this plan depends on it | A decision to run a backend. Lockstep over the existing fixed-step sim is the natural design. |
| Native store builds, payments, in-app purchases, ads | Needs store accounts, signing, review, billing integration and a pricing decision. The game is designed as one complete premium game with no purchases; nothing is held back to sell | A PWA wrapper (Capacitor or a Trusted Web Activity) once the game is "sale-ready"; one price, no IAP |
| Hot-seat or same-device multiplayer | Fog of war and a shared phone do not mix | - |
| Map and scenario editor, mods | A second product's worth of UI on a phone | Campaign maps are plain data files, so an editor could be a desktop web page later |
| Naval units and sea maps | Section 7 | Larger maps on tablets |
| Two more houses (hill masons, horse lords) | Four asymmetric houses are already a large balance surface; each new house costs a keep set, two sprites, a portrait set and about 30 balance runs | After the first four measure within 45-55% win rates against each other |
| Individual soldiers, morale, flanking | Section 7 | - |
| Landscape orientation and tablet layouts | The HUD is designed for one thumb in portrait; landscape is a different layout, not a rotation | After ship |
| Localisation | Text is English in code today | All new copy goes through one `t()` lookup from wave 8 on, so translation is possible later |
| Voice acting, cinematic cutscenes | Download budget (30 MB) and cost | Story cards with one illustration each do the job |
| Replays | Feasible (deterministic sim plus an input log) but no one has asked | Small once inputs are logged for QA |
| 3D or animated sprite sheets | The renderer and art pipeline are 2D with coded motion; changing that is a rewrite | - |

---

## 12. Sources

Read on 2026-11-29. Used for design patterns only; no names, text, units or art are taken from any game. Where a page was only partly retrieved, that is noted.

Real-time strategy
- Wargamer, "Best RTS games on PC": https://www.wargamer.com/best-rts-games-pc (counters, control points, terrain, fortress economy with tax and food, siege, readable silhouettes; criticisms of pathfinding and shallow strategy layers)
- Strategy and Wargaming, "The 10 Best Real-Time Strategy Games To Play In 2026": https://strategyandwargaming.com/2026/02/21/the-10-best-real-time-strategy-rts-games-to-play-in-2026 (first page only: dual campaign structures, strategic map affecting battles, a map that changes during play)
- PC Gamer, "The best strategy games on PC" (page 2): https://www.pcgamer.com/the-best-strategy-games/2 (asymmetric factions, hero units, campaigns that change the rules each mission, seasonal preparation, nested tooltips, human-scale rulers, a campaign AI that "barely fights back" as a failure)
- PCGamesN's RTS list could not be retrieved (blocked to automated readers) and was not used.

City-building and colony simulation
- GamesRadar, "The 15 best city building games to play today": https://www.gamesradar.com/best-city-building-games (townspeople as the resource, job assignment, village trade, supply chains, land conquest to expand, political factions, food spoilage and seasons, settlements that visibly change, two factions with distinct buildings; "a lot to manage" as the standing complaint)
- Strategy and Wargaming, "The 10 Best Colony Sims To Play In 2026": https://strategyandwargaming.com/2026/03/09/the-10-best-colony-sims-to-play-in-2026 (ranks 5-10 only: quotas, raids and taxation as pressure; adjustable harshness; micromanagement and collapsing supply chains as the criticism)
- GamesRadar, review of a 2024 medieval city builder: https://gamesradar.com/manor-lords-review (seasons and worker assignment praised; real-time combat called "second-fiddle" and "rudimentary", no combat tutorial; diplomacy by letters)

4X and grand strategy
- GamesRadar, "The best 4X games": https://www.gamesradar.com/best-4x-games (faction advantages with drawbacks, non-linear victory, quests and events, clear tutorials and UI, automation options, multiple win conditions that do not all need battle; criticisms: overwhelming, limited diplomacy, shallow systems outside war)
- PC Gamer list above (districts, golden and dark ages, heirs and courtiers).

Mobile strategy
- GamesRadar, interview on scaling a classic RTS to phones: https://gamesradar.com/games/how-age-of-empires-mobile-is-scaling-down-the-series-classic-historical-action-for-smaller-screens-we-built-this-rts-around-the-ethos-of-control (troop groups instead of individual units, about five groups, heroes, weather and terrain for ambush)
- Wayward Strategy, "Some thoughts on Company of Heroes on Android": https://waywardstrategy.com/2020/09/16/some-thoughts-on-company-of-heroes-on-android (what fails on a phone: box select, radial menus colliding with panning, confirm taps, a HUD at 30% of the screen, mis-taps)
- Pocket Gamer, hands-on with a mobile RTS: https://www.pocketgamer.com/war-legends/hands-on/ (edge-docked interface that pops out only when needed; select-all-of-type buttons)
- Gamepressure, editors' choice note on a Viking RTS port: https://www.gamepressure.com/editorials/the-best-mobile-games-2021-editors-choice/northgard-finally-a-good-mobile-rts/z14f7 (no combat micromanagement suits touch; deeper economy)
- Android Police, "Best RTS games for Android": https://www.androidpolice.com/best-rts-games-for-android/ (missions sized for commutes; orders without micromanagement; redesigned controls and UI for big battles; a couple of taps to send troops; steep learning curves and plain UI as costs)
- Pocket Gamer, "Top 25 best strategy games for Android": https://www.pocketgamer.com/articles/068058/top-25-best-strategy-games-on-android-phones-tablets/ (one-time purchase with everything unlocked praised; pause in real-time battles; offline play; gacha, farming and slow progress criticised; a mobile spin-off criticised for losing unit control)
- Pocket Gamer, "Best strategy games for iOS": https://www.pocketgamer.com/ios/best-mobile-strategy-games-ios/ (touch control problems named as the main drawback of ports; premium pricing called justified; minutes-long battles praised)
- Pocket Gamer, on a small mobile 4X as an introduction to strategy: https://www.pocketgamer.com/the-battle-of-polytopia/why-the-battle-of-polytopia-is-the-perfect-introduction-to-strategy-games/ (few factions each with one starting difference, a small readable tree, chunky art, scoring by speed and losses; no diplomacy noted as a simplification)
- TouchArcade, review of a premium mobile city builder: https://toucharcade.com/2023/04/18/pocket-city-2-review-mobile-iphone-ipad-premium-city-builder/ (premium price praised; portrait and landscape; no colour-blind mode, events buried in menus, heat and battery drain as towns grow)
- Android Central, "Best premium Android games": https://www.androidcentral.com/best-premium-android-games (no ads or purchases praised; unmaintained ports as a risk)
