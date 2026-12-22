// Conquest by submission (solo): a beaten realm kneels instead of burning. Numbers in FEALTY in data.ts.
import { DT, FEALTY, RES } from './data';
import { chronicle, declareWar, endReign, getB, makePeace, offerEvent, strength, toast, type Kingdom, type State } from './sim';

export const vassalsOf = (s: State, k: number) => s.kingdoms.filter(o => o.alive && o.vassalOf === k);
/** Gold, food and materials a second a vassal sends its lord. */
export const vassalGold = (k: Kingdom) => Math.max(0, k.rates?.net.gold ?? 0) * FEALTY.tribute;
export function payTribute(s: State, k: Kingdom) {
  const lord = s.kingdoms[k.vassalOf!];
  if (!lord?.alive) { k.vassalOf = k.revoltAt = undefined; return; }
  for (const r of RES) { const v = Math.max(0, k.rates.net[r]) * FEALTY.tribute * DT; k.res[r] = Math.max(0, k.res[r] - v); lord.res[r] += v; }
}
/** The oath ends (a lord marches on its vassal, or the vassal rises): the realm no longer counts toward the conquest. */
export function releaseVassal(s: State, lordId: number, vassalId: number) {
  const v = s.kingdoms[vassalId], lord = s.kingdoms[lordId];
  if (v?.vassalOf !== lordId) return;
  v.vassalOf = v.revoltAt = undefined;
  s.truce[lordId][vassalId] = s.truce[vassalId][lordId] = 0;
  lord.stats.keeps = Math.max(0, (lord.stats.keeps ?? 0) - 1);
}
export function checkConquest(s: State, lord: Kingdom) {
  if (s.over || s.multiplayer || !lord.alive) return;
  if (s.kingdoms.some(o => o.alive && o.id !== lord.id && o.vassalOf !== lord.id)) return;
  const sworn = vassalsOf(s, lord.id).length;
  endReign(s, lord, 'conquest', sworn ? `Every rival of ${lord.name} has fallen or sworn fealty.` : `${lord.name} stands alone. Every rival keep has fallen.`);
}
export function swearFealty(s: State, v: Kingdom, lord: Kingdom) {
  if (!v.alive || !lord.alive || v.vassalOf === lord.id) return;
  if (v.vassalOf !== undefined) releaseVassal(s, v.vassalOf, v.id);
  releaseVassal(s, v.id, lord.id);
  for (const o of s.kingdoms) if (o.vassalOf === v.id) { o.vassalOf = o.revoltAt = undefined; s.truce[o.id][v.id] = s.truce[v.id][o.id] = 0; }
  // the oath is a truce with no end: nobody's envoys, hosts or leagues survive it
  const forever = 1e7;
  if (s.war[v.id][lord.id]) makePeace(s, v.id, lord.id, forever);
  s.truce[v.id][lord.id] = s.truce[lord.id][v.id] = s.time + forever;
  v.vassalOf = lord.id; v.swornAt = s.time; v.revoltAt = undefined; lord.stats.keeps = (lord.stats.keeps ?? 0) + 1;
  if (v.tributary === lord.id) v.tributary = undefined;
  if (lord.tributary === v.id) lord.tributary = undefined;
  v.ai.pushAsk = undefined; v.ai.waveGo = v.ai.muster = undefined; if (v.ai.wary?.k === lord.id) v.ai.wary = undefined;
  if (v.ai.aim === 'conquest') v.ai.aim = 'learning';
  lord.ai.target = lord.ai.target === v.id ? -1 : lord.ai.target;
  for (const c of s.companies) if ((c.owner === v.id && c.order.k === lord.id) || (c.owner === lord.id && c.order.k === v.id)) {
    c.order = { kind: 'recall', tx: s.kingdoms[c.owner].hx, ty: s.kingdoms[c.owner].hy + 1, k: -1 }; c.resume = c.then = c.swing = undefined; c.rest = c.party = undefined; c.path = [];
  }
  for (const b of s.buildings) if (b.swing && ((b.owner === v.id && b.swing.target.owner === lord.id) || (b.owner === lord.id && b.swing.target.owner === v.id))) b.swing = undefined;
  chronicle(s, `${v.name} swore fealty to ${lord.human ? 'your realm' : lord.name}.`, 'war');
  if (lord.id !== 0 && v.id !== 0) toast(s, 0, `${v.name} has sworn fealty to ${lord.name} and pays it tribute.`, 'warn', v.hx, v.hy);
  checkConquest(s, lord);
}
const beaten = (s: State, v: Kingdom, lord: Kingdom) => {
  const keep = getB(s, v.keepId);
  if (!keep || keep.hp >= keep.maxHp * FEALTY.keep) return false;
  const army = s.companies.filter(c => c.owner === v.id && c.type !== 'siege' && c.route === undefined).length;
  return army <= FEALTY.army || strength(s, v.id) < strength(s, lord.id) * FEALTY.weak;
};
/** Once a second: beaten realms offer their oath, and vassals of a weakened lord rise. */
export function tickFealty(s: State) {
  for (const v of s.kingdoms) {
    if (!v.alive || s.over) continue;
    if (v.vassalOf !== undefined) { rising(s, v, s.kingdoms[v.vassalOf]); continue; }
    if (v.human && !s.headless) continue; // the player is never made to kneel
    if (s.time < (v.fealtyAt ?? 0)) continue;
    // the conqueror: the realm at war with it that has done the most to its keep
    const keep = getB(s, v.keepId); if (!keep || keep.hp >= keep.maxHp * FEALTY.keep) continue;
    let lord: Kingdom | undefined, most = 0;
    for (const o of s.kingdoms) if (o.alive && o.id !== v.id && o.vassalOf === undefined && s.war[v.id][o.id]) { const d = keep.dmgBy?.[o.id] ?? 0; if (d > most) { most = d; lord = o; } }
    if (!lord || !beaten(s, v, lord)) continue;
    if (lord.human && !s.headless) { if (offerEvent(s, 'fealty', { from: v.id })) v.fealtyAt = s.time + FEALTY.again; }
    else swearFealty(s, v, lord);
  }
}
function rising(s: State, v: Kingdom, lord: Kingdom) {
  if (!lord?.alive) { v.vassalOf = v.revoltAt = undefined; return; }
  if (s.time - (v.swornAt ?? 0) < FEALTY.settle) return;
  const weak = strength(s, lord.id) < strength(s, v.id) * FEALTY.revolt;
  if (!weak) {
    if (v.revoltAt !== undefined) { v.revoltAt = undefined; if (lord.human) toast(s, 0, `${v.name} sees your banners are strong again and keeps its oath.`, 'good', v.hx, v.hy); }
  } else if (v.revoltAt === undefined) {
    v.revoltAt = s.time + FEALTY.warn;
    if (lord.human) toast(s, 0, `${v.name} is restless: your army is far weaker than theirs. They rise against you in ${FEALTY.warn} seconds unless you raise more companies.`, 'bad', v.hx, v.hy, undefined, 'Your vassal stirs', { a: 'tab:army', label: 'Army' });
  } else if (s.time >= v.revoltAt) {
    releaseVassal(s, lord.id, v.id);
    v.fealtyAt = s.time + FEALTY.again;
    chronicle(s, `${v.name} broke its oath and rose against ${lord.human ? 'you' : lord.name}.`, 'war');
    declareWar(s, v.id, lord.id, 'They break their oath: your army can no longer hold them.');
  }
}
