# Hearth & Crown — design notes

Medieval mobile strategy: RTS pressure, city-builder layout, Civ-style ages. All numbers live in `src/sim/data.ts`.

## Loop
Scout the fog → place districts where adjacency pays → balance food, timber, stone, iron, gold and loyalty → study through four ages → contend with 2–3 rival courts → win by conquest, the Great Cathedral, or The Flowering. If nobody wins before the chroniclers close their books, prestige decides.

## Why choices cost something
- **Layout**: farms want rich soil, water and other farms; lumber camps want forest tiles; markets want cottages and hate walls; monasteries want quiet; cottages want markets and bells and hate mines, quarries and barracks. Buildings claim land two tiles around them, so expansion is itself a placement decision.
- **People**: every production building needs workers; every company takes two people; staffing below 100% slows everything.
- **Loyalty**: taxes, crowding (from the High Middle Ages), war weariness, starvation and plague pull it down; it scales output and tax, and below 25 the people riot.
- **Studies**: three pairs forbid each other for good (Folk Moots/Levy Law, Merchant Charter/Royal Demesne, Scholasticism/Crusading Zeal). An age needs three studies before you may advance.
- **Edicts**: one realm-wide stance at a time, each with a price, two minutes between changes.
- **Troops**: spears > knights > archers > spears; trebuchets break walls and keeps and are helpless alone. Direct command: tap your companies to select them (double tap = all of that kind in view, long press and drag = box, the All button = every company in view), then tap ground to march, a foe to attack, your building to guard it, your keep to return and heal. The command bar adds attack-move, stop, patrol, scout, stance (charge / defend / hold fire) and recall; a keep or barracks sets a rally point. Troops fight hostile companies on their own according to stance. Realms at peace wear a white pennant and a pale dashed ring and are never attacked unasked: attacking them (troops, buildings, raids, assaults) always asks first, naming the realm. Outlaws (bandit camps that raid every realm, brigands guarding loot in ruins) are hostile to all; numbers in `COMBAT` and `OUTLAW` in data.ts.
- **Sieges**: keeps, walls and towers are fortified. Only trebuchets hurt them at full strength; other troops do 28% (`FORT_MUL`). A keep has 3,200 hit points, shoots 3.3 tiles, and at 60% calls up two levy companies once. An assault forms up outside bowshot until its trebuchets arrive. The player is warned when enemy companies come within ten tiles. The victor of a keep takes 120 gold plus 60% of the loser's gold and half their iron and stone.
- **The cathedral** must stand at least four tiles from its owner's keep, outside the keep's fire, so it has to be guarded and can be raided.
- **Gold** has to be spent: soldiers' pay, university salaries (0.5/s each), patrons for Renaissance studies (0.9/s, half speed if unpaid), cathedral stages, and caravans whose lots grow with the age. A fourth market and beyond earn half.
- **Tribute** escalates: the demand is the larger of 60+40 per age or 22% of the treasury, times 1 + 0.5 per earlier payment to that ruler, and each payment buys 50 seconds less truce (300 down to 150).
- **Decision cards** are dealt like a deck: none repeats until every eligible card has been seen, and the draw is weighted by need (low loyalty, short of workers, at war, full purse).
- **Ambitions** lapse after 270 seconds and are replaced, so one is never stuck.

## Missions (src/sim/missions.ts, src/missionui.ts)
The player is told the mission before the map appears (briefing: who you are, the rivals and how each tends to win, the three roads) and is then led by a chain of five chapters: Settle the valley, Guard the hearth, Prosper, Choose your road (sword, spire or book; the chapter then lists that road's milestones), The last mile. Every objective is read from real state, says why it matters, and can point at the control or map tile to act on; one that cannot be done is set aside automatically, and one that has waited four minutes can be set aside by hand. Chapters pay a reward. Progress is plain data in `state.mis`. The tracker under the top bar shows the chapter, the next objectives and the race (your progress and the leading rival's on each road); a rival near victory becomes an urgent objective with a stated answer. Ambitions remain as an optional side goal on the mission page. Missions run only for the human seat of a non-headless game.

## Each age brings a problem
Dark Age: hard winters. Feudal: plague. High Middle Ages: crowded towns turn restless, cathedrals rise. Renaissance: siege hits a quarter harder and the new learning needs paid patrons. Trebuchets arrive in the Feudal Age (Siege Engineering, after Iron Working). Calamities are announced ahead of time.

## Rivals
Warlord, expansionist and merchant personalities, each with a private aim. They pay the same prices as the player. Difficulty changes how they think: decision cadence, how carefully they place buildings, whether they guard their keep, counter your army, and unite against a leader.

## Balance (measured after the gameplay pass)
Three runners: `npx tsx scripts/balance.ts <games> <difficulty> v <pace>` (AI only), `npx tsx scripts/measure.ts <games> <difficulty> <pace> <aim>` (seat 0 is a stand-in human: the AI brain in a normal game, so cards, ambitions and tribute fire; aim `siegehuman` is a scripted conqueror) and `npx tsx scripts/siege.ts` (keep durability).

Standard length, Knight, 30 games each:
- AI only: average 50 minutes; endings learning 12 / cathedral 8 / prestige at the 60-minute limit 10; winners by aim learning 12 / cathedral 10 / conquest 8. King is the same shape (11 / 11 / 8). On Squire rivals storm keeps freely: conquest 12 / learning 10 / prestige 7 / cathedral 1.
- Stand-in human, mixed aims: average 49 minutes, shortest 32; endings learning 10 / prestige 9 / cathedral 7 / conquest 4; the human wins 9 of 30.
- Stand-in human committed to one road: cathedral wins 14 of 30 (average 47 min), learning 15 of 30 (44 min), scripted conquest 9 of 30 (six by taking every keep, three on prestige; 50 min).
- Short averages 34 minutes, Long 74.
- Gold in store for the stand-in human: about 310 at 10 minutes, 490 at 20, 280 to 600 at 30 and 240 to 680 at 40 depending on the road taken.
- Siege bench: seven companies with two trebuchets take a bare keep in 78 seconds; the same army fails against a keep with two towers; nine companies with three trebuchets take a keep with two towers and three garrison companies in about a minute; six knights without trebuchets never take a keep.

Known soft spots: three games in ten still run to the 60-minute limit; stone still accumulates for a ruler who keeps quarrying without building walls, towers or a cathedral.

## Art
Every image is generated at build time by `scripts/generate-assets.mjs` from `art/manifest.json` using GPT Image 2.6 (key from `OPENAI_API_KEY`, never stored). All motion is coded in `src/render.ts`; there are no animation frames.
