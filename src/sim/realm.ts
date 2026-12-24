import { honorVeteran } from './honors';
// Age boons and royal prizes. Solo only. The cards that offer them are in picks.ts.
import { BOONS, BOON_FX, CONTRACT, type PerkId } from './data';
import { armyRoster, chronicle, computeRates, favour, has, spawnCompany, toast, type Kingdom, type State } from './sim';

export const hasBoon = (k: Kingdom | null | undefined, id: string) => !!k?.boons?.includes(id);
export const offers = (era: number) => Object.keys(BOONS).filter(id => BOONS[id].era === era);
/** The first age entered whose boon is still to be sworn (0 if none). */
export const boonDue = (k: Kingdom) => [1, 2, 3].find(e => e <= k.era && !k.boons?.some(id => BOONS[id]?.era === e)) ?? 0;
/** What a ruler takes by its aim: also the answer when a card is left alone. */
export function aiBoon(s: State, k: Kingdom): string {
  const era = boonDue(k), aim = k.road ?? k.ai.aim, war = s.war[k.id].some(Boolean);
  if (era === 1) return aim === 'conquest' ? 'levy' : 'charter';
  if (era === 2) return aim === 'cathedral' && war ? 'castles' : 'guild';
  return aim === 'conquest' ? 'army' : 'patron';
}
export function grantBoon(s: State, k: Kingdom, id: string): boolean {
  const b = BOONS[id]; if (!b || boonDue(k) !== b.era) return false;
  (k.boons ??= []).push(id); k.boonAt = undefined;
  const companies = () => { for (let i = 0; i < BOON_FX.companies; i++) spawnCompany(s, k, has(k, 'knighthood') && id === 'army' ? 'knights' : has(k, 'fletching') && id === 'army' ? 'archers' : 'militia'); };
  if (id === 'levy') { (k.freeB ??= {}).barracks = (k.freeB.barracks ?? 0) + 1; companies(); }
  if (id === 'charter') { (k.freeB ??= {}).market = (k.freeB.market ?? 0) + 1; }
  if (id === 'castles') { const keep = s.buildings.find(x => x.id === k.keepId); if (keep) { keep.hp *= BOON_FX.keep; keep.maxHp *= BOON_FX.keep; } }
  if (id === 'guild') k.specAt = s.time; // the first comes at once
  k.rates = computeRates(s, k);
  if (id === 'army') companies();
  chronicle(s, `${k.name} swore to ${b.name}.`, 'era');
  if (k.human) toast(s, k.id, `You swore to ${b.name}. ${b.desc}`, 'good');
  else toast(s, 0, `${k.name} chose ${b.name}.`, 'info');
  return true;
}
/** A royal contract's prize, for the player and rivals alike. */
export function grantPerk(s: State, k: Kingdom, perk: PerkId) {
  if (perk === 'spec') k.freeSpec = (k.freeSpec ?? 0) + 1;
  if (perk === 'speed') k.rushUntil = s.time + CONTRACT.rushSecs;
  if (perk === 'loy') favour(k, CONTRACT.loy);
  if (perk === 'veteran') {
    if (!k.human && armyRoster(s, k.id).length >= k.rates.capCompanies) k.res.gold += 150; // a rival with no room takes coin
    else { const c = spawnCompany(s, k, has(k, 'fletching') ? 'archers' : 'militia'); c.xp = 200; honorVeteran(s,c); }
  }
  k.rates = computeRates(s, k);
}
/** The boons sworn and the favours in hand, in words, for the Realm sheet. */
export function boonList(k: Kingdom): { name: string; desc: string; art: string }[] {
  return (k.boons ?? []).filter(id => BOONS[id]).map(id => ({ ...BOONS[id] }));
}
