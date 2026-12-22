// Static game data: terrain, districts, troops, technologies. All numbers live here.
export const MAP_SIZES = {
  small: { dim: 28, rivals: 2 }, medium: { dim: 34, rivals: 3 },
  large: { dim: 42, rivals: 3 }, grand: { dim: 56, rivals: 3 },
} as const;
export type MapSize = keyof typeof MAP_SIZES;
export const T = { GRASS: 0, FERTILE: 1, FOREST: 2, HILL: 3, WATER: 4, FORD: 5 } as const;
export type ResKey = 'food' | 'timber' | 'stone' | 'iron' | 'gold';
export const RES: ResKey[] = ['food', 'timber', 'stone', 'iron', 'gold'];
export type Cost = Partial<Record<ResKey, number>>;
export const DT = 0.2; // fixed simulation step, seconds
// What this build can put in a save, a replay or a room. Raise it when new content could confuse an older build.
export const CONTENT = 3;
// Failures in a row before the game stops and says so: clock steps, frames drawn, HUD refreshes, whole frames.
export const HALT_AFTER = { sim: 5, draw: 30, ui: 12, frame: 60 };
export const MATCH_LIMIT = 45 * 60;
export const PACE = { short: { pace: 0.85, limit: 40 * 60, name: 'Short' }, standard: { pace: 1.5, limit: 50 * 60, name: 'Standard' }, long: { pace: 2.6, limit: 110 * 60, name: 'Long' } } as const;
export const EDICTS: Record<string, { name: string; desc: string }> = {
  none: { name: 'No edict', desc: 'The realm runs as it will.' },
  harvest: { name: 'Harvest Edict', desc: 'Farms +25%. Learning −20%.' },
  fairs: { name: 'Market Fairs', desc: 'All gold income +25%. Lumber camps −20%.' },
  scholars: { name: 'Scholars\' Peace', desc: 'Learning +25%. Troops hit 20% softer.' },
  works: { name: 'Great Works', desc: 'Lumber camps and quarries +20%. Gold income −20%.' },
  war: { name: 'War Footing', desc: 'Troops hit 20% harder and train faster. Loyalty −8.' },
};
export const ERA_NAMES = ['Dark Age', 'Feudal Age', 'High Middle Ages', 'Renaissance'];
// Each yard stores this much of each material. Food has its own larder.
export const STORE = { base: [400, 700, 1000, 1400], perGranary: 300, foodPerGranary: 250, useAt: 0.6 } as const;

export type BType = 'harbor' | 'keep' | 'cottage' | 'farm' | 'lumber' | 'quarry' | 'mine' | 'market' | 'monastery'
  | 'barracks' | 'wall' | 'tower' | 'granary' | 'infirmary' | 'university' | 'cathedral';

export interface BDef {
  name: string; plural: string; desc: string; cost: Cost; time: number; hp: number; workers: number;
  era: number; tech?: string; on: 'land' | 'hill' | 'water'; unique?: boolean; out?: ResKey | 'learning'; housing?: number;
}
export const B: Record<BType, BDef> = {
  harbor: { name: 'Harbor', plural: 'Harbors', desc: 'Build on river water beside your shore. Launch two ships here to patrol, scout or earn gold from trade.', cost: { timber: 50, stone: 15 }, time: 12, hp: 340, workers: 1, era: 0, on: 'water' },
  keep: { name: 'Keep', plural: 'Keep', desc: 'Your seat. If it falls, your reign ends.', cost: {}, time: 0, hp: 3200, workers: 0, era: 0, on: 'land', unique: true, housing: 8 },
  cottage: { name: 'Cottage', plural: 'Cottages', desc: 'Homes for 6 people. Happier beside markets and monasteries, miserable beside mines, quarries and barracks.', cost: { timber: 30 }, time: 8, hp: 240, workers: 0, era: 0, on: 'land', housing: 6 },
  farm: { name: 'Farm', plural: 'Farms', desc: 'Grows food. Best on rich soil, beside water and beside other farms.', cost: { timber: 25 }, time: 8, hp: 260, workers: 2, era: 0, on: 'land', out: 'food' },
  lumber: { name: 'Lumber Camp', plural: 'Lumber camps', desc: 'Cuts timber. Yield grows with every forest tile around it.', cost: { timber: 20 }, time: 8, hp: 260, workers: 2, era: 0, on: 'land', out: 'timber' },
  quarry: { name: 'Quarry', plural: 'Quarries', desc: 'Cuts stone. Must sit on a hill; better with more hills around.', cost: { timber: 40 }, time: 10, hp: 320, workers: 3, era: 0, on: 'hill', out: 'stone' },
  mine: { name: 'Iron Mine', plural: 'Mines', desc: 'Digs iron from a hill. Nearby cottages hate the noise.', cost: { timber: 50, stone: 30 }, time: 12, hp: 320, workers: 3, era: 1, tech: 'iron_working', on: 'hill', out: 'iron' },
  market: { name: 'Market', plural: 'Markets', desc: 'Earns gold from every cottage around it. Walls beside it choke the trade roads. A fourth market and beyond earn half.', cost: { timber: 60, stone: 40 }, time: 14, hp: 320, workers: 2, era: 0, on: 'land', out: 'gold' },
  monastery: { name: 'Monastery', plural: 'Monasteries', desc: 'Produces learning. Loves quiet woods and water; hates mines, quarries and barracks.', cost: { timber: 50, stone: 40 }, time: 14, hp: 350, workers: 2, era: 0, on: 'land', out: 'learning' },
  barracks: { name: 'Barracks', plural: 'Barracks', desc: 'Each finished barracks lets you field 2 more companies (limit: 2 to start, +2 per barracks, +1 per age, at most 14) and trains better troops.', cost: { timber: 60, stone: 30 }, time: 12, hp: 420, workers: 1, era: 0, on: 'land' },
  wall: { name: 'Wall', plural: 'Walls', desc: 'Blocks enemy companies until broken. Cheap, but strangles nearby markets.', cost: { stone: 20 }, time: 5, hp: 520, workers: 0, era: 0, tech: 'masonry', on: 'land' },
  tower: { name: 'Watchtower', plural: 'Watchtowers', desc: 'Sees far and shoots attackers within 3 tiles.', cost: { stone: 45, timber: 30 }, time: 10, hp: 480, workers: 0, era: 0, tech: 'masonry', on: 'land' },
  granary: { name: 'Granary', plural: 'Granaries', desc: `Stores ${STORE.foodPerGranary} more food and ${STORE.perGranary} more each of timber, stone and iron. In hard winters less food spoils and fields suffer less.`, cost: { timber: 50, stone: 20 }, time: 10, hp: 320, workers: 0, era: 0, on: 'land' },
  infirmary: { name: 'Infirmary', plural: 'Infirmaries', desc: 'Herbalists who halve the toll of plague.', cost: { timber: 60, stone: 40, gold: 30 }, time: 12, hp: 320, workers: 1, era: 1, tech: 'herbalism', on: 'land' },
  university: { name: 'University', plural: 'Universities', desc: 'Much learning, for a salary in gold. Better beside monasteries and other colleges.', cost: { timber: 100, stone: 150, gold: 140 }, time: 20, hp: 420, workers: 3, era: 2, tech: 'universities', on: 'land', out: 'learning' },
  cathedral: { name: 'Great Cathedral', plural: 'Cathedral', desc: 'Five stages, each asking for something of its own; the masons build them from your stores as stone, timber, gold and iron arrive, so every quarry speeds them. Finish it and the realm is yours. Every rival will see it rising. Must stand four tiles from your keep, so guard it.', cost: { stone: 420, timber: 140, gold: 340, iron: 50 }, time: 70, hp: 1300, workers: 0, era: 2, tech: 'cathedral_architecture', on: 'land', unique: true },
};
export const BUILD_ORDER: BType[] = ['cottage', 'farm', 'lumber', 'quarry', 'harbor', 'monastery', 'granary', 'barracks', 'wall', 'tower', 'mine', 'market', 'infirmary', 'university', 'cathedral'];
export const CATHEDRAL_STAGES = 5;

// ---- the late-game economy: upgrades, the market exchange, feasts, the cathedral's stages and The Flowering's works ----
// Building upgrades. Tier 1 is the building as placed; tiers 2 and 3 cost resources, need an age and often a neighbour,
// raise output (mul, of the tier-1 yield) or homes, add a job, and swap the sprite. Costs are multiplied by UPGRADE_PACE(pace).
// extras of a specialisation, per minute unless said: gold, iron, larder room, a realm loyalty bonus, better market prices, plague kept off nearby homes
export interface TierExtra { gold?: number; iron?: number; foodCap?: number; loyalty?: number; trade?: number; hospice?: boolean }
export interface TierDef { name: string; era: number; cost: Cost; time: number; mul: number; workers: number; housing?: number; loy?: number; need?: string; desc?: string; extra?: TierExtra; }
/** Building upgrades are one decision, not a ladder: a building may be specialised once (Feudal Age on), into one of two kinds. Index 0 is the building as placed; 1 and 2 are the two specialisations (b.tier 2 or 3). */
export const TIERS: Partial<Record<BType, [TierDef, TierDef, TierDef]>> = {
  farm: [{ name: 'Field', era: 0, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Granary farm', era: 1, cost: { timber: 70, stone: 60, gold: 30 }, time: 14, mul: 1.4, workers: 3, need: 'water_or_farm', desc: 'food +40%, larder +100', extra: { foodCap: 100 } },
    { name: 'Market garden', era: 1, cost: { timber: 70, stone: 60, gold: 30 }, time: 14, mul: 1.15, workers: 2, desc: 'food +15%', extra: { gold: 8 } }],
  lumber: [{ name: 'Lumber camp', era: 0, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Sawmill', era: 1, cost: { timber: 40, stone: 90, gold: 40 }, time: 14, mul: 1.5, workers: 3, need: 'forest3', desc: 'timber +50%' },
    { name: 'Charcoal burners', era: 1, cost: { timber: 40, stone: 90, gold: 40 }, time: 14, mul: 1.1, workers: 2, desc: 'timber +10%', extra: { iron: 6 } }],
  quarry: [{ name: 'Quarry', era: 0, cost: {}, time: 0, mul: 1, workers: 3 },
    { name: 'Deep cut', era: 1, cost: { timber: 110, stone: 40, gold: 40 }, time: 14, mul: 1.5, workers: 4, need: 'masonry', desc: 'stone +50%' },
    { name: 'Masons\' yard', era: 1, cost: { timber: 110, stone: 40, gold: 40 }, time: 14, mul: 1.15, workers: 3, desc: 'stone +15%', extra: { gold: 8 } }],
  mine: [{ name: 'Iron mine', era: 1, cost: {}, time: 0, mul: 1, workers: 3 },
    { name: 'Deep shaft', era: 1, cost: { timber: 120, stone: 100, gold: 50 }, time: 14, mul: 1.5, workers: 4, desc: 'iron +50%' },
    { name: 'Smelter', era: 1, cost: { timber: 120, stone: 100, gold: 50 }, time: 14, mul: 1.15, workers: 3, desc: 'iron +15%', extra: { gold: 8 } }],
  market: [{ name: 'Market', era: 1, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Market hall', era: 1, cost: { timber: 120, stone: 130, gold: 80 }, time: 16, mul: 1.4, workers: 3, need: 'cottages3', desc: 'gold +40%' },
    { name: 'Exchange', era: 1, cost: { timber: 120, stone: 130, gold: 80 }, time: 16, mul: 1.1, workers: 2, desc: 'gold +10%, every trade 10% better', extra: { trade: 0.1 } }],
  monastery: [{ name: 'Monastery', era: 0, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Scriptorium', era: 1, cost: { timber: 90, stone: 150, gold: 80 }, time: 16, mul: 1.4, workers: 3, need: 'quiet', desc: 'learning +40%' },
    { name: 'Hospice', era: 1, cost: { timber: 90, stone: 150, gold: 80 }, time: 16, mul: 1.1, workers: 2, desc: 'learning +10%, +3 loyalty, keeps plague off homes within 4 tiles', extra: { loyalty: 3, hospice: true } }],
  cottage: [{ name: 'Cottage', era: 0, cost: {}, time: 0, mul: 1, workers: 0, housing: 6 },
    { name: 'Townhouse', era: 1, cost: { timber: 70, stone: 50 }, time: 10, mul: 1, workers: 0, housing: 8, loy: 2, need: 'market_or_holy', desc: '8 homes, loyalty score +2. While fed: eats 12 food, pays 10 gold and 8 learning a minute' },
    { name: 'Almshouse', era: 1, cost: { timber: 70, stone: 50 }, time: 10, mul: 1, workers: 0, housing: 6, loy: 6, desc: 'still 6 homes, loyalty score +6' }],
};
export const UPGRADE_PACE = (pace: number) => 0.6 + 0.4 * pace; // 0.94 short, 1.2 standard, 1.64 long
/** What each neighbour condition asks, in words. */
export const NEED_TEXT: Record<string, string> = {
  water_or_farm: 'water or another farm beside it', granary_or_2farms: 'a granary or two farms beside it', forest3: '3 forest tiles beside it', forestry: 'the Forestry study',
  masonry: 'the Masonry study', hills2: '2 open hills beside it', quarry_or_mine: 'a quarry or another mine beside it', cottages3: '3 cottages touching it', cottages4: '4 cottages touching it',
  quiet: 'no mine, quarry or barracks beside it', scriptoria: 'the Scriptoria study', market_or_holy: 'a market, monastery or the keep beside it', market_and_holy: 'both a market and a monastery (or the keep) beside it',
};
// Market exchange: sell surplus for gold, buy what is short. Gold per unit when selling; buying costs `spread` times as much.
// Every lot sold lowers that good's price by `drop`, every lot bought raises it by `rise`; one lot's worth recovers every `recover` seconds.
export const TRADE = { price: { food: 0.3, timber: 0.4, stone: 0.5, iron: 0.85 } as Partial<Record<ResKey, number>>, spread: 1.6, lot: 50, drop: 0.9, rise: 1.1, recover: 25 } as const;
export const TRADE_RES: ResKey[] = ['food', 'timber', 'stone', 'iron'];
// A feast turns a full larder into loyalty.
// The army limit in companies: base, per finished barracks, per age (the Feudal Age on), and the most there can ever be (the Sword road may add `ROAD_PERK.sword.maxExtra`).
// A watchtower counts as beside the keep when it stands closer than this many tiles (the Sword road's home-guard step and the placement highlight use it).
export const TOWER_NEAR = 3.6;
export const ARMY = { base: 2, perBarracks: 2, perAge: 1, max: 14 } as const;
// Loyalty: below `low` the realm gets a nudge (and the loyalty chip warns), `riot` is where rioters start burning buildings, `fall` is how fast it must be sinking per minute to count as falling.
export const LOYALTY = { low: 40, riot: 25, fall: 2, nudgeGap: 150 } as const;
export const FEAST = { food: 150, loy: 10, gap: 120, below: 70, window: 360, step: 100 } as const; // a feast or festival within `window` s of others costs `step` more food for each
export const FAVOUR_MAX = 20; // the most loyalty feasts, festivals and favours can add together // below: a realm with a full larder holds a feast when its loyalty is under this
// Idle people become labourers: every idle person speeds building, upgrading and the cathedral's masons, up to a limit.
export const LABOUR = { per: 0.04, max: 0.4, settle: 10, idleLoy: 0.4, idleLoyMax: 10 } as const; // settlers stop coming once `settle` people are without work; idle hands past that cost loyalty
// a call-up of the levy from the keep or the cathedral: two companies of spearmen at once, paid in people and food, once in a while
export const LEVY = { companies: 2, people: 4, cost: { food: 60, timber: 20 } as Cost, gap: 240 } as const;
// sellswords hired for gold alone at a market or the keep
export const SELLSWORDS = { gold: 110, gap: 90, over: 2, roadOver: 2, siege: 260, siegeGap: 150 } as const; // may go `over` companies over the army limit (`roadOver` more on the Road of the Sword); a hired trebuchet crew costs `siege` gold
// idle gold: endowed scholars add `share` of the base learning at `price` gold a point while the treasury holds `floor` more than the masons keep;
// the treasury counts as idle past `at` (by age) for `secs` seconds, and the masons may buy stone a lot at a time every `buyGap` seconds until its price passes `buyMul`
export const ENDOW = { share: 0.2, price: 1.2, floor: 150 } as const;
export const IDLE_GOLD = { at: [600, 900, 1200, 1500], secs: 45, buyGap: 8, buyMul: 3 } as const;
// a way back after a razing: ruins are rebuilt producers first, and timber that is short is paid in stone (`stone` a timber) or gold (`gold` a timber, or a stone).
// Peace after a bad razing (at least `ruins` ruins, `share` of what stood) brings aid: rebuilding at `aid` of the price for `aidSecs`, loyalty held at `floor` for `floorSecs`, and no demands or hosts for `grace` seconds
export const RAZE = { stone: 1.5, gold: 1.2, ruins: 6, share: 0.25, aid: 0.5, aidSecs: 300, floor: 35, floorSecs: 240, grace: 300 } as const;
export const RUIN_FIRST: Partial<Record<string, number>> = { lumber: 0, farm: 1, cottage: 2, quarry: 3, mine: 3, granary: 3, market: 4 }; // the order ruins are rebuilt in (the rest after)
// the Spire's late stages: from stage `from` + 1 on, a decision at the site every `gap` seconds while the masons work (rivals answer by themselves); `card`: seconds to answer before the default comes to pass
export const SITE_EV = { from: 2, gap: [60, 90], card: 50 } as const;
// tribute: the warlord's price stops climbing after this many payments; a tributary pays a fixed sum a minute instead; walls and towers make him think twice
export const TRIBUTE = { capPaid: 3, tributary: { share: 0.15, floor: [20, 40, 60, 80], loy: 6 }, tower: 3, wall: 0.4, wallMax: 12 } as const;
// great works: a late sink for stone, timber and iron. Costs rise ×1.35 with each one built (and with the pace). road '' is open to all
export interface CivicDef { name: string; road: string; cost: Cost; max: number; desc: string; gold?: boolean; /* a charter: bought with gold alone, never the steward's or the AI's pick */ }
export const CIVIC: Record<string, CivicDef> = {
  monument: { name: 'Raise a monument', road: '', cost: { stone: 350, timber: 150 }, max: 6, desc: '+25 prestige each' },
  festival: { name: 'Hold a festival', road: '', cost: { food: 200, timber: 120, gold: 60 }, max: 99, desc: '+14 loyalty for a while' },
  bell: { name: 'Bell tower', road: 'cathedral', cost: { stone: 400, timber: 200, iron: 60 }, max: 2, desc: 'cathedral masons +10% each' },
  wing: { name: 'Library wing', road: 'learning', cost: { stone: 450, timber: 200 }, max: 3, desc: 'learning +5% each' },
  siege: { name: 'Siege works', road: 'conquest', cost: { stone: 300, timber: 200, iron: 200 }, max: 2, desc: 'your troops hit keeps +20% each' },
  guildhall: { name: 'Guildhall', road: '', cost: { stone: 450, timber: 250, gold: 300 }, max: 3, desc: '+15 gold a minute each' },
  aqueduct: { name: 'Stone aqueduct', road: '', cost: { stone: 650, timber: 200 }, max: 2, desc: '+10 homes each, and the town stays healthier' },
  charter_cathedral: { name: 'Charter of the masons\' guild', road: 'cathedral', cost: { gold: 350 }, max: 3, desc: 'cathedral masons +8% each, for good', gold: true },
  charter_learning: { name: 'Charter of the scriptorium', road: 'learning', cost: { gold: 350 }, max: 3, desc: 'learning +7% each, for good', gold: true },
  charter_conquest: { name: 'Charter of free companies', road: 'conquest', cost: { gold: 350 }, max: 2, desc: 'the army limit +1 each, for good', gold: true },
  garrison: { name: 'Hire guards for your project', road: '*', cost: { gold: 120, stone: 150 }, max: 99, desc: 'a company of hired guards holds the hill or a fort for you (over the army limit)' },
};
// The Great Cathedral: a site fee, then five stages. Masons draw each stage's bill from your stores as it arrives
// (multiplied by the match pace), so every quarry speeds them; idle labourers help them at half their usual effect. Stages 2 to 5 each ask for something first.
export const CATHEDRAL = { site: { stone: 120, timber: 60, gold: 80 } as Cost, bill: { stone: 700, timber: 240, gold: 120, iron: 160 } as Cost, // mostly stone: the stone pile is what raises a cathedral
   stageTime: 132, labour: 0.5, holdGold: 150, rivalSlow: [2.2, 1, 1] } as const; // holdGold: the most gold the player's masons ever hold back; rivalSlow: a rival's stage takes this much longer, by difficulty (Squire courts build slowly)
export interface StageGate { name: string; text: string; opts: { label: string; cost?: Cost; learning?: number; hint: string; need?: string; loy?: number }[]; }
export const CATH_STAGE_NAMES = ['Foundations', 'The masons\' lodge', 'Windows of coloured glass', 'A relic for the altar', 'Consecration'];
// each stage asks for a city task (free once it stands) or a payment; `near` counts your buildings of a kind within `r` tiles of the site
export const CATH_GATES: (StageGate | null)[] = [null,
  { name: 'The masons\' lodge', text: 'The masons need lodgings near the site.', opts: [{ label: 'House the masons', need: 'cottage:3:3', hint: 'Free once 3 of your cottages stand within 3 tiles of the cathedral' }, { label: 'Raise a lodge hut', cost: { timber: 160, stone: 60 }, hint: 'Pay for a hut on the site' }] },
  { name: 'Windows of coloured glass', text: 'The windows want glass.', opts: [{ label: 'Glass from a nearby market', need: 'market:1:3', loy: 4, hint: 'Free once one of your markets stands within 3 tiles of the site. +4 loyalty for a while' }, { label: 'Plain glass', cost: { stone: 160, timber: 100 }, hint: 'Your own glaziers, from sand and firewood' }] },
  { name: 'A relic for the altar', text: 'An altar needs a relic.', opts: [{ label: 'Lent by a monastery', need: 'monastery:1:4', hint: 'Free once a monastery of yours stands within 4 tiles of the site' }, { label: 'Buy one from a pilgrim', cost: { gold: 100 }, hint: 'A bone of a saint, they say' }] },
  { name: 'Consecration', text: 'The last stage is consecrated with a feast.', opts: [{ label: 'A great feast', cost: { food: 220, gold: 40 }, loy: 10, hint: 'The whole realm eats: +10 loyalty for a while' }, { label: 'A quiet mass', cost: { gold: 120 }, hint: 'Gold for the bishop instead' }] },
];
// The Flowering is studied in four parts. At each mark a named work is finished and the realm chooses what to make of it.
export interface WorkDef { at: number; name: string; desc: string; opts: { label: string; cost?: Cost; need?: { types: BType[]; n: number; quiet?: boolean; text: string }; hint: string }[]; }
// The Flowering is a work in four acts. The study stops at each mark until the realm chooses one of two ways to open the next act (by stores or by buildings); each way keeps its own boon.
export const WORKS: WorkDef[] = [
  { at: 0.25, name: 'The Great Library', desc: 'Every book of the valley under one roof.', opts: [{ label: 'Endow the copyists', cost: { gold: 300 }, hint: 'Learning +15%' }, { label: 'Gather the manuscripts', need: { types: ['monastery', 'university'], n: 4, text: '4 monasteries or universities' }, hint: '+6 loyalty' }] },
  { at: 0.5, name: 'The Painters\' Academy', desc: 'Masters and their pupils fill the town with colour.', opts: [{ label: 'Raise a painted hall', cost: { stone: 500, timber: 200 }, hint: '+8 loyalty' }, { label: 'Paint in a quiet abbey', need: { types: ['monastery'], n: 2, quiet: true, text: '2 monasteries with no mine, quarry or barracks beside them' }, hint: '+25 gold a minute from commissions' }] },
  { at: 0.75, name: 'The Observatory', desc: 'A tower to read the heavens.', opts: [{ label: 'Cast bronze instruments', cost: { timber: 300, iron: 150 }, hint: 'Learning +20%' }, { label: 'Teach the navigators', need: { types: ['market'], n: 3, text: '3 markets' }, hint: 'Markets +30%' }] },
];
export const ACT = { spare: 0.08 /* share of the whole study's learning that waits at a closed act */, names: ['The first lectures', 'The Great Library', 'The Painters\' Academy', 'The Observatory'] } as const;
// Road perks: what committing to a road buys. Switching drops the perk and costs loyalty for a while.
export const ROAD_PERK = { book: { uni: 0.75, learn: 0.1 }, spire: { stage: 0.85, arch: 0.7 }, sword: { unit: 0.85, perBarracks: 1, maxExtra: 2 }, switchLoy: 12 } as const;
// Calamities are announced this long ahead, with an objective to prepare.
export const CALAMITY = { warn: 100, winter: { len: 45, spoil: 0.25, spoilGranary: 0.1, eat: 1.5, eatGranary: 1.25, readyFood: 200 }, plague: { spread: 0.3, spreadNear: 0.07, sick: 30, sickNear: 15, deathEvery: 12, maxLen: 120, near: 4, deathBare: 8, maxPer5s: 2.5, cap: 0.4, capInf: 0.2, capFirst: 0.12, first: 0.5 /* the first plague of a realm spreads and kills at half this rate */ } } as const;
// Keeps, walls and towers are fortified: troops other than trebuchets do only this share of their building damage to them.
export const FORT_MUL = 0.28;
export const isFort = (t: BType) => t === 'keep' || t === 'wall' || t === 'tower';

export type UType = 'militia' | 'archers' | 'knights' | 'siege' | 'bandits' | 'brigands';
export interface UDef { name: string; desc: string; cost: Cost; time: number; hp: number; atk: number; bld: number; speed: number; range: number; food: number; gold: number; tech?: string; barracks: boolean; outlaw?: boolean; }
export const U: Record<UType, UDef> = {
  militia: { name: 'Spearmen', desc: 'Brace on dry ground to stop charges. Vulnerable to archers.', cost: { food: 45, timber: 30 }, time: 10, hp: 110, atk: 7, bld: 6, speed: 1.1, range: 1.1, food: 0.10, gold: 0.03, barracks: false },
  archers: { name: 'Archers', desc: 'Shoot from range. Cut down spearmen; ridden down by knights.', cost: { food: 35, timber: 50, gold: 35 }, time: 12, hp: 75, atk: 9, bld: 5, speed: 1.1, range: 2.4, food: 0.10, gold: 0.045, tech: 'fletching', barracks: true },
  knights: { name: 'Knights', desc: 'Fast and heavy. Scatter archers; die on spears.', cost: { food: 60, iron: 50, gold: 80 }, time: 16, hp: 200, atk: 14, bld: 9, speed: 1.8, range: 1.1, food: 0.16, gold: 0.09, tech: 'knighthood', barracks: true },
  // outlaws: never trained by anyone; they belong to no realm (owner -1) and are hostile to all
  bandits: { name: 'Bandits', desc: 'Outlaws from a camp in the wilds. They pillage farms and stores and run from a real fight.', cost: {}, time: 0, hp: 80, atk: 6, bld: 4, speed: 1.2, range: 1.1, food: 0, gold: 0, barracks: false, outlaw: true },
  brigands: { name: 'Brigands', desc: 'Bowmen squatting in old ruins. They guard what they have stolen.', cost: {}, time: 0, hp: 60, atk: 6, bld: 2, speed: 1.1, range: 2.2, food: 0, gold: 0, barracks: false, outlaw: true },
  siege: { name: 'Trebuchet', desc: 'Smashes walls and keeps from afar. Helpless against any troops.', cost: { timber: 110, iron: 50, gold: 80 }, time: 20, hp: 120, atk: 2, bld: 20, speed: 0.6, range: 5, food: 0.08, gold: 0.09, tech: 'siege_engineering', barracks: true },
};
export const SEL_HINT_MS = 14000; // the first-selection tip stays over the command bar this long
export const UNIT_ORDER: UType[] = ['militia', 'archers', 'knights', 'siege'];
// damage multiplier attacker -> defender
export const COUNTER: Record<UType, Record<UType, number>> = {
  militia: { militia: 1, archers: 0.8, knights: 0.8, siege: 1.6, bandits: 1, brigands: 0.8 },
  archers: { militia: 0.7, archers: 1, knights: 0.7, siege: 1.6, bandits: 1.6, brigands: 1 },
  knights: { militia: 1, archers: 1.15, knights: 1, siege: 1.8, bandits: 0.9, brigands: 1.7 },
  siege: { militia: 1, archers: 1, knights: 1, siege: 1, bandits: 1, brigands: 1 },
  bandits: { militia: 1, archers: 0.8, knights: 1.2, siege: 1.6, bandits: 1, brigands: 1 },
  brigands: { militia: 1.4, archers: 1, knights: 0.7, siege: 1.6, bandits: 1, brigands: 1 },
};
// ---- direct command and engagement. Stances: 0 aggressive, 1 defensive, 2 hold fire.
export const STANCES = ['Aggressive', 'Defensive', 'Hold fire'] as const;
export const STANCE_DESC = ['They chase any foe they see.', 'They fight what comes near, then return; badly hurt, they fall back to heal. Posted spearmen brace after 1.2s. Archers hold their ground and shoot from hills.', 'They do not fight unless you point at a target.'] as const;
export const COMBAT = {
  aggSight: 5, aggLeash: 8,     // aggressive: engage foes within sight, chase this far from the post
  defSight: 3.5, defLeash: 5,   // defensive: engage what comes near, then return
  raidSight: 3.2, passSight: 1.3, // while raiding / while scouting or marching home
  alarmAgg: 9, alarmDef: 6, alarmFor: 3, // idle troops answer a cry for help from a building or company this near their post, for this many seconds after the last blow
  counterPull: 1.5,             // how many tiles further a company will reach for the foe it counters
  stick: 0.8,                   // reluctance to switch targets, in tiles
  kiteAt: 1.25, kiteSpeed: 0.5, // archers give ground before melee troops, at this share of their speed
  fallback: 0.35, healed: 0.85, // defensive troops fall back to the keep below this health and return to their post above this
  spacing: 0.8, push: 0.9,      // companies closer than this are eased apart at this speed (so a blob reads as separate companies)
  musterDist: 7.5,              // rivals gather this far from a keep before storming it
  // pace of a fight: company-against-company damage is scaled by dmg, so a fight of four against four lasts about a minute and can be read and answered;
  // keeps and towers shooting at companies by fire (their fire was tuned against the old, faster fights)
  dmg: 0.45, fire: 0.53, siegePace: 0.7, // fire: keeps and towers (was 0.7); siegePace: everything around a keep or tower (engines on walls, blows in bowshot of a tower) goes at 70%, so a siege lasts long enough for walls, volleys and repositioning to tell
  formUp: 8,                    // your assault waits this far from the keep until its trebuchets have caught up
  hitToast: 20,                 // seconds between "your companies are under attack" alerts
  scoutWary: 6.5, scoutHome: 0.75, // round 7: a scout turns away from hostile companies and lairs this near, and goes home to mend below this share of its strength
  scoutFlee: 0.5,               // scouts break off and ride home below this share of their strength
  fieldHeal: 1.6,               // hp a second a battered company of yours recovers at its field rally (beside the keep: 2.5)
} as const;
// Both values are whole simulation ticks. A cycle includes its windup, one
// impact tick and recovery. Damage is still authored in points per second.
export const CADENCE = {
  militia:  { windup: 2, cycle: 6 },
  archers:  { windup: 3, cycle: 8 },
  knights:  { windup: 3, cycle: 7 },
  siege:    { windup: 6, cycle: 12 },
  bandits:  { windup: 2, cycle: 6 },
  brigands: { windup: 3, cycle: 8 },
  keep:     { windup: 3, cycle: 7 },
  tower:    { windup: 3, cycle: 7 },
} as const satisfies Record<UType | 'keep' | 'tower', {windup: number; cycle: number}>;
export const FORMATION = {
  support: 2, brace: 1.2, braceTaken: 0.72, braceMin: 40,
  loss: 1.15, supportLoss: 0.65, supportRegen: 2, restRegen: 9,
  maxPenalty: 0.18, maxNerveLoss: 0.5, chargeLoss: 20,
} as const;
// ---- tactics: ground, flanks, morale and one ability per kind of company. Numbers here; the rules in sim.ts (section "tactics").
export const TACT = {
  hillRange: 0.7, hillDmg: 1.2,          // bowmen and engines on a hill shoot further and harder
  forestCover: 0.6, forestSlow: 0.6,      // in a forest arrows find less of you; everyone moves slower
  fordSlow: 0.5, fordExposed: 1.3,        // wading a ford or crossing is slow, and a company standing in it takes more harm
  hillSlow: 0.55,
  mounted: { hillSlow: 0.4, forestSlow: 0.45, fordSlow: 0.5 },
  siege:   { hillSlow: 0.35, forestSlow: 0.4, fordSlow: 0.35 },
  flankAngle: 100, flankDmg: 1.3, flankMor: 1.5, // struck from behind or from two sides (degrees apart): more harm, and nerve goes faster
  morLoss: 0.8,                           // nerve lost for each 1% of strength lost (100 = steady)
  morRegen: 4, morRest: 10,               // nerve regained a second out of the fight; resting at a rally or the keep
  breakAt: 22, rallyAt: 65,               // below this a company breaks and runs; it stands again above this
  routeSpeed: 1.25, routeTaken: 1.25,     // a routing company runs faster but is cut down if caught
  wallTaken: 0.45,                        // a shield wall takes this share of the harm
  wallFort: 0.45,                          // ... and this share of the arrows from keeps and towers
  wallArrows: 0.6,                        // a shield wall takes only this share again of bowmen's arrows
  chargeArrows: 0.5, chargeNerve: 0.5,    // knights in a charge take this share of arrows, and lose this share of nerve
} as const;
export type AbilityId = 'wall' | 'volley' | 'charge' | 'pots';
export interface AbilityDef { id: AbilityId; name: string; short: string; desc: string; cd: number; dur: number }
/** One active ability per kind of company (outlaws have none). */
export const ABIL: Partial<Record<UType, AbilityDef>> = {
  militia: { id: 'wall', name: 'Shield wall', short: 'Wall', desc: 'They lock shields where they stand for 10 s: harm taken cut by more than half, and a cavalry charge breaks on them.', cd: 45, dur: 10 },
  archers: { id: 'volley', name: 'Volley', short: 'Volley', desc: 'Tap a spot within about four tiles: a storm of arrows strikes everything hostile there and shakes their nerve.', cd: 40, dur: 0.9 },
  knights: { id: 'charge', name: 'Charge', short: 'Charge', desc: 'For 6 s they ride much faster; the first blow lands hard and can break the foe. Never into a shield wall.', cd: 45, dur: 6 },
  siege: { id: 'pots', name: 'Fire pots', short: 'Fire', desc: 'For 12 s the trebuchet hurls burning pots: a third more harm to buildings.', cd: 50, dur: 12 },
};
export const VOLLEY = { radius: 1.6, dmg: 14, mor: 10, reach: 4.4, supp: 10, suppFire: 0.4 } // supp: a volley on a keep's or tower's wall-walk halves its fire for this many seconds as const;
export const CHARGE = { speed: 1.7, dmg: 18, mor: 26, splash: 8, reach: 6 } as const;
export const POTS = 1.35; // fire pots: harm to buildings while they burn (siege bench: keeps with two towers still hold against seven companies)
// ---- the armoury: realm-wide upgrades for every company, bought with gold and iron (the army's sink for a full purse). Each line has three tiers, one per age from the Feudal Age.
export interface ArmsDef { name: string; desc: string; tiers: Cost[]; era: number; per: number }
export const ARMS: Record<string, ArmsDef> = {
  blades: { name: 'Better spears and blades', desc: 'Spearmen and knights hit harder.', tiers: [{ iron: 30, timber: 50, gold: 60 }, { iron: 60, timber: 100, gold: 130 }, { iron: 100, timber: 160, gold: 210 }], era: 1, per: 0.12 }, // iron, or timber and gold in its place (economy pass: iron was the bottleneck)
  bows: { name: 'Fletching and bowstrings', desc: 'Archers and trebuchet crews hit harder.', tiers: [{ timber: 80, gold: 50 }, { timber: 150, gold: 110 }, { timber: 240, gold: 180 }], era: 1, per: 0.12 },
  mail: { name: 'Mail and padded coats', desc: 'Every company takes less harm from other companies.', tiers: [{ iron: 40, timber: 60, gold: 60 }, { iron: 75, timber: 120, gold: 130 }, { iron: 120, timber: 180, gold: 210 }], era: 1, per: 0.09 },
  walls: { name: 'Arrow slits and hoardings', desc: 'Your keep and towers shoot harder.', tiers: [{ stone: 90, gold: 40 }, { stone: 170, gold: 90 }, { stone: 260, gold: 150 }], era: 1, per: 0.15 },
};
export const ARMS_ORDER = Object.keys(ARMS);
// ---- outlaws: always hostile, so there is something to fight without diplomacy
export const OUTLAW = {
  camps: { small: 3, medium: 3, large: 4, grand: 7 }, ruins: { small: 2, medium: 2, large: 3, grand: 5 },
  keepDist: 8, apart: 6,                 // never this near a keep / another lair
  campHp: 420, campLoot: { gold: 80, food: 50 } as Cost, ruinLoot: { gold: 50, timber: 40 } as Cost,
  firstRaid: 170, raidEvery: [150, 230], // seconds; the first raid, then a random gap in this range per camp
  raidGrow: 480, raidMax: 4,             // one more company in each raid for every this many seconds of game time (at most raidMax)
  pillage: 28, steal: { food: 25, gold: 15 } as Cost, // seconds a raid spends at a building, and what it carries off if not driven away
  garrisonEvery: 90, respawn: 180, respawnRand: 60, // a camp replaces its guards; a destroyed camp is replaced elsewhere after 180-240 s
  // Hired border raids. A rival pays per company when the announced band sets out.
  probeEvery: [270, 330] as const, probeFirst: 120, probeGrow: 720, probeMax: 4,
  probeGold: 30, probeLead: 30,
  // a bounty on one bandit camp every few minutes: burn it in time for the reward
  bountyEvery: 180, bountyFor: 240, bountyGold: 60,
  sight: 3.2, leash: 5, flee: 0.35,
  tutorial: { hp: 22, atk: 3, loot: 30 }, // the tutorial's lone bandit scout, and the gold on him
} as const;

export interface TDef { name: string; era: number; cost: number; desc: string; excl?: string; advance?: boolean; req?: string[]; final?: boolean; }
export const TECH: Record<string, TDef> = {
  crop_rotation: { name: 'Crop Rotation', era: 0, cost: 30, desc: 'Farms yield 25% more.' },
  forestry: { name: 'Forestry', era: 0, cost: 30, desc: 'Lumber camps yield 25% more.' },
  masonry: { name: 'Masonry', era: 0, cost: 34, desc: 'Unlocks walls and watchtowers. Quarries yield 25% more.' },
  militia_drill: { name: 'Militia Drill', era: 0, cost: 30, desc: 'Spearmen are 25% tougher and hit harder.' },
  folk_moots: { name: 'Folk Moots', era: 0, cost: 34, desc: 'The people have a voice: +8 loyalty. Forbids Levy Law.', excl: 'levy_law' },
  levy_law: { name: 'Levy Law', era: 0, cost: 34, desc: 'All troops cost 25% less. Forbids Folk Moots.', excl: 'folk_moots' },
  feudalism: { name: 'Swear the Oaths', era: 0, cost: 60, desc: 'Enter the Feudal Age. Plague begins to travel the roads.', advance: true },

  iron_working: { name: 'Iron Working', era: 1, cost: 110, desc: 'Unlocks iron mines.' },
  fletching: { name: 'Fletching', era: 1, cost: 100, desc: 'Unlocks archers.' },
  guilds: { name: 'Guilds', era: 1, cost: 110, desc: 'Every market earns 20% more.' },
  herbalism: { name: 'Herbalism', era: 1, cost: 90, desc: 'Unlocks the infirmary.' },
  scriptoria: { name: 'Scriptoria', era: 1, cost: 110, desc: 'Monasteries yield 30% more learning.' },
  merchant_charter: { name: 'Merchant Charter', era: 1, cost: 120, desc: 'Markets earn 40% more. Forbids Royal Demesne.', excl: 'royal_demesne', req: ['guilds'] },
  siege_engineering: { name: 'Siege Engineering', era: 1, cost: 110, desc: 'Unlocks trebuchets, the only real answer to walls, towers and keeps. They need iron.', req: ['iron_working'] },
  royal_demesne: { name: 'Royal Demesne', era: 1, cost: 120, desc: 'Taxes bring 30% more. Forbids Merchant Charter.', excl: 'merchant_charter' },
  castle_age: { name: 'Raise the Castles', era: 1, cost: 240, desc: 'Enter the High Middle Ages. Crowded towns grow restless, and siege engines appear.', advance: true },

  knighthood: { name: 'Knighthood', era: 2, cost: 320, desc: 'Unlocks knights.', req: ['iron_working'] },
  universities: { name: 'Universities', era: 2, cost: 360, desc: 'Unlocks the university.' },
  fortification: { name: 'Stone Fortification', era: 2, cost: 320, desc: 'Keep, walls and towers gain 60% strength.', req: ['masonry'] },
  cathedral_architecture: { name: 'Cathedral Architecture', era: 2, cost: 380, desc: 'Unlocks the Great Cathedral.', req: ['masonry'] },
  scholasticism: { name: 'Scholasticism', era: 2, cost: 360, desc: 'All learning +25%. Forbids Crusading Zeal.', excl: 'crusading_zeal' },
  crusading_zeal: { name: 'Crusading Zeal', era: 2, cost: 340, desc: 'All troops hit 20% harder. Forbids Scholasticism.', excl: 'scholasticism' },
  renaissance: { name: 'Open the Gates of Learning', era: 2, cost: 700, desc: 'Enter the Renaissance. Your siege engines hit a quarter harder, and the new learning needs gold for its patrons.', advance: true },

  
  printing_press: { name: 'Printing Press', era: 3, cost: 1500, desc: 'All learning +40%.' },
  banking: { name: 'Banking', era: 3, cost: 700, desc: 'All gold income +25%.' },
  gunnery: { name: 'Master Gunners', era: 3, cost: 700, desc: 'Keep and towers shoot 30% harder.' },
  the_flowering: { name: 'The Flowering', era: 3, cost: 11600, desc: 'A golden age of learning in four acts. Complete it and the realm is yours.', req: ['printing_press'], final: true },
};
export const TECH_ORDER = Object.keys(TECH);
export const ADVANCE_NEEDS = 3; // techs of the current era before you may advance

export interface KingdomStyle { name: string; ruler: string; color: string; }
export const STYLES: KingdomStyle[] = [
  { name: 'Your Realm', ruler: 'You', color: '#3b6fd6' },
  { name: 'Wolfmark', ruler: 'Jarl Hrodgar', color: '#c8362f' },
  { name: 'Staghold', ruler: 'Duchess Isolde', color: '#3d8f4a' },
  { name: 'Port Aurel', ruler: 'Doge Marcellin', color: '#8a4fc0' },
];
export type Personality = 'warlord' | 'expansionist' | 'merchant';
export const PERSONALITY_BLURB: Record<Personality, string> = {
  warlord: 'A warlord. Builds armies first and tests the weakest neighbour.',
  expansionist: 'An expansionist. Grows wide, studies hard, strikes when far ahead.',
  merchant: 'A merchant prince. Loves pacts and gold, and builds toward a cathedral.',
};

// round 7, wars: a new war on the human gathers its first wave `first` s after the declaration; a wave `late` s past its time marches with whatever is ready (2+);
// a warning that came to nothing for `stale` s is given again; a wave beaten back regroups and comes again within `regroup` s
export const WARS = { wave: { first: 20, late: 75, stale: 240, regroup: 150, run: 240, spent: 30 } } as const;
// round 7: what makes a planned conquest achievable. works: each Siege works (great work, Sword road) adds this much to every blow on a keep.
// reach: trebuchets throw this far, beyond the fire of a keep (3.3 tiles) or a tower (3.6)
export const SIEGE = { works: 0.2, reach: 5 } as const;
// round 7: the road may be chosen from the mission page once the realm reaches chapter 3 (Prosper) or this many seconds have passed,
// so the Sword perk (cheaper companies) comes before the army is built
export const ROAD_OPEN = 240;
// round 7: the name of a reign from its time limit (the limit is a cap: a Short reign usually ends near 30 minutes, under a 40-minute limit)
export const paceName = (limit: number) => (Object.values(PACE).find(p => p.limit === limit)?.name ?? 'Standard').toLowerCase();
// round 7: saboteurs' price never outruns the buyer's purse for long: at most `incomeMins` minutes of the player's gross gold income,
// but never below `floor` + `floorEra` per age of the court struck (stallPrice in sim.ts)
export const STALL = { floor: 150, floorEra: 60, incomeMins: 3 } as const;
// round 7: a gold sink for the Sword road (any realm at war): bribe the garrison of a court you are at war with. Its keep's levy will not answer,
// up to `desert` companies within `home` tiles of its keep desert, and the gate is left unbarred: the keep loses `hp` of its full strength (never
// below `floorHp`; it mends as any building does). Price (`gold` + `perEra` x its age) x pace, `rise` dearer for each bribe of yours in the last
// `decay` seconds; one court can be bribed again after `gap` seconds.
export const BRIBE = { gold: 160, perEra: 70, rise: 0.35, decay: 300, gap: 150, desert: 1, home: 6, hp: 0.15, floorHp: 0.35 } as const;
// round 7: the courts' 'move to contain' notice comes only once the leader is this far (a Flowering begun is half; a cathedral past stage 3), and not again for gap s
export const ALLY = { minLead: 0.6, gap: 600 } as const;
// round 7: the steward's row (full homes, or stores that fill with nothing to use them) rides behind the chapter's own next objective, and leads once the stall has lasted this long (s)
// round 8: after a ruler stormed a keep it does not open another war on a rival court (nor start the late push) for this many seconds, by difficulty (Squire, Knight, King); a war already declared runs on
// a league against a race leader forms once the leader is this share of the way to victory, by difficulty (Squire never; Knight 0.7, King 0.45: the harder court gangs up earlier)
export const LEAGUE = { at: [1, 0.7, 0.2] } as const;
// how a court picks its private aim, by difficulty: the share of warlords that go for conquest (the rest build a cathedral), and the share of other courts that turn to conquest (Squire: fewer wars; King: peaceable courts join the war on a builder)
export const AIM_MIX = { warlordConquest: [0.7, 0.95, 0.7], otherConquest: [0, 0.06, 0.15], merchantCath: [0.5, 0.55, 0.7] } as const;
export const SNOW = { rest: [0, 1080, 0] } as const;
export const STEWARD_AFTER = 90;
// round 12: what the civic works give besides their price: a Guildhall `gold` a minute, an aqueduct `homes`; new works cost ×1.35 more each
export const CIVIC_FX = { guildhall: { gold: 15 }, aqueduct: { homes: 10 } } as const;
// round 12: the road nudge. From `at` seconds, with no road chosen, a row at the top of the tracker names the road your stores point to and one tap takes it; `share` of the yard (stone, iron) or `gold` idle makes it say why
export const ROAD_NUDGE = { at: 360, share: 0.3, gold: 400 } as const;
// round 12: the first stone of the cathedral is an event: a card, and this much loyalty (for a while) for the people who watch it laid
export const CATH_START = { loy: 10 } as const;
// round 12: a full larder or full yards becomes a toast with one button; `lots` is the most lots sold in one tap, down to `keep` of the cap
export const FULL_GO = { lots: 8, keep: 0.5 } as const;
// round 8: seconds between one announcement card closing and the next ordinary one opening (the loan due notice and a calamity warning no longer come back to back), and the earliest a deserters offer comes without a rival met
export const NOTICE_GAP = 25;
export const EVENT_GATE = { deserters: 480 } as const;
// round 8: the road's own bottleneck (masons short of a resource, patrons unpaid) shows after this many seconds, and outranks a 'stall a rival' row unless that rival is at RIVAL_CLOSE of winning
export const BOTTLENECK = { after: 40, pace: 0.8, rivalClose: 0.8 } as const;

// round 13: royal charters are the road's own permanent gold sink (CIVIC entries with `gold`): each costs x1.35 more than the last; `fx` is what each one adds (masons' pace, learning share, companies on the army limit); the tracker offers one when gold above its price plus `keep` lies idle
export const CHARTER = { fx: { cathedral: 0.08, learning: 0.07, conquest: 1 } as Record<string, number>, keep: 150, from: 480 } as const;
// round 13: rushing a building under construction with gold: `share` of its listed cost still to go, at least `min` gold
export const RUSH = { share: 0.6, min: 30 } as const;
// round 13: royal commissions, timed goals from minute 8 to about 18 (royal contracts follow, see CONTRACTS), one at a time (the next starts at its `at`, or `gap` s after the last ended). kind: give (pay `cost` with one tap), count (hold n finished buildings of a type),
// trades (n market trades in the window), built (n new buildings of a type). A missed one lapses and costs nothing but the reward.
export interface QuestDef { id: string; at: number; len: number; kind: 'give' | 'count' | 'trades' | 'built'; type?: BType; n: number; cost?: Cost; reward: Cost; loy: number; title: string; text: string; pic: string; }
export const QUESTS: QuestDef[] = [
  { id: 'harvest', at: 480, len: 180, kind: 'give', n: 1, cost: { food: 250 }, reward: { gold: 140, timber: 60 }, loy: 8, title: 'Harvest fair', text: 'The valley holds its harvest fair. Send 250 food to the stalls and the people will remember it.', pic: 'ev_harvest' },
  { id: 'bishop', at: 690, len: 210, kind: 'count', type: 'monastery', n: 2, reward: { gold: 160, stone: 80 }, loy: 12, title: 'The bishop visits', text: 'The bishop rides to your realm and will bless your land if a new monastery rises for his visit (two at the least).', pic: 'ev_relic' },
  { id: 'fair', at: 930, len: 180, kind: 'trades', n: 4, reward: { gold: 120, stone: 100, iron: 40 }, loy: 0, title: 'The merchants\' fair', text: 'Merchants gather at your market. Make four trades, buying or selling, before they pack their wagons.', pic: 'ev_merchant' },
];
export const QUEST_GAP = 30;
// round 14: a war party within 10 tiles of the keep holds a new commission back at most this many seconds
export const QUEST_WAIT = 120;

// round 14: touch hit radii in CSS pixels (never less than 0.85 tile): your company with nothing selected (own), with companies already selected so a ground tap beside another company still orders (ownSel), a foe or lair (foe),
// and how far from a company standing beside your building a tap may land and still take the company (nearB)
export const PICK = { own: 40, ownSel: 28, foe: 34, nearB: 30 } as const;

// round 16: random decision cards. `gap` seconds before the same card may return, `caps` the most times one card may come in a reign, `kin` the cards of one family
// (a second card of the family just after one of it is `kinMul` as likely), and every card must offer at least one choice the player can take now.
export const EVENT_RULES = { gap: 600, caps: { fire: 2, wolves: 2, bandits: 3, troupe: 3, tourney: 3, comet: 2, v_guilds: 2, v_free_company: 2, v_saboteur: 2, v_envoy: 2, v_voyage: 2 } as Record<string, number>, kin: [['tourney', 'troupe', 'spring', 'comet', 'harvest'], ['merchant', 'masons', 'smugglers']] as string[][], kinMul: 0.35 } as const;

// round 16: the defenders' window. A keep's gate and outer works hold `secs` seconds after the first blow on a whole keep, taking only `mul` of the damage (a gate phase: sally out, mend, bring companies home);
// the realm is warned when hostile trebuchets come within `engines` tiles of its keep, or a host of `host` companies within `hostNear` tiles, once per `gap` seconds
export const GATE = { secs: 30, mul: 0.4, engines: 16, host: 4, hostNear: 14, gap: 120 } as const;

// round 16: the early economy. lumber: a lumber camp's yield multiplier (all realms), woodlot: the keep's own timber a second (was 0.25), buy: a realm with this much gold plus 150 an age buys the lot of timber or stone it is shortest of (under 160), market: Guilds' share on every market (the market itself needs no study now)
export const ECON16 = { lumber: 1.2, woodlot: 0.35, buy: 450, guilds: 1.2 } as const;

// round 16: the late race. From `from` seconds every realm's cathedral masons and scholars gain `per` a minute (at most `max`), so a race that two courts hold level for an hour is finished, not left to a prestige count
export const LATE = { from: 1740, per: [0.01, 0.03, 0.04], max: [0.15, 0.6, 0.8] } as const;
// round 16: rivals that answer the human's road, by difficulty (Squire, Knight, King).
// cathRaid: from this stage of the human's cathedral a rival's raids go for the site first (Squire never); towers: how many towers a rival keeps once the human is on the Sword road or has taken a keep;
// pile: seconds after one court declares on the human that a second warlike court joins it (0 never); counter: the chance a new company is the counter to the foe's commonest kind (King: always);
// siteRaid: the chance that a decision at the human's cathedral site is a raid on it; home: the share of its army a rival keeps at its keep while a human on the Sword road is at war with it; push: the minute from which a ruler bent on conquest makes its last push; pact: rivals sign pacts with each other against a conquering human (King); ally: a court whose ally is attacked by the human joins the war (King)
export const ANSWER = { cathRaid: [99, 3, 1], towers: [0, 2, 4], pile: [0, 0, 150], counter: [0, 0.5, 1], push: [35, 29, 26], home: [0, 0, 0.4], siteRaid: [0, 0.15, 0.4], pact: [0, 0, 1], ally: [0, 0, 1] } as const;

// round 16: a rival's learning rate against the human, by difficulty (Squire courts study slowly, so a Squire human on the Sword or the Spire is not outstudied)
export const RIVAL_LEARN = [0.85, 1, 1] as const;
// round 16: with a human in the game (not in the AI-only balance runs) a Squire court builds and studies still more slowly: its cathedral stages take x2 longer, its learning x0.8.
// A King court does both faster, or a careful human wins most peaceful reigns
export const WITH_HUMAN = { slow: [2, 1, 0.78], learn: [0.8, 1, 1.3] } as const;

// ---- siege supply: a trebuchet carries `shots`; with a company of spearmen or archers within `near` tiles and no foe within `foe`,
// it reloads where it stands in `reload` seconds (a keep or barracks reloads it at once). `fetch`: how far a rival will call foot troops over for that.
export const SUPPLY = { shots: 40, reload: 12, near: 2, foe: 4, fetch: 7 } as const;
// ---- rivals in a fight: a company of theirs on a raid or assault falls back below this share of its strength, heals and returns (by difficulty);
// on King a hurt company is rotated out sooner while `rotateWith` fresh comrades stand near, and they strike the weakest foe in reach (`focus` tiles of preference)
export const RIVALS = { heal: 4 /* their field rally mends this many times as fast, or an assault loses its escort */, back: 0.5, hurt: [0.25, 0.3, 0.3], rotate: 0.5, rotateWith: 2, focus: 1.5 } as const;
// ---- raiding: an enemy company beside an undefended workplace stops its work and after `secs` carries off goods; troops within `guard` or a
// tower or keep within `tower` tiles prevent it. A place just looted is safe for `rest` seconds. Rivals at war send a raid party every
// `every` seconds (by difficulty) of `party` companies, gone for at most `out` seconds
export const RAID = { reach: 1.5, secs: 10, guard: 3, tower: 3.6, rest: 90, every: [480, 260, 150], party: [1, 2, 3], out: 90,
  goods: { farm: ['food', 40], lumber: ['timber', 40], quarry: ['stone', 35], mine: ['iron', 25], market: ['gold', 45], monastery: ['gold', 25], university: ['gold', 40] } as Partial<Record<BType, [ResKey, number]>>,
  perEra: 0.5 } as const;
// ---- fealty: a realm whose field army is broken (`army` companies or fewer besides engines, or strength under `weak` of the conqueror's) and whose
// keep is under `keep` of its strength offers to swear fealty. A vassal pays `tribute` of its income; if the lord's army falls under `revolt` of the
// vassal's (after `settle` seconds), it rises `warn` seconds later. `again`: seconds before a refused oath is offered again
export const FEALTY = { keep: 0.3, army: 2, weak: 0.4, tribute: 0.2, revolt: 0.6, settle: 180, warn: 60, again: 240, hold: 0.1 } as const;
// ---- age boons: entering an age, the realm swears to one of two permanent gifts. A card left alone for `wait` s is decided for you.
export interface BoonDef { era: number; name: string; desc: string; art: string }
export const BOONS: Record<string, BoonDef> = {
  levy: { era: 1, name: 'Oath of the Levy', desc: 'A free barracks to place, and 2 companies of spearmen at once.', art: 'tech_militia_drill' },
  charter: { era: 1, name: 'Market Charter', desc: 'Every market earns 20% more, and one market to place for free.', art: 'tech_merchant_charter' },
  castles: { era: 2, name: 'Castellans', desc: 'Walls and watchtowers cost 40% less. Your keep is 25% tougher.', art: 'tech_fortification' },
  guild: { era: 2, name: 'Guild Rights', desc: 'A free building specialisation now, and another every 3 minutes.', art: 'tech_guilds' },
  army: { era: 3, name: 'Standing Army', desc: '2 companies at once, room for 2 more, and training 20% faster.', art: 'tech_knighthood' },
  patron: { era: 3, name: 'Patronage', desc: 'Stores hold 600 more of each good, and studies go 15% faster.', art: 'tech_printing_press' },
};
export const BOON_FX = { wait: 180, market: 0.2, wall: 0.6, keep: 1.25, spec: 180, specMax: 2, companies: 2, train: 1.2, store: 600, study: 0.15 } as const;
// ---- an empty treasury: seconds unpaid before each stage, and what each stage costs in loyalty. Warned `warn` s ahead.
export const ARREARS = { warn: 90, at: [10, 60, 150], loy: [5, 10, 15] } as const;
// ---- fed townhouses, per minute each: what they eat and what they pay while fed. Below `empty` food they go hungry until there is `refill` again.
export const TOWNHOUSE = { eat: 12, gold: 10, learn: 8, empty: 20, refill: 80 } as const;
// ---- royal contracts: from `from` s, every `every` s a card offers one of two, raced against a named rival. Costs rise by `rise` of the first price with each card.
export const CONTRACT = { from: 1050, every: 140, offer: 60, rise: 0.2, len: [150, 130, 115], rushSecs: 150, loy: 12 } as const;
export const RUSH_FX = { masons: 1.3, learn: 0.25, train: 1.3 } as const;
export type PerkId = 'spec' | 'speed' | 'loy' | 'veteran';
export const PERKS: Record<PerkId, string> = { spec: 'a free building specialisation', speed: '150s of royal favour: masons +30%, learning +25%, training +30%', loy: '+12 loyalty for a while', veteran: 'a veteran company' };
export interface ContractDef { id: string; kind: 'give' | 'built' | 'trades'; type?: BType; n: number; cost?: Cost; perk: PerkId; title: string; text: string; pic: string }
export const CONTRACTS: ContractDef[] = [
  { id: 'c_glass', kind: 'give', n: 1, cost: { stone: 250, timber: 150 }, perk: 'spec', title: 'The guild hall', text: 'The guildmasters will send their best hands to whoever builds them a hall.', pic: 'ev_masons' },
  { id: 'c_bread', kind: 'give', n: 1, cost: { food: 220 }, perk: 'veteran', title: 'Bread for old soldiers', text: 'A band of veterans will follow the lord who feeds them.', pic: 'ev_deserters' },
  { id: 'c_loan', kind: 'give', n: 1, cost: { gold: 300 }, perk: 'speed', title: 'The crown\'s loan', text: 'The king over the water wants gold, and repays in craftsmen and clerks.', pic: 'ev_merchant' },
  { id: 'c_lodging', kind: 'built', type: 'cottage', n: 3, perk: 'loy', title: 'Pilgrims on the road', text: 'A company of pilgrims asks for lodging. Raise new cottages and they will settle.', pic: 'ev_wanderers' },
  { id: 'c_fields', kind: 'built', type: 'farm', n: 2, perk: 'veteran', title: 'Land for veterans', text: 'Old soldiers ask for new farms to work, and offer their swords in return.', pic: 'ev_harvest' },
  { id: 'c_fair', kind: 'trades', n: 4, perk: 'speed', title: 'The merchants\' fair', text: 'Merchants gather at your market. Trade with them before they pack their wagons.', pic: 'ev_merchant' },
  { id: 'c_iron', kind: 'give', n: 1, cost: { iron: 120, timber: 120 }, perk: 'loy', title: 'A great bell', text: 'The bishop wants a bell for the valley. The people will love whoever casts it.', pic: 'ev_relic' },
];
// ---- replay value: rival rulers, house signatures, weekly decrees ----
/** A ruler's one felt trait. Plain multipliers the simulation reads: bld (harm to buildings), speed (march), cost and hp (companies),
 *  food/timber/gold/learning (yields), fort (keep and tower strength), mason (cathedral pace), rel (how they feel about you at the start). */
export interface RulerDef { name: string; p: Personality; color: string; trait: string; desc: string; counter: string; lines: [meet: string, war: string, peace: string];
  bld?: number; speed?: number; cost?: number; hp?: number; food?: number; timber?: number; gold?: number; learning?: number; fort?: number; mason?: number; rel?: number; }
export const RULERS: Record<string, RulerDef> = {
  hrodgar: { name: 'Jarl Hrodgar', p: 'warlord', color: '#c8362f', trait: 'Wall-breaker', desc: 'His companies do 25% more harm to buildings.', counter: 'Meet him in the field, away from your walls.', bld: 1.25,
    lines: ['"Fine houses. They will burn well."', '"I have axes for every door you own."', '"Keep your roof. For now."'] },
  brenna: { name: 'Brenna Redmane', p: 'warlord', color: '#d9661f', trait: 'Hard riders', desc: 'Her companies march 18% faster.', counter: 'Raise a watchtower and keep spearmen at home.', speed: 1.18,
    lines: ['"You will hear us late."', '"Run if you like. We are faster."', '"The horses need rest. So do you."'] },
  otmar: { name: 'Margrave Otmar', p: 'warlord', color: '#8f2436', trait: 'Cheap levies', desc: 'His companies cost 25% less but have 15% less health.', counter: 'Hold with archers and walls; his men break early.', cost: 0.75, hp: 0.85,
    lines: ['"Men are cheaper than you think."', '"I can lose two for your one."', '"Peace costs me nothing. Pay me anyway."'] },
  isolde: { name: 'Duchess Isolde', p: 'expansionist', color: '#3d8f4a', trait: 'Full barns', desc: 'Her farms and woodcutters yield 20% more.', counter: 'Raid her fields before the barns fill.', food: 1.2, timber: 1.2,
    lines: ['"There is room in this valley. Mostly mine."', '"My barns can outlast your courage."', '"Let us both get on with the harvest."'] },
  aveline: { name: 'Queen Aveline', p: 'expansionist', color: '#1f8a80', trait: 'Patron of scholars', desc: 'Her scholars learn 20% faster.', counter: 'Press her before The Flowering.', learning: 1.2,
    lines: ['"Have you read anything lately?"', '"You force me to close my books."', '"Good. I was in the middle of a chapter."'] },
  corwin: { name: 'Thane Corwin', p: 'expansionist', color: '#7d8a2c', trait: 'Stone-bound', desc: 'His keep and towers are 35% stronger.', counter: 'Bring trebuchets.', fort: 1.35,
    lines: ['"My grandfather built these walls thick."', '"Come and knock. Bring a big fist."', '"The gate closes. Quietly, this time."'] },
  marcellin: { name: 'Doge Marcellin', p: 'merchant', color: '#8a4fc0', trait: 'Deep purse', desc: 'His realm earns 30% more gold.', counter: 'Sign a pact, or burn his markets.', gold: 1.3,
    lines: ['"Everything in this valley has a price."', '"War is so wasteful. Yours will be."', '"Excellent. Trade may resume."'] },
  oda: { name: 'Mistress Oda', p: 'merchant', color: '#b04a8e', trait: 'Master masons', desc: 'Her cathedral rises 25% faster.', counter: 'Strike the site while it is still low.', mason: 1.25,
    lines: ['"God likes a tall roof. So do I."', '"You would fight a woman building a church?"', '"Back to work, all of us."'] },
  lucan: { name: 'Lord Lucan', p: 'merchant', color: '#b8892a', trait: 'Silver tongue', desc: 'He starts friendly (+30), but his soldiers have 15% less health.', counter: 'Befriend him early, or take him first.', rel: 30, hp: 0.85,
    lines: ['"My dear neighbour! We shall be such friends."', '"I am wounded. Truly. To arms."', '"You see? Friends again."'] },
};
export type RulerId = string;
export const rulerOf = (k: { trait?: RulerId } | null | undefined): RulerDef | undefined => k?.trait ? RULERS[k.trait] : undefined;
const FACE: Record<Personality, number> = { warlord: 1, expansionist: 2, merchant: 3 };
/** Which of the three ruler portraits (and keep banners) a court uses. Older and multiplayer realms go by colour. */
export const faceOf = (k: { trait?: RulerId; color: string }) => rulerOf(k) ? FACE[rulerOf(k)!.p] : STYLES.findIndex(x => x.color === k.color);

// One signature for each house (the human realm, single player only).
export const HOUSE_SIG = {
  muster: { companies: 2 },              // Rowan Vale: free spearmen, once in each age
  shields: 0.6,                          // Ironfell: share of arrow and bolt harm its spearmen take
  bows: { gold: 90, gap: 150 },          // Greyhaven: hired crossbows (archers) at once, no barracks or study
  wardens: 6,                            // Larkmere: how far its spearmen see (others see 4)
} as const;

// Weekly decrees: one rule, the same for every realm, shown before the reign and during it.
export const DECREES = {
  lean: { name: 'Lean Year', rule: 'Farms give 30% less food, for every realm.' },
  winter: { name: 'Iron Winter', rule: 'Everyone marches 25% slower. Mines and quarries give 20% more.' },
  nowalls: { name: 'No Walls', rule: 'No realm may build walls or watchtowers.' },
  opengold: { name: 'Open Gold', rule: 'Every realm starts with 150 more gold and earns 30% more.' },
  peace: { name: 'King\'s Peace', rule: 'No realm may declare war for the first 15 minutes.' },
  night: { name: 'Long Night', rule: 'Every lookout sees 2 tiles less far.' },
  quills: { name: 'Year of Quills', rule: 'All learning is 40% faster. Every realm earns 25% less gold.' },
} as const;
export type Decree = keyof typeof DECREES;
export const DECREE_FX = { lean: 0.7, march: 0.75, ore: 1.2, gold: 150, goldMul: 1.3, peace: 900, night: 2, quills: 1.4, quillGold: 0.75 } as const;
