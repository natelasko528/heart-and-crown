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
  granary: { name: 'Granary', plural: 'Granaries', desc: 'Stores 250 more food and halves the bite of a hard winter.', cost: { timber: 50, stone: 20 }, time: 10, hp: 320, workers: 0, era: 1, on: 'land' },
  infirmary: { name: 'Infirmary', plural: 'Infirmaries', desc: 'Herbalists who halve the toll of plague.', cost: { timber: 60, stone: 40, gold: 30 }, time: 12, hp: 320, workers: 1, era: 1, tech: 'herbalism', on: 'land' },
  university: { name: 'University', plural: 'Universities', desc: 'Much learning, for a salary in gold. Better beside monasteries and other colleges.', cost: { timber: 100, stone: 150, gold: 140 }, time: 20, hp: 420, workers: 3, era: 2, tech: 'universities', on: 'land', out: 'learning' },
  cathedral: { name: 'Great Cathedral', plural: 'Cathedral', desc: 'Five costly stages. Finish it and the realm is yours. Every rival will see it rising. Must stand four tiles from your keep, so guard it.', cost: { stone: 420, timber: 140, gold: 340, iron: 50 }, time: 70, hp: 1300, workers: 0, era: 2, tech: 'cathedral_architecture', on: 'land', unique: true },
};
export const BUILD_ORDER: BType[] = ['cottage', 'farm', 'lumber', 'quarry', 'monastery', 'barracks', 'wall', 'tower', 'mine', 'market', 'granary', 'infirmary', 'university', 'cathedral'];
export const CATHEDRAL_STAGES = 5;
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
  siege: { name: 'Trebuchet', desc: 'Smashes walls and keeps from afar. Helpless against any troops.', cost: { timber: 110, iron: 50, gold: 80 }, time: 20, hp: 120, atk: 2, bld: 20, speed: 0.6, range: 3.2, food: 0.08, gold: 0.09, tech: 'siege_engineering', barracks: true },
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
export const STANCE_DESC = ['They chase any foe they see.', 'They fight what comes near, then return; badly hurt, they fall back to heal.', 'They do not fight unless you point at a target.'] as const;
export const COMBAT = {
  aggSight: 5, aggLeash: 8,     // aggressive: engage foes within sight, chase this far from the post
  defSight: 3.5, defLeash: 5,   // defensive: engage what comes near, then return
  raidSight: 3.2, passSight: 1.3, // while raiding / while scouting or marching home
  alarmAgg: 9, alarmDef: 6, alarmFor: 3, // idle troops answer a cry for help from a building or company this near their post, for this many seconds after the last blow
  counterPull: 1.5,             // how many tiles further a company will reach for the foe it counters
  stick: 0.8,                   // reluctance to switch targets, in tiles
  kiteAt: 1.25, kiteSpeed: 0.5, // archers give ground before melee troops, at this share of their speed
  fallback: 0.35, healed: 0.85, // defensive troops fall back to the keep below this health and return to their post above this
  spacing: 0.55, push: 0.7,     // companies closer than this are eased apart at this speed
  musterDist: 7.5,              // rivals gather this far from a keep before storming it
} as const;
// ---- outlaws: always hostile, so there is something to fight without diplomacy
export const OUTLAW = {
  camps: { small: 2, medium: 3, large: 4 }, ruins: { small: 2, medium: 2, large: 3 },
  keepDist: 8, apart: 6,                 // never this near a keep / another lair
  campHp: 420, campLoot: { gold: 80, food: 50 } as Cost, ruinLoot: { gold: 50, timber: 40 } as Cost,
  firstRaid: 170, raidEvery: [150, 230], // seconds; the first raid, then a random gap in this range per camp
  raidGrow: 600,                         // one more company in each raid for every this many seconds of game time (at most 3)
  pillage: 28, steal: { food: 25, gold: 15 } as Cost, // seconds a raid spends at a building, and what it carries off if not driven away
  garrisonEvery: 90, respawn: 480,       // a camp replaces its guards; a destroyed camp is replaced elsewhere after this long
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
  gunnery: { name: 'Master Gunners', era: 3, cost: 700, desc: 'Keep and towers shoot 50% harder.' },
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
