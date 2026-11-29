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
- **Troops**: spears > knights > archers > spears; trebuchets break walls and keeps and are helpless alone. Orders are company-level: hold, scout, raid, assault, recall.

## Each age brings a problem
Dark Age: hard winters. Feudal: plague. High Middle Ages: crowded towns turn restless, siege engines appear. Renaissance: siege hits half again as hard. Calamities are announced ahead of time.

## Rivals
Warlord, expansionist and merchant personalities, each with a private aim. They pay the same prices as the player. Difficulty changes how they think: decision cadence, how carefully they place buildings, whether they guard their keep, counter your army, and unite against a leader.

## Balance (headless, `npm run balance`)
AI-only matches across seeds, Standard length, Knight difficulty: winners by aim roughly learning 40% / cathedral 40% / conquest 20%; by personality expansionist 43% / merchant 43% / warlord 14%; average 39 minutes. On King it is close to even thirds by aim. Total conquest among AIs is rare on Knight and King because they garrison their keeps; conquest-minded rulers there usually win on prestige after taking one keep.

## Art
Every image is generated at build time by `scripts/generate-assets.mjs` from `art/manifest.json` using GPT Image 2.6 (key from `OPENAI_API_KEY`, never stored). All motion is coded in `src/render.ts`; there are no animation frames.
