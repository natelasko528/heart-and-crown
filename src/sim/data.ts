// Static game data: terrain, districts, troops, technologies. All numbers live here.
export const T = { GRASS: 0, FERTILE: 1, FOREST: 2, HILL: 3, WATER: 4, FORD: 5 } as const;
export type ResKey = 'food' | 'timber' | 'stone' | 'iron' | 'gold';
export const RES: ResKey[] = ['food', 'timber', 'stone', 'iron', 'gold'];
export type Cost = Partial<Record<ResKey, number>>;
export const DT = 0.2; // fixed simulation step, seconds
export const MATCH_LIMIT = 45 * 60;
export const PACE = { short: { pace: 0.85, limit: 40 * 60, name: 'Short' }, standard: { pace: 1.5, limit: 60 * 60, name: 'Standard' }, long: { pace: 2.6, limit: 110 * 60, name: 'Long' } } as const;
export const EDICTS: Record<string, { name: string; desc: string }> = {
  none: { name: 'No edict', desc: 'The realm runs as it will.' },
  harvest: { name: 'Harvest Edict', desc: 'Farms +25%. Learning −20%.' },
  fairs: { name: 'Market Fairs', desc: 'All gold income +25%. Lumber camps −20%.' },
  scholars: { name: 'Scholars\' Peace', desc: 'Learning +25%. Troops hit 20% softer.' },
  works: { name: 'Great Works', desc: 'Lumber camps and quarries +20%. Gold income −20%.' },
  war: { name: 'War Footing', desc: 'Troops hit 20% harder and train faster. Loyalty −8.' },
};
export const ERA_NAMES = ['Dark Age', 'Feudal Age', 'High Middle Ages', 'Renaissance'];

export type BType = 'keep' | 'cottage' | 'farm' | 'lumber' | 'quarry' | 'mine' | 'market' | 'monastery'
  | 'barracks' | 'wall' | 'tower' | 'granary' | 'infirmary' | 'university' | 'cathedral';

export interface BDef {
  name: string; plural: string; desc: string; cost: Cost; time: number; hp: number; workers: number;
  era: number; tech?: string; on: 'land' | 'hill'; unique?: boolean; out?: ResKey | 'learning'; housing?: number;
}
export const B: Record<BType, BDef> = {
  keep: { name: 'Keep', plural: 'Keep', desc: 'Your seat. If it falls, your reign ends.', cost: {}, time: 0, hp: 3200, workers: 0, era: 0, on: 'land', unique: true, housing: 8 },
  cottage: { name: 'Cottage', plural: 'Cottages', desc: 'Homes for 6 people. Happier beside markets and monasteries, miserable beside mines, quarries and barracks.', cost: { timber: 30 }, time: 8, hp: 240, workers: 0, era: 0, on: 'land', housing: 6 },
  farm: { name: 'Farm', plural: 'Farms', desc: 'Grows food. Best on rich soil, beside water and beside other farms.', cost: { timber: 25 }, time: 8, hp: 260, workers: 2, era: 0, on: 'land', out: 'food' },
  lumber: { name: 'Lumber Camp', plural: 'Lumber camps', desc: 'Cuts timber. Yield grows with every forest tile around it.', cost: { timber: 20 }, time: 8, hp: 260, workers: 2, era: 0, on: 'land', out: 'timber' },
  quarry: { name: 'Quarry', plural: 'Quarries', desc: 'Cuts stone. Must sit on a hill; better with more hills around.', cost: { timber: 40 }, time: 10, hp: 320, workers: 3, era: 0, on: 'hill', out: 'stone' },
  mine: { name: 'Iron Mine', plural: 'Mines', desc: 'Digs iron from a hill. Nearby cottages hate the noise.', cost: { timber: 50, stone: 30 }, time: 12, hp: 320, workers: 3, era: 1, tech: 'iron_working', on: 'hill', out: 'iron' },
  market: { name: 'Market', plural: 'Markets', desc: 'Earns gold from every cottage around it. Walls beside it choke the trade roads. A fourth market and beyond earn half.', cost: { timber: 60, stone: 40 }, time: 14, hp: 320, workers: 2, era: 1, tech: 'guilds', on: 'land', out: 'gold' },
  monastery: { name: 'Monastery', plural: 'Monasteries', desc: 'Produces learning. Loves quiet woods and water; hates mines, quarries and barracks.', cost: { timber: 50, stone: 40 }, time: 14, hp: 350, workers: 2, era: 0, on: 'land', out: 'learning' },
  barracks: { name: 'Barracks', plural: 'Barracks', desc: 'Lets you field 2 more companies and train better troops.', cost: { timber: 60, stone: 30 }, time: 12, hp: 420, workers: 1, era: 0, on: 'land' },
  wall: { name: 'Wall', plural: 'Walls', desc: 'Blocks enemy companies until broken. Cheap, but strangles nearby markets.', cost: { stone: 20 }, time: 5, hp: 520, workers: 0, era: 0, tech: 'masonry', on: 'land' },
  tower: { name: 'Watchtower', plural: 'Watchtowers', desc: 'Sees far and shoots attackers within 3 tiles.', cost: { stone: 45, timber: 30 }, time: 10, hp: 480, workers: 0, era: 0, tech: 'masonry', on: 'land' },
  granary: { name: 'Granary', plural: 'Granaries', desc: 'Stores 250 more food, and in a hard winter less of it spoils and the fields suffer less.', cost: { timber: 50, stone: 20 }, time: 10, hp: 320, workers: 0, era: 0, on: 'land' },
  infirmary: { name: 'Infirmary', plural: 'Infirmaries', desc: 'Herbalists who halve the toll of plague.', cost: { timber: 60, stone: 40, gold: 30 }, time: 12, hp: 320, workers: 1, era: 1, tech: 'herbalism', on: 'land' },
  university: { name: 'University', plural: 'Universities', desc: 'Much learning, for a salary in gold. Better beside monasteries and other colleges.', cost: { timber: 100, stone: 150, gold: 140 }, time: 20, hp: 420, workers: 3, era: 2, tech: 'universities', on: 'land', out: 'learning' },
  cathedral: { name: 'Great Cathedral', plural: 'Cathedral', desc: 'Five stages, each asking for something of its own; the masons build them from your stores as stone, timber, gold and iron arrive, so every quarry speeds them. Finish it and the realm is yours. Every rival will see it rising. Must stand four tiles from your keep, so guard it.', cost: { stone: 420, timber: 140, gold: 340, iron: 50 }, time: 70, hp: 1300, workers: 0, era: 2, tech: 'cathedral_architecture', on: 'land', unique: true },
};
export const BUILD_ORDER: BType[] = ['cottage', 'farm', 'lumber', 'quarry', 'monastery', 'granary', 'barracks', 'wall', 'tower', 'mine', 'market', 'infirmary', 'university', 'cathedral'];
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
    { name: 'Market garden', era: 1, cost: { timber: 70, stone: 60, gold: 30 }, time: 14, mul: 1.15, workers: 2, desc: 'food +15%, +8 gold a minute', extra: { gold: 8 } }],
  lumber: [{ name: 'Lumber camp', era: 0, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Sawmill', era: 1, cost: { timber: 40, stone: 90, gold: 40 }, time: 14, mul: 1.5, workers: 3, need: 'forest3', desc: 'timber +50%' },
    { name: 'Charcoal burners', era: 1, cost: { timber: 40, stone: 90, gold: 40 }, time: 14, mul: 1.1, workers: 2, desc: 'timber +10%, +6 iron a minute', extra: { iron: 6 } }],
  quarry: [{ name: 'Quarry', era: 0, cost: {}, time: 0, mul: 1, workers: 3 },
    { name: 'Deep cut', era: 1, cost: { timber: 110, stone: 40, gold: 40 }, time: 14, mul: 1.5, workers: 4, need: 'masonry', desc: 'stone +50%' },
    { name: 'Masons\' yard', era: 1, cost: { timber: 110, stone: 40, gold: 40 }, time: 14, mul: 1.15, workers: 3, desc: 'stone +15%, +8 gold a minute for dressed stone', extra: { gold: 8 } }],
  mine: [{ name: 'Iron mine', era: 1, cost: {}, time: 0, mul: 1, workers: 3 },
    { name: 'Deep shaft', era: 1, cost: { timber: 120, stone: 100, gold: 50 }, time: 14, mul: 1.5, workers: 4, desc: 'iron +50%' },
    { name: 'Smelter', era: 1, cost: { timber: 120, stone: 100, gold: 50 }, time: 14, mul: 1.15, workers: 3, desc: 'iron +15%, +8 gold a minute', extra: { gold: 8 } }],
  market: [{ name: 'Market', era: 1, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Market hall', era: 1, cost: { timber: 120, stone: 130, gold: 80 }, time: 16, mul: 1.4, workers: 3, need: 'cottages3', desc: 'gold +40%' },
    { name: 'Exchange', era: 1, cost: { timber: 120, stone: 130, gold: 80 }, time: 16, mul: 1.1, workers: 2, desc: 'gold +10%, every trade 10% better', extra: { trade: 0.1 } }],
  monastery: [{ name: 'Monastery', era: 0, cost: {}, time: 0, mul: 1, workers: 2 },
    { name: 'Scriptorium', era: 1, cost: { timber: 90, stone: 150, gold: 80 }, time: 16, mul: 1.4, workers: 3, need: 'quiet', desc: 'learning +40%' },
    { name: 'Hospice', era: 1, cost: { timber: 90, stone: 150, gold: 80 }, time: 16, mul: 1.1, workers: 2, desc: 'learning +10%, +3 loyalty, keeps plague off homes within 4 tiles', extra: { loyalty: 3, hospice: true } }],
  cottage: [{ name: 'Cottage', era: 0, cost: {}, time: 0, mul: 1, workers: 0, housing: 6 },
    { name: 'Townhouse', era: 1, cost: { timber: 70, stone: 50 }, time: 10, mul: 1, workers: 0, housing: 8, loy: 2, need: 'market_or_holy', desc: '8 homes, loyalty score +2' },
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
export const TRADE = { price: { food: 0.3, timber: 0.4, stone: 0.5, iron: 0.85 } as Partial<Record<ResKey, number>>, spread: 2, lot: 50, drop: 0.9, rise: 1.1, recover: 25 } as const;
export const TRADE_RES: ResKey[] = ['food', 'timber', 'stone', 'iron'];
// A feast turns a full larder into loyalty.
export const FEAST = { food: 150, loy: 10, gap: 120 } as const;
// Idle people become labourers: every idle person speeds building, upgrading and the cathedral's masons, up to a limit.
export const LABOUR = { per: 0.04, max: 0.4, settle: 10, idleLoy: 0.4, idleLoyMax: 10 } as const; // settlers stop coming once `settle` people are without work; idle hands past that cost loyalty
// a call-up of the levy from the keep or the cathedral: two companies of spearmen at once, paid in people and food, once in a while
export const LEVY = { companies: 2, people: 4, cost: { food: 60, timber: 20 } as Cost, gap: 240 } as const;
// sellswords hired for gold alone at a market or the keep
export const SELLSWORDS = { gold: 110, gap: 90, over: 2 } as const; // may go this many companies over the army limit
// storage: timber, stone and iron stop piling up at a cap that grows with the age and with every granary (its yard stores goods too)
export const STORE = { base: [400, 700, 1000, 1400], perGranary: 300, toastGap: 240 /* at most one "stores full" toast in this many seconds, and only when another good fills up */ } as const;
// tribute: the warlord's price stops climbing after this many payments; a tributary pays a fixed sum a minute instead; walls and towers make him think twice
export const TRIBUTE = { capPaid: 3, tributary: { gold: 8, perEra: 4, loy: 6, share: 0.15 /* or this share of the tributary's gross gold income, whichever is more */ }, tower: 3, wall: 0.4, wallMax: 12 } as const;
// rivals at war (ai.ts). warBy: on King a rival declares war on a human nobody has fought yet by this minute (0 = never forced), and that first wave
// marches with firstWave companies at least. push: the late conquest push (from min minutes, with engines trebuchets and army companies, gap s apart);
// it never marches on a realm bound to it by a deal (truce, tributary, marriage, paid tribute, pact). If the race leader is the human and so bound,
// it may break the deal, but announces it oathWarn s ahead: renewing costs renewMul x the next tribute and buys renewTruce s; a friendly court
// (relations >= allyRel, or pact/marriage) joins in for allyGold. It holds off a realm whose army x ratio + deterrence x deter outweighs its own.
// round 6, wave: a new war on the human gathers its first wave first s after the declaration; a wave late s past its time marches with whatever is ready (2+);
// a warning that came to nothing for stale s is given again; a wave beaten back regroups and comes again within regroup s
export const WARS = { warBy: [0, 0, 16], firstWave: 4, wave: { first: 20, late: 75, stale: 240, regroup: 150 }, push: { min: 35, engines: 2, army: 5, gap: 240, leader: 0.45, ratio: 0.8, deter: 4, oathWarn: 150, renewMul: 1.5, renewTruce: 360, allyRel: 25, allyGold: 120 } } as const;
// great works: a late sink for stone, timber and iron. Costs rise ×1.35 with each one built (and with the pace). road '' is open to all
export interface CivicDef { name: string; road: string; cost: Cost; max: number; desc: string; }
export const CIVIC: Record<string, CivicDef> = {
  monument: { name: 'Raise a monument', road: '', cost: { stone: 350, timber: 150 }, max: 6, desc: '+25 prestige each' },
  festival: { name: 'Hold a festival', road: '', cost: { food: 200, timber: 120, gold: 60 }, max: 99, desc: '+14 loyalty for a while' },
  bell: { name: 'Bell tower', road: 'cathedral', cost: { stone: 400, timber: 200, iron: 60 }, max: 2, desc: 'cathedral masons +10% each' },
  wing: { name: 'Library wing', road: 'learning', cost: { stone: 300, timber: 250 }, max: 3, desc: 'learning +5% each' },
  siege: { name: 'Siege works', road: 'conquest', cost: { timber: 300, iron: 150 }, max: 2, desc: 'your troops hit keeps +20% each' },
  garrison: { name: 'Hire guards for your project', road: '*', cost: { gold: 120, stone: 150 }, max: 99, desc: 'a company of hired guards holds the hill or a fort for you (over the army limit)' },
};
// The Great Cathedral: a site fee, then five stages. Masons draw each stage's bill from your stores as it arrives
// (multiplied by the match pace), so every quarry speeds them; idle labourers help them at half their usual effect. Stages 2 to 5 each ask for something first.
export const CATHEDRAL = { site: { stone: 120, timber: 60, gold: 80 } as Cost, bill: { stone: 1000, timber: 240, gold: 220, iron: 70 } as Cost, // mostly stone: the stone pile is what raises a cathedral
   stageTime: 125, labour: 0.5 } as const;
export interface StageGate { name: string; text: string; opts: { label: string; cost?: Cost; learning?: number; hint: string; need?: string; loy?: number }[]; }
export const CATH_STAGE_NAMES = ['Foundations', 'The masons\' lodge', 'Windows of coloured glass', 'A relic for the altar', 'Consecration'];
// each stage asks for a city task (free once it stands) or a payment; `near` counts your buildings of a kind within `r` tiles of the site
export const CATH_GATES: (StageGate | null)[] = [null,
  { name: 'The masons\' lodge', text: 'The masons need lodgings near the site.', opts: [{ label: 'House the masons', need: 'cottage:3:3', hint: 'Free once 3 of your cottages stand within 3 tiles of the cathedral' }, { label: 'Raise a lodge hut', cost: { timber: 160, stone: 60 }, hint: 'Pay for a hut on the site' }] },
  { name: 'Windows of coloured glass', text: 'The windows want glass.', opts: [{ label: 'Glass from a nearby market', need: 'market:1:3', loy: 4, hint: 'Free once one of your markets stands within 3 tiles of the site. +4 loyalty for a while' }, { label: 'Plain glass', cost: { stone: 160, timber: 100 }, hint: 'Your own glaziers, from sand and firewood' }] },
  { name: 'A relic for the altar', text: 'An altar needs a relic.', opts: [{ label: 'Lent by a monastery', need: 'monastery:1:4', hint: 'Free once a monastery of yours stands within 4 tiles of the site' }, { label: 'Buy one from a pilgrim', cost: { gold: 150 }, hint: 'A bone of a saint, they say' }] },
  { name: 'Consecration', text: 'The last stage is consecrated with a feast.', opts: [{ label: 'A great feast', cost: { food: 220, gold: 60 }, loy: 10, hint: 'The whole realm eats: +10 loyalty for a while' }, { label: 'A quiet mass', cost: { gold: 200 }, hint: 'Gold for the bishop instead' }] },
];
// The Flowering is studied in four parts. At each mark a named work is finished and the realm chooses what to make of it.
export interface WorkDef { at: number; name: string; desc: string; opts: { label: string; cost?: Cost; hint: string }[]; }
export const WORKS: WorkDef[] = [
  { at: 0.3, name: 'The Great Library', desc: 'Every book of the valley under one roof.', opts: [{ label: 'Endow its copyists', cost: { gold: 150 }, hint: 'Learning +15%' }, { label: 'Open it to the people', hint: '+6 loyalty' }] },
  { at: 0.6, name: 'The Painters\' Academy', desc: 'Masters and their pupils fill the town with colour.', opts: [{ label: 'Fresco every church', cost: { gold: 120, stone: 120 }, hint: '+8 loyalty' }, { label: 'Paint for princes', hint: '+25 gold a minute from commissions' }] },
  { at: 0.85, name: 'The Observatory', desc: 'A tower to read the heavens.', opts: [{ label: 'Chart the heavens', cost: { timber: 150, iron: 80 }, hint: 'Learning +20%' }, { label: 'Teach the navigators', hint: 'Markets +30%' }] },
];
// Road perks: what committing to a road buys. Switching drops the perk and costs loyalty for a while.
export const ROAD_PERK = { book: { uni: 0.75, learn: 0.1 }, spire: { stage: 0.85, arch: 0.7 }, sword: { unit: 0.85, perBarracks: 1, maxExtra: 2 }, switchLoy: 12 } as const;
// Calamities are announced this long ahead, with an objective to prepare.
export const CALAMITY = { warn: 100, winter: { len: 45, spoil: 0.25, spoilGranary: 0.1, eat: 1.5, eatGranary: 1.25, readyFood: 200 }, plague: { spread: 0.3, spreadNear: 0.07, sick: 30, sickNear: 15, deathEvery: 12, maxLen: 120, near: 4, first: 0.5 /* the first plague of a realm spreads and kills at half this rate */, coverOk: 0.75, bareOk: 2 /* advice: an infirmary is enough once this share of the homes, or all but this many, lie within its reach */ } } as const;
// Keeps, walls and towers are fortified: troops other than trebuchets do only this share of their building damage to them.
export const FORT_MUL = 0.28;
export const isFort = (t: BType) => t === 'keep' || t === 'wall' || t === 'tower';

export type UType = 'militia' | 'archers' | 'knights' | 'siege' | 'bandits' | 'brigands';
export interface UDef { name: string; desc: string; cost: Cost; time: number; hp: number; atk: number; bld: number; speed: number; range: number; food: number; gold: number; tech?: string; barracks: boolean; outlaw?: boolean; }
export const U: Record<UType, UDef> = {
  militia: { name: 'Spearmen', desc: 'Cheap levy. Spears stop knights; arrows stop them.', cost: { food: 40, timber: 20 }, time: 10, hp: 110, atk: 7, bld: 6, speed: 1.1, range: 1.1, food: 0.10, gold: 0.03, barracks: false },
  archers: { name: 'Archers', desc: 'Shoot from range. Cut down spearmen; ridden down by knights.', cost: { food: 30, timber: 40, gold: 25 }, time: 12, hp: 75, atk: 9, bld: 5, speed: 1.1, range: 2.4, food: 0.10, gold: 0.045, tech: 'fletching', barracks: true },
  knights: { name: 'Knights', desc: 'Fast and heavy. Scatter archers; die on spears.', cost: { food: 60, iron: 50, gold: 80 }, time: 16, hp: 170, atk: 12, bld: 9, speed: 1.8, range: 1.1, food: 0.16, gold: 0.09, tech: 'knighthood', barracks: true },
  // outlaws: never trained by anyone; they belong to no realm (owner -1) and are hostile to all
  bandits: { name: 'Bandits', desc: 'Outlaws from a camp in the wilds. They pillage farms and stores and run from a real fight.', cost: {}, time: 0, hp: 80, atk: 6, bld: 4, speed: 1.2, range: 1.1, food: 0, gold: 0, barracks: false, outlaw: true },
  brigands: { name: 'Brigands', desc: 'Bowmen squatting in old ruins. They guard what they have stolen.', cost: {}, time: 0, hp: 60, atk: 6, bld: 2, speed: 1.1, range: 2.2, food: 0, gold: 0, barracks: false, outlaw: true },
  siege: { name: 'Trebuchet', desc: 'Smashes walls and keeps from afar. Helpless against any troops.', cost: { timber: 110, iron: 50, gold: 80 }, time: 20, hp: 120, atk: 2, bld: 20, speed: 0.6, range: 5, food: 0.08, gold: 0.09, tech: 'siege_engineering', barracks: true },
};
export const UNIT_ORDER: UType[] = ['militia', 'archers', 'knights', 'siege'];
// damage multiplier attacker -> defender
export const COUNTER: Record<UType, Record<UType, number>> = {
  militia: { militia: 1, archers: 0.8, knights: 1.7, siege: 1.6, bandits: 1, brigands: 0.8 },
  archers: { militia: 1.6, archers: 1, knights: 0.7, siege: 1.6, bandits: 1.6, brigands: 1 },
  knights: { militia: 0.7, archers: 1.7, knights: 1, siege: 1.8, bandits: 0.9, brigands: 1.7 },
  siege: { militia: 1, archers: 1, knights: 1, siege: 1, bandits: 1, brigands: 1 },
  bandits: { militia: 1, archers: 0.8, knights: 1.2, siege: 1.6, bandits: 1, brigands: 1 },
  brigands: { militia: 1.4, archers: 1, knights: 0.7, siege: 1.6, bandits: 1, brigands: 1 },
};
// ---- direct command and engagement. Stances: 0 aggressive, 1 defensive, 2 hold fire.
export const STANCES = ['Aggressive', 'Defensive', 'Hold fire'] as const;
export const STANCE_DESC = ['They chase any foe they see.', 'They fight what comes near, then return; badly hurt, they fall back to heal. Archers hold their ground and shoot (good on a hill).', 'They do not fight unless you point at a target.'] as const;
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
  homeSlots: 16,                // round 5: companies called home each take one of this many tiles beside the keep (in the order they were raised), not ten shared by id
  // pace of a fight: company-against-company damage is scaled by dmg, so a fight of four against four lasts about a minute and can be read and answered;
  // keeps and towers shooting at companies by fire (their fire was tuned against the old, faster fights)
  dmg: 0.45, fire: 0.7,
  formUp: 8,                    // your assault waits this far from the keep until its trebuchets have caught up
  hitToast: 20,                 // seconds between "your companies are under attack" alerts
  scoutFlee: 0.5,               // scouts break off and ride home below this share of their strength
  fieldHeal: 1.6,               // hp a second a battered company of yours recovers at its field rally (beside the keep: 2.5)
} as const;
// ---- tactics: ground, flanks, morale and one ability per kind of company. Numbers here; the rules in sim.ts (section "tactics").
export const TACT = {
  hillRange: 1.0, hillDmg: 1.4,          // bowmen and engines on a hill shoot further and harder (round 6: was 0.7 and 1.2, too little to see or to matter)
  forestCover: 0.6, forestSlow: 0.6,      // in a forest arrows find less of you; everyone moves slower
  fordSlow: 0.5, fordExposed: 1.3,        // wading a ford or crossing is slow, and a company standing in it takes more harm
  hillSlow: 0.75, hillHold: true,         // round 6: bowmen posted on a hill hold it in any stance (no chasing, no giving ground)
  flankAngle: 100, flankDmg: 1.3, flankMor: 1.5, // struck from behind or from two sides (degrees apart): more harm, and nerve goes faster
  morLoss: 0.8,                           // nerve lost for each 1% of strength lost (100 = steady)
  morRegen: 4, morRest: 10,               // nerve regained a second out of the fight; resting at a rally or the keep
  breakAt: 22, rallyAt: 65,               // below this a company breaks and runs; it stands again above this
  routeSpeed: 1.25, routeTaken: 1.25,     // a routing company runs faster but is cut down if caught
  wallTaken: 0.45,                        // a shield wall takes this share of the harm
  wallFort: 0.6,                          // ... and this share of the arrows from keeps and towers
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
export const VOLLEY = { radius: 1.6, dmg: 14, mor: 10, reach: 4.4, supp: 10, suppFire: 0.4 } as const; // supp: a volley on a keep's or tower's wall-walk halves its fire for this many seconds
// round 5: the human's companies may use their abilities on their own (sim.ts aiAbility with auto): on by default on every difficulty (round 6);
// they react after foes have been near this many seconds, and a volley wants at least volleyN foes under it
export const AUTO_AB = { byDiff: [true, true, true], react: 1.0, volleyN: 2 } as const; // round 6: on for King too (5 of 5 even fights were lost without); the Army tab still turns it off
// round 5: the assault forecast counts the defender's companies away from home: within backReach tiles (or already on their way home) fully, further ones
// at backAway of their worth (they may be busy elsewhere), each for the share of the fight it would arrive in time for
// round 6: the escort fights the sally under fireShare of the keep's and towers' fire; the defence also raises up to train more companies while the keep stands;
// the escort holds the field hold s x (its weight / the defence's)^pow (at most holdMax times: engines still fall to stray blows), set against the engines' time to break the keep (calibrated on scripts/siege.ts MATRIX=1)
export const ODDS = { backReach: 22, backAway: 0.6, fireShare: 0.5, train: 2, hold: 64, pow: 3, holdMax: 2.2 } as const;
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
  camps: { small: 3, medium: 3, large: 4 }, ruins: { small: 2, medium: 2, large: 3 },
  keepDist: 8, apart: 6,                 // never this near a keep / another lair
  campHp: 420, campLoot: { gold: 80, food: 50 } as Cost, ruinLoot: { gold: 50, timber: 40 } as Cost,
  firstRaid: 170, raidEvery: [150, 230], // seconds; the first raid, then a random gap in this range per camp
  raidGrow: 480, raidMax: 4,             // one more company in each raid for every this many seconds of game time (at most raidMax)
  pillage: 28, steal: { food: 25, gold: 15 } as Cost, // seconds a raid spends at a building, and what it carries off if not driven away
  garrisonEvery: 90, respawn: 180, respawnRand: 60, // a camp replaces its guards; a destroyed camp is replaced elsewhere after 180-240 s
  // free companies paid by a rival probe your border once the grace period is over (outlaws: no war is declared); human realm only
  probeEvery: [270, 330] as const, probeFirst: 120, probeGrow: 720, probeMax: 4,
  // a bounty on one bandit camp every few minutes: burn it in time for the reward
  bountyEvery: 180, bountyFor: 240, bountyGold: 60,
  sight: 3.2, leash: 5, flee: 0.35,
  tutorial: { hp: 34, atk: 2 },          // the tutorial's lone bandit scout
} as const;

export interface TDef { name: string; era: number; cost: number; desc: string; excl?: string; advance?: boolean; req?: string[]; final?: boolean; }
export const TECH: Record<string, TDef> = {
  crop_rotation: { name: 'Crop Rotation', era: 0, cost: 40, desc: 'Farms yield 25% more.' },
  forestry: { name: 'Forestry', era: 0, cost: 40, desc: 'Lumber camps yield 25% more.' },
  masonry: { name: 'Masonry', era: 0, cost: 45, desc: 'Unlocks walls and watchtowers. Quarries yield 25% more.' },
  militia_drill: { name: 'Militia Drill', era: 0, cost: 40, desc: 'Spearmen are 25% tougher and hit harder.' },
  folk_moots: { name: 'Folk Moots', era: 0, cost: 45, desc: 'The people have a voice: +8 loyalty. Forbids Levy Law.', excl: 'levy_law' },
  levy_law: { name: 'Levy Law', era: 0, cost: 45, desc: 'All troops cost 25% less. Forbids Folk Moots.', excl: 'folk_moots' },
  feudalism: { name: 'Swear the Oaths', era: 0, cost: 80, desc: 'Enter the Feudal Age. Plague begins to travel the roads.', advance: true },

  iron_working: { name: 'Iron Working', era: 1, cost: 110, desc: 'Unlocks iron mines.' },
  fletching: { name: 'Fletching', era: 1, cost: 100, desc: 'Unlocks archers.' },
  guilds: { name: 'Guilds', era: 1, cost: 110, desc: 'Unlocks markets.' },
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
  the_flowering: { name: 'The Flowering', era: 3, cost: 8800, desc: 'A golden age of learning. Complete it and the realm is yours.', req: ['printing_press'], final: true },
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

// ---- economy round 5: the victory race, the masons' stone, gold on every road ----
// The Flowering is fragile: burning a school of a realm at work on it destroys this share of the whole study (books and scholars lost),
// every war it wages slows it (scholars called to the walls), and saboteurs paid against it cost it `stall` times their usual effect.
export const FLOWER = { burn: { university: 0.04, monastery: 0.02 } as Partial<Record<BType, number>>, war: 0.12, warMax: 0.25, stall: 1.5, wars: [0, 0.12, 0.3, 0.4] /* round 6: share of learning lost by the number of wars at once: a valley united against it costs far more than one war */ } as const;
// The masons' lodge: while a cathedral is unfinished, stone above the yard's cap goes into the lodge instead of to waste, and while a stage
// waits on its requirement the masons hold back `gate` of the stone income there, until it holds `max` of one stage's stone. The masons draw on it first.
export const LODGE = { max: 1, gate: 0.5 } as const;
// Gold on every road: fund scholars (gold buys `secs` seconds of the realm's own learning on its current study, at least `min`), buy stone for the
// masons' lodge, hire sellswords (SELLSWORDS). Each purchase within `decay` seconds of the last raises the next price by `rise`.
// `idle`: gold above this (plus the masons' and tribute's keep) counts as piling up, and the treasury says where it could go.
// prestige (who wins when the chroniclers close their books): the whole cathedral and the whole Flowering are worth the same; each company destroyed `kill`
export const PRESTIGE = { cathedral: 220, flower: 220, kill: 2, manuscript: 20, marble: 40, work: 15 } as const; // round 6: the great works 150 → 220 each; the Book's and Spire's projects count as the Sword's holds do (20 a hold), and each of the Flowering's works 15
// rival courts unite against a rival court once it is this far along its road (raceLead in diplo.ts), by difficulty: Squire's courts wait longer
export const LEAGUE_AI_AT = [0.6, 0.45, 0.45];
// the alliance card: when the courts go to war on a rival court leading the race, they ask the human to join (at most every `gap` seconds per leader).
// Joining brings `subsidy` + `perEra` gold from each ally (at most half its purse), +`rel` relations with each and a truce of `truce` seconds with them;
// paying instead costs `fund` + `fundEra` per age of the leader and sends saboteurs against it.
export const ALLY = { gap: 420, subsidy: 60, perEra: 30, rel: 15, truce: 300, fund: 150, fundEra: 60, minLead: 0.6 /* round 6: the card comes only once the leader is this far (a keep stormed, cathedral stage 3, Flowering 20%) */, close: 0.8 /* and calls it close to victory only from here */ } as const;
// rivals spend on their road only what lies above this purse (more while at war)
export const GOLD_AI = { keep: 420, war: 150 } as const;
export const GOLDUSE = { scholars: { gold: 120, secs: 75, min: 40 }, stone: { gold: 110, stone: 150 }, rise: 0.35, decay: 240, idle: 600, nag: 420 /* at most one 'gold lies idle' toast in this many seconds */ } as const;
// round 6: what makes a planned conquest achievable within the army limit. works: each Siege works (great work, Sword road) adds this much to every blow on a keep
export const SIEGE = { works: 0.2 } as const;
// round 6: a tap on the map between your company and a foe's picks yours with nothing selected; with companies selected, yours unless the foe is ownBias tiles nearer the finger
export const PICK = { ownBias: 0.45 } as const;
// round 6: peace envoys to the human: from one court at most every gap s, x mul for each one already sent in this war (at most max s), and anyGap s after any court's envoy
export const PEACE = { gap: 240, mul: 1.6, max: 900, anyGap: 150 } as const;
// ---- round 6: war against a racer costs it. While companies of a realm at war with it stand on its land (within `raidR` tiles of one of
// its buildings), its scholars (of the last two studies) and masons are slowed by `learn` and `masons` (raided land); its wars slow its
// cathedral's masons as they slow a Flowering (`cathWars` by the number of wars at once): masons called to the walls.
export const WARCOST = { raidR: 2.5, learn: 0.3, masons: 0.25, cathWars: [0, 0, 0.2, 0.3] } as const;
// round 6: saboteurs' price never outruns the buyer's purse for long: at most `incomeMins` minutes of the buyer's gross gold income,
// but never below `floor` + `floorEra` per age of the court struck (stallPrice in sim.ts)
export const STALL = { floor: 150, floorEra: 60, incomeMins: 3 } as const;
// round 6: a gold sink for the Sword road (any realm at war): bribe the garrison of a court you are at war with. Its keep's levy will not answer,
// up to `desert` companies within `home` tiles of its keep desert, and the gate is left unbarred: the keep loses `hp` of its full strength (never
// below `floorHp`; it mends as any building does). Price (`gold` + `perEra` × its age) × pace, `rise` dearer for each bribe of yours in the last
// `decay` seconds; one court can be bribed again after `gap` seconds.
export const BRIBE = { gold: 160, perEra: 70, rise: 0.35, decay: 300, gap: 150, desert: 1, home: 6, hp: 0.15, floorHp: 0.35 } as const;
// round 6: the road may be chosen from the mission page once the realm reaches chapter 3 (Prosper) or this many seconds have passed,
// so the Sword perk (cheaper companies) comes before the army is built
export const ROAD_OPEN = 240;
