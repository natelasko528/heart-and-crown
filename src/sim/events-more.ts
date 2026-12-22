// More decision cards and six three-step stories. sim.ts hands in its own helpers, so this file
// imports nothing from it at run time. Every card keeps one choice that costs nothing.
import type { Company, EventDef, Kingdom, State, Building } from './sim';
import type { BType, UType } from './data';

export type CardTools = {
  spawnCompany: (s: State, k: Kingdom, t: UType) => Company; companiesOf: (s: State, k: number) => Company[];
  removeBuilding: (s: State, b: Building) => void; countOf: (s: State, k: number, t: BType, done?: boolean) => number;
  random: (s: State) => number; makePeace: (s: State, a: number, b: number, truce?: number) => void; leading: (s: State) => Kingdom | null;
  noteRel: (s: State, o: number, v: number, why: string) => void; chronicle: (s: State, text: string, kind?: string) => void;
};
export const MORE_POOL = ['well', 'toll', 'volunteers', 'grain_buyers', 'oakwood', 'widow', 'drillmaster', 'rats', 'pilgrim_road', 'iron_seam', 'smith', 'minstrel', 'river_rises'];
/** Costly offers for a realm with a full treasury, from minute 14 on. */
export const VENTURES = ['v_guilds', 'v_free_company', 'v_saboteur', 'v_envoy', 'v_voyage'];
export const VENTURE = { from: 840, cost: 100, haste: 150, truce: 240, voyage: 0.6, pays: 2.2 } as const;
export const CHAIN_STARTS = ['rider1', 'bridge1', 'seed1', 'books1', 'stag1', 'ward1'];
const STEP = [180, 210];

export function moreEvents(t: CardTools): Record<string, EventDef> {
  const lose = (n: number, v: number) => Math.max(0, n - v);
  const people = (k: Kingdom, n: number) => { k.pop = Math.max(3, k.pop - n); };
  const grumble = (k: Kingdom, n: number) => { k.grudge = (k.grudge ?? 0) + n; };
  const room = (s: State, k: Kingdom) => t.companiesOf(s, k.id).length + k.training.length < k.rates.capCompanies;
  const noRoom = (s: State, k: Kingdom) => room(s, k) ? '' : 'Your army is at its limit.';
  const study = (_s: State, k: Kingdom) => k.researching ? '' : 'Your scholars have no study under way.';
  /** Bring the next part of a story back in a few minutes. Unanswered, its last (free) choice happens. */
  const later = (s: State, id: string, secs: number, good: number, dflt: number) => { (s.later ??= []).push({ id, at: s.time + secs, data: { good, dflt } }); };
  const next = (id: string, secs: number, add: number, choices: number, say: string, act: (s: State, k: Kingdom) => void = () => { }) =>
    (s: State, k: Kingdom, d: any) => { act(s, k); later(s, id, secs, (d.good ?? 0) + add, choices - 1); return say; };
  const need = (n: number) => (_s: State, _k: Kingdom, d: any) => (d.good ?? 0) >= n ? '' : 'Your earlier choices closed this door.';
  // Ventures: the price grows with the age (d.m is the age plus one), and each asks for a purse with something left over.
  const price = (d: any) => ({ gold: VENTURE.cost * (d.m ?? 1) });
  const flush = (s: State, k: Kingdom) => s.time >= VENTURE.from && k.res.gold >= VENTURE.cost * (1 + k.era) + 100;
  const foe = (s: State) => s.kingdoms.filter(o => o.id && o.alive && s.war[0][o.id]).sort((a, b) => t.companiesOf(s, b.id).length - t.companiesOf(s, a.id).length)[0];
  const places = (s: State, k: Kingdom) => k.rates.capCompanies - t.companiesOf(s, k.id).length - k.training.length;
  const keep = { label: 'Keep your gold', hint: 'Nothing changes' };
  return {
    v_guilds: { pic: 'ev_masons', title: 'The guilds offer a wager', text: () => 'Every master in the valley will work through the night, if you can pay every master in the valley.', ok: flush, choices: [
      { label: 'Pay the masters', costFn: price, hint: `Building works and training 30% faster, study 25% faster, for ${VENTURE.haste} seconds`, run: (s, k) => { k.rushUntil = Math.max(k.rushUntil ?? 0, s.time) + VENTURE.haste; return 'Hammers ring by torchlight.'; } },
      { ...keep, run: () => 'The masters go home to bed.' }] },
    v_free_company: { pic: 'ev_deserters', title: 'A free company', text: () => 'Two companies of hired spears wait on the road. They will serve whoever pays first.', ok: (s, k) => flush(s, k) && places(s, k) >= 2, choices: [
      { label: 'Hire them', costFn: price, hint: 'Two companies of spearmen at once', why: (s, k) => places(s, k) >= 2 ? '' : 'You need two free places in the army.', run: (s, k) => { t.spawnCompany(s, k, 'militia'); t.spawnCompany(s, k, 'militia'); return 'They march in singing somebody else\'s song.'; } },
      { ...keep, run: () => 'They shoulder their spears and move on.' }] },
    v_saboteur: { pic: 'ev_smugglers', title: 'A quiet man with a file', text: s => `He says ${t.leading(s)?.name ?? 'your rival'} is ahead of the others, and that scaffolds and libraries are fragile things.`, ok: (s, k) => flush(s, k) && !!t.leading(s), choices: [
      { label: 'Send him', costFn: price, hint: 'The leading rival loses half a cathedral stage, or half its study. It thinks worse of you', why: s => t.leading(s) ? '' : 'No rival is far enough ahead.', run: (s) => {
        const r = t.leading(s)!, c = s.buildings.find(b => b.owner === r.id && b.type === 'cathedral' && b.prog > 0 && b.prog < 1);
        if (c) c.prog = Math.max(0, c.prog - .5); else r.rprog *= .5;
        t.noteRel(s, r.id, -15, 'You paid for sabotage.'); return c ? 'A scaffold falls in the night.' : 'Their best pages are ash by morning.'; } },
      { ...keep, run: () => 'He was never here.' }] },
    v_envoy: { pic: 'ev_peace_offer', title: 'A price for peace', text: s => `A go-between can buy ${foe(s)?.name ?? 'your enemy'} off, for a while.`, ok: (s, k) => flush(s, k) && !!foe(s), choices: [
      { label: 'Pay for a truce', costFn: price, hint: `The strongest enemy makes peace for ${VENTURE.truce / 60} minutes`, why: s => foe(s) ? '' : 'You are at war with nobody.', run: s => { const r = foe(s); t.makePeace(s, 0, r.id, VENTURE.truce); return `${r.name} calls its banners home.`; } },
      { ...keep, run: () => 'Then let them come.' }] },
    v_voyage: { pic: 'ev_merchant', title: 'A ship for the far coast', text: () => 'A captain wants a backer. Three ships in five come home rich. The others do not come home.', ok: flush, choices: [
      { label: 'Back the voyage', costFn: price, hint: `${VENTURE.voyage * 100}% chance to bring back ${VENTURE.pays} times your gold. Otherwise you lose it`, run: (s, k, d) => { if (t.random(s) >= VENTURE.voyage) return 'A single plank washes up at the ford.'; const g = Math.round(price(d).gold * VENTURE.pays); k.res.gold += g; return `Pepper, silk and ${g} gold.`; } },
      { ...keep, run: () => 'She sails with another man\'s coin.' }] },
    well: { pic: 'ev_spring', title: 'The well turns sour', text: () => 'The keep well smells of iron and worse. Folk are falling ill.', choices: [
      { label: 'Sink a new well', cost: { stone: 40 }, hint: '−40 stone, +4 loyalty for a while', run: (_s, k) => { k.loyBuff += 4; return 'Sweet water, and a stone lip to sit on.'; } },
      { label: 'Boil every drop', cost: { timber: 45 }, hint: '−45 timber', run: () => 'Smoke over every roof, but nobody dies.' },
      { label: 'Drink and hope', hint: 'Lose 2 people', run: (_s, k) => { people(k, 2); return 'Two graves by the chapel.'; } }] },
    toll: { pic: 'ev_merchant', title: 'The ford road', text: () => 'Carters crowd your ford. Your reeve wants to charge them.', choices: [
      { label: 'Set a toll', hint: '+65 gold, −5 loyalty for a while', run: (_s, k) => { k.res.gold += 65; grumble(k, 5); return 'Coins clink. So do curses.'; } },
      { label: 'Keep the road free', hint: '+5 loyalty for a while', run: (_s, k) => { k.loyBuff += 5; return 'They drink your health on the way through.'; } }] },
    volunteers: { pic: 'ev_deserters', title: 'Boys with billhooks', text: () => 'The young men want to march. The fields want them more.', choices: [
      { label: 'Arm them', hint: 'A company of spearmen, −3 people', why: (s, k) => k.pop < 7 ? 'Too few people to spare.' : noRoom(s, k), run: (s, k) => { people(k, 3); t.spawnCompany(s, k, 'militia'); return 'Their mothers watch them form up.'; } },
      { label: 'Back to the plough', hint: '+60 food', run: (_s, k) => { k.res.food += 60; return 'A good furrow is worth a poor spear.'; } }] },
    grain_buyers: { pic: 'ev_harvest', title: 'Grain buyers', text: () => 'Factors from downriver will trade in grain, either way.', choices: [
      { label: 'Sell them grain', cost: { food: 100 }, hint: '−100 food, +70 gold', run: (_s, k) => { k.res.gold += 70; return 'The barges leave low in the water.'; } },
      { label: 'Buy their grain', cost: { gold: 70 }, hint: '−70 gold, +120 food', run: (_s, k) => { k.res.food += 120; return 'Sacks come up the landing all day.'; } },
      { label: 'No trade', hint: 'Nothing changes', run: () => 'They try their luck elsewhere.' }] },
    oakwood: { pic: 'ev_wanderers', title: 'The old oak wood', text: () => 'Your woodwards mark trees older than the kingdom. They would build much.', choices: [
      { label: 'Fell them', hint: '+120 timber, −6 loyalty for a while', run: (_s, k) => { k.res.timber += 120; grumble(k, 6); return 'The last crash is heard at the keep.'; } },
      { label: 'Spare them', hint: '+5 loyalty for a while', run: (_s, k) => { k.loyBuff += 5; return 'The old wives nod. So do the deer.'; } }] },
    widow: { pic: 'ev_masons', title: 'The mason\'s widow', text: () => 'Her man fell from your wall. She can read his plans as well as he could.', choices: [
      { label: 'Pension her', cost: { gold: 40 }, hint: '−40 gold, +8 loyalty for a while', run: (_s, k) => { k.loyBuff += 8; return 'The town remembers who looks after its own.'; } },
      { label: 'Make her overseer', cost: { food: 30 }, hint: '−30 food, +60 stone', run: (_s, k) => { k.res.stone += 60; return 'She gets more from the quarry than he did.'; } },
      { label: 'Offer prayers', hint: '−3 loyalty for a while', run: (_s, k) => { grumble(k, 3); return 'Prayers buy no bread.'; } }] },
    drillmaster: { pic: 'ev_tourney', title: 'An old drill master', text: () => 'A scarred veteran offers to put your companies in order.', ok: (s, k) => t.companiesOf(s, k.id).some(c => c.hp < c.maxHp), choices: [
      { label: 'Hire him', cost: { gold: 50 }, hint: '−50 gold, every company back to full strength', run: (s, k) => { for (const c of t.companiesOf(s, k.id)) c.hp = c.maxHp; return 'Straps are mended and wounds are bound.'; } },
      { label: 'Forage instead', hint: '+50 food, every company loses 10 health', run: (s, k) => { for (const c of t.companiesOf(s, k.id)) c.hp = Math.max(10, c.hp - 10); k.res.food += 50; return 'Good hunting, sore feet.'; } },
      { label: 'Send him on', hint: 'Nothing changes', run: () => 'He limps off down the road.' }] },
    rats: { pic: 'cal_famine', title: 'Rats in the stores', text: () => 'The sacks are moving on their own.', choices: [
      { label: 'Buy a cartload of cats', cost: { gold: 35 }, hint: '−35 gold, the food is safe', run: () => 'Purring in every granary.' },
      { label: 'Set poison', hint: '−40 food', run: (_s, k) => { k.res.food = lose(k.res.food, 40); return 'Some sacks must be burned with them.'; } },
      { label: 'Let them feast', hint: '−100 food', run: (_s, k) => { k.res.food = lose(k.res.food, 100); return 'Fat rats. Thin winter.'; } }] },
    pilgrim_road: { pic: 'ev_wanderers', title: 'A hundred pilgrims', text: () => 'They ask for bread on the way to the shrine, and leave alms where they are fed.', choices: [
      { label: 'Feed them', cost: { food: 70 }, hint: '−70 food, +55 gold', run: (_s, k) => { k.res.gold += 55; return 'The alms box is heavy by evening.'; } },
      { label: 'Charge for the road', hint: '+30 gold, −4 loyalty for a while', run: (_s, k) => { k.res.gold += 30; grumble(k, 4); return 'They pay, and remember your name badly.'; } },
      { label: 'Point them onward', hint: 'Nothing changes', run: () => 'They sing as they pass.' }] },
    iron_seam: { pic: 'ev_masons', title: 'A red seam', text: () => 'A shepherd shows you rust bleeding from the hillside.', choices: [
      { label: 'Dig at once', hint: '+60 iron, lose 2 people', run: (_s, k) => { k.res.iron += 60; people(k, 2); return 'Iron comes out. Not everyone does.'; } },
      { label: 'Timber the shaft first', cost: { timber: 60 }, hint: '−60 timber, +45 iron', run: (_s, k) => { k.res.iron += 45; return 'Slow, dry and safe.'; } },
      { label: 'Leave it', hint: 'Nothing changes', run: () => 'The hill keeps its iron.' }] },
    smith: { pic: 'ev_merchant', title: 'A travelling smith', text: () => 'He buys iron or sells it, and will not haggle.', ok: (_s, k) => k.era >= 1, choices: [
      { label: 'Sell him iron', cost: { iron: 40 }, hint: '−40 iron, +90 gold', run: (_s, k) => { k.res.gold += 90; return 'He loads his mules.'; } },
      { label: 'Buy his iron', cost: { gold: 60 }, hint: '−60 gold, +40 iron', run: (_s, k) => { k.res.iron += 40; return 'Good bars, well forged.'; } },
      { label: 'Not today', hint: 'Nothing changes', run: () => 'He shrugs and banks his fire.' }] },
    minstrel: { pic: 'ev_troupe', title: 'A song about you', text: () => 'A minstrel has a new verse. Which way it ends depends on his supper.', choices: [
      { label: 'Pay for a kind ending', cost: { gold: 30 }, hint: '−30 gold, +7 loyalty for a while', run: (_s, k) => { k.loyBuff += 7; return 'They hum it at the mill.'; } },
      { label: 'Let him sing the truth', hint: '+6 loyalty if your loyalty is 60 or more, else −6', run: (_s, k) => { if (k.loyalty >= 60) { k.loyBuff += 6; return 'The truth is flattering.'; } grumble(k, 6); return 'The truth stings.'; } }] },
    river_rises: { pic: 'ev_fire', title: 'The river rises', text: () => 'Brown water is over the lower meadow and still coming.', choices: [
      { label: 'Raise the banks', cost: { timber: 40, stone: 20 }, hint: '−40 timber, −20 stone', run: () => 'The banks hold till morning, and after.' },
      { label: 'Carry the grain uphill', hint: '−40 food, −4 loyalty for a while', run: (_s, k) => { k.res.food = lose(k.res.food, 40); grumble(k, 4); return 'Most of it stays dry.'; } },
      { label: 'Trust to luck', hint: '−80 food, −30 timber', run: (_s, k) => { k.res.food = lose(k.res.food, 80); k.res.timber = lose(k.res.timber, 30); return 'Luck was elsewhere.'; } }] },

    // ---- the wounded rider
    rider1: { pic: 'ev_heir', title: 'A wounded rider', text: () => 'A horse limps in with a young man slumped across it. His purse is full.', choices: [
      { label: 'Nurse him', cost: { food: 30 }, hint: '−30 food. He will remember', run: next('rider2', STEP[0], 1, 2, 'He sleeps three days under your roof.') },
      { label: 'Take the purse', hint: '+50 gold. He will remember', run: next('rider2', STEP[0], 0, 2, 'He wakes lighter.', (_s, k) => { k.res.gold += 50; }) }] },
    rider2: { pic: 'ev_bandits', title: 'Men asking questions', text: () => 'Hard men want to know if a wounded rider came this way.', choices: [
      { label: 'Lie for him', cost: { gold: 30 }, hint: '−30 gold to send them off', run: next('rider3', STEP[1], 1, 2, 'They ride the wrong way.') },
      { label: 'Sell them the tale', hint: '+40 gold', run: next('rider3', STEP[1], 0, 2, 'They pay well and ride fast.', (_s, k) => { k.res.gold += 40; }) }] },
    rider3: { pic: 'ev_heir', title: 'The rider returns', text: (_s, d) => (d.good ?? 0) >= 2 ? 'He is a lord now, and he brings his sworn men.' : (d.good ?? 0) === 1 ? 'He is a lord now. He recalls a mixed welcome.' : 'He is a lord now, and he tells every court how you used him.', choices: [
      { label: 'Take his spearmen', hint: 'A company of spearmen (only if you helped him twice)', why: (s, k, d) => need(2)(s, k, d) || noRoom(s, k), run: (s, k) => { t.spawnCompany(s, k, 'militia'); return 'They swear on your banner.'; } },
      { label: 'Take his silver', hint: '+90 gold (only if you helped him once)', why: need(1), run: (_s, k) => { k.res.gold += 90; return 'A fair price for a bed.'; } },
      { label: 'Bid him good day', hint: '−8 loyalty for a while if you never helped him', run: (_s, k, d) => { if (!d.good) { grumble(k, 8); return 'The story goes round every alehouse.'; } return 'He bows and rides on.'; } }] },
    // ---- the bridge builder
    bridge1: { pic: 'ev_masons', title: 'A bridge builder', text: () => 'An old engineer swears he can span the gorge, given oak.', choices: [
      { label: 'Give him oak', cost: { timber: 60 }, hint: '−60 timber. The work begins', run: next('bridge2', STEP[0], 1, 2, 'Piles go into the river.') },
      { label: 'Give him a tent', hint: 'He builds alone, slowly', run: next('bridge2', STEP[0], 0, 2, 'He pitches it by the water and starts anyway.') }] },
    bridge2: { pic: 'ev_masons', title: 'Spring flood', text: (_s, d) => d.good ? 'The flood is tearing at your half-built bridge.' : 'The flood is tearing at the old man\'s little span.', choices: [
      { label: 'Send hands', hint: '−2 people for the season', run: next('bridge3', STEP[1], 1, 2, 'They lash it down in the dark.', (_s, k) => people(k, 2)) },
      { label: 'Let him cope', hint: 'Nothing changes now', run: next('bridge3', STEP[1], 0, 2, 'He wades in alone.') }] },
    bridge3: { pic: 'ev_village', title: 'The bridge', text: (_s, d) => (d.good ?? 0) >= 2 ? 'It stands, broad enough for two carts.' : (d.good ?? 0) === 1 ? 'Half stands. The rest is good stone on the bank.' : 'Only the old man\'s hat is left.', choices: [
      { label: 'Open the toll gate', hint: '+160 gold (only for a whole bridge)', why: need(2), run: (_s, k) => { k.res.gold += 160; return 'Carts queue from both banks.'; } },
      { label: 'Cart off the stone', hint: '+90 stone (only if you helped him)', why: need(1), run: (_s, k) => { k.res.stone += 90; return 'Good dressed stone, going spare.'; } },
      { label: 'Walk away', hint: 'Nothing changes', run: () => 'The river keeps running.' }] },
    // ---- the strange seed
    seed1: { pic: 'ev_harvest', title: 'Seed from the east', text: () => 'A trader leaves a sack of fat grain nobody has seen before.', choices: [
      { label: 'Sow it', cost: { food: 50 }, hint: '−50 food set aside for planting', run: next('seed2', STEP[0], 1, 2, 'It goes into your best furrows.') },
      { label: 'Sell the sack', hint: '+35 gold', run: next('seed2', STEP[0], 0, 2, 'A few grains spill by the barn door.', (_s, k) => { k.res.gold += 35; }) }] },
    seed2: { pic: 'ev_wolves', title: 'Green shoots', text: (_s, d) => d.good ? 'The new grain is up, and every crow in the valley knows it.' : 'The spilled grain has sprouted thick behind the barn.', choices: [
      { label: 'Set watchmen', cost: { gold: 30 }, hint: '−30 gold', run: next('seed3', STEP[1], 1, 2, 'They rattle pans day and night.') },
      { label: 'Leave it to the crows', hint: 'Nothing changes now', run: next('seed3', STEP[1], 0, 2, 'The crows thank you.') }] },
    seed3: { pic: 'ev_harvest', title: 'The new harvest', text: (_s, d) => (d.good ?? 0) >= 2 ? 'The heads bow with their own weight.' : (d.good ?? 0) === 1 ? 'A patchy crop, but a sound one.' : 'Stalks and feathers.', choices: [
      { label: 'Bring in the lot', hint: '+240 food (only if sown and guarded)', why: need(2), run: (_s, k) => { k.res.food += 240; return 'The larder groans.'; } },
      { label: 'Glean what is there', hint: '+110 food (only if you tended it once)', why: need(1), run: (_s, k) => { k.res.food += 110; return 'Better than nothing by a long way.'; } },
      { label: 'Plough it under', hint: '+3 loyalty for a while', run: (_s, k) => { k.loyBuff += 3; return 'Back to honest barley.'; } }] },
    // ---- the forbidden books
    books1: { pic: 'ev_relic', title: 'A hunted scholar', text: () => 'He carries books the bishop wants burned, and asks for your attic.', choices: [
      { label: 'Hide him', cost: { gold: 30 }, hint: '−30 gold for lamps and silence', run: next('books2', STEP[0], 1, 2, 'A light burns late under your roof.') },
      { label: 'Tell the bishop', hint: '+40 gold reward', run: next('books2', STEP[0], 0, 2, 'He slips away, leaving half his notes.', (_s, k) => { k.res.gold += 40; }) }] },
    books2: { pic: 'ev_scholar', title: 'The bishop\'s clerk', text: () => 'A clerk has come to search for forbidden pages.', choices: [
      { label: 'Bar the library', hint: '−6 loyalty for a while', run: next('books3', STEP[1], 1, 2, 'The clerk leaves with a list of names, yours first.', (_s, k) => grumble(k, 6)) },
      { label: 'Hand him a few pages', hint: '+30 gold', run: next('books3', STEP[1], 0, 2, 'He is content with what he got.', (_s, k) => { k.res.gold += 30; }) }] },
    books3: { pic: 'ev_scholar', title: 'What the books held', text: (_s, d) => (d.good ?? 0) >= 2 ? 'The great work is finished, and it is yours.' : (d.good ?? 0) === 1 ? 'His pupils have enough to teach from.' : 'Only ash and margins remain.', choices: [
      { label: 'Read the great work', hint: 'A very large leap in your study (only if you stood by him)', why: (s, k, d) => need(2)(s, k, d) || study(s, k), run: (_s, k) => { k.rprog += 100 + k.era * 80; return 'Your scholars do not sleep for a week.'; } },
      { label: 'Let his pupils teach', hint: 'A leap in your study (only if you helped once)', why: (s, k, d) => need(1)(s, k, d) || study(s, k), run: (_s, k) => { k.rprog += 45 + k.era * 40; return 'Chalk dust in every hall.'; } },
      { label: 'Burn what is left', hint: '+5 loyalty for a while', run: (_s, k) => { k.loyBuff += 5; return 'The bishop is pleased. So are his flock.'; } }] },
    // ---- the white stag
    stag1: { pic: 'ev_wolves', title: 'A white stag', text: () => 'Your hunters have one in their sights. The foresters call it the wood\'s own.', choices: [
      { label: 'Call them off', hint: '−30 food of venison lost', run: next('stag2', STEP[0], 1, 2, 'It looks at you, and is gone.', (_s, k) => { k.res.food = lose(k.res.food, 30); }) },
      { label: 'Loose the arrows', hint: '+70 food', run: next('stag2', STEP[0], 0, 2, 'A rich supper and a quiet table.', (_s, k) => { k.res.food += 70; }) }] },
    stag2: { pic: 'ev_wanderers', title: 'The foresters ask', text: () => 'They want wardens for the wood, or else leave for every family to hunt it.', choices: [
      { label: 'Pay wardens', cost: { gold: 30 }, hint: '−30 gold', run: next('stag3', STEP[1], 1, 2, 'Green hoods walk the paths.') },
      { label: 'Let everyone hunt', hint: '+45 food', run: next('stag3', STEP[1], 0, 2, 'Snares on every path.', (_s, k) => { k.res.food += 45; }) }] },
    stag3: { pic: 'ev_spring', title: 'The wood answers', text: (_s, d) => (d.good ?? 0) >= 2 ? 'The wood is thick and full of game.' : (d.good ?? 0) === 1 ? 'The wood is holding its own.' : 'The wood is silent.', choices: [
      { label: 'Take the windfall', hint: '+140 timber, +8 loyalty (only if you spared and guarded it)', why: need(2), run: (_s, k) => { k.res.timber += 140; k.loyBuff += 8; return 'Fallen limbs enough for a village.'; } },
      { label: 'Cut with care', hint: '+70 timber (only if you cared for it once)', why: need(1), run: (_s, k) => { k.res.timber += 70; return 'A modest, honest load.'; } },
      { label: 'Leave it be', hint: 'Nothing changes', run: () => 'Perhaps next year.' }] },
    // ---- the ward
    ward1: { pic: 'ev_village', title: 'A child with a sword', text: () => 'A burned-out farm\'s last daughter stands at your gate with her father\'s blade.', choices: [
      { label: 'Raise her at court', cost: { food: 40 }, hint: '−40 food', run: next('ward2', STEP[0], 1, 2, 'She eats like two soldiers.') },
      { label: 'Send her to the nuns', hint: 'Nothing changes now', run: next('ward2', STEP[0], 0, 2, 'She goes, and takes the sword.') }] },
    ward2: { pic: 'ev_tourney', title: 'She asks to train', text: () => 'She is taller now, and will not put the sword down.', choices: [
      { label: 'Give her a master', cost: { gold: 40 }, hint: '−40 gold', run: next('ward3', STEP[1], 1, 2, 'The yard rings until dusk.') },
      { label: 'Tell her to wait', hint: 'Nothing changes now', run: next('ward3', STEP[1], 0, 2, 'She practises on fence posts.') }] },
    ward3: { pic: 'ev_tourney', title: 'Her oath', text: (_s, d) => (d.good ?? 0) >= 2 ? 'She kneels, a captain, with friends at her back.' : (d.good ?? 0) === 1 ? 'She has learned enough to teach your men.' : 'She has her own road now.', choices: [
      { label: 'Make her captain', hint: 'A company of spearmen and +6 loyalty (only if you did right twice)', why: (s, k, d) => need(2)(s, k, d) || noRoom(s, k), run: (s, k) => { t.spawnCompany(s, k, 'militia'); k.loyBuff += 6; return 'The yard cheers her name.'; } },
      { label: 'Let her drill the men', hint: 'Every company back to full strength (only if you did right once)', why: need(1), run: (s, k) => { for (const c of t.companiesOf(s, k.id)) c.hp = c.maxHp; return 'No more dropped shields.'; } },
      { label: 'Wish her well', hint: 'Nothing changes', run: () => 'She raises the sword once at the ford.' }] },
  };
}
