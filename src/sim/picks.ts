// The cards the player answers: age boons, royal contracts and The Flowering's acts. Solo only.
import { BOONS, BOON_FX, WORKS, ERA_NAMES, type Cost } from './data';
import { chooseWork, flowering, pendingWork, workCost, workWhy, type State } from './sim';
import { bidView, takeBid } from './missions';
import { boonDue, grantBoon, offers } from './realm';

// ---------- the pick cards ----------
export interface PickOpt { label: string; hint: string; art?: string; cost?: Cost; why?: string }
export interface PickCard { key: string; kind: 'boon' | 'bid' | 'act'; title: string; text: string; pic: string; at: number; until?: number; opts: PickOpt[] }
/** The card waiting for the player, if any: a boon first, then a contract on offer (it lapses), then an act of The Flowering (it waits). */
export function pickCard(s: State): PickCard | null {
  const k = s.kingdoms[0];
  if (s.multiplayer || s.headless || s.over || s.tut >= 0 || !k?.alive || !k.human) return null;
  const era = boonDue(k);
  if (era && k.boonAt !== undefined) return { key: 'boon' + era, kind: 'boon', title: `Your oath for the ${ERA_NAMES[era]}`, text: `Swear to one of two. It lasts the whole reign.`, pic: 'era_' + era, at: k.boonAt, until: k.boonAt + BOON_FX.wait,
    opts: offers(era).map(id => ({ label: BOONS[id].name, hint: BOONS[id].desc, art: BOONS[id].art })) };
  const bid = bidView(s);
  if (bid) return bid;
  const i = pendingWork(k);
  if (i >= 0 && flowering(k)) return { key: 'act' + i, kind: 'act', title: `Act ${i + 2} of The Flowering`, text: `${WORKS[i].name}. ${WORKS[i].desc} Open the act one way; its boon lasts. Until then the work waits, and other studies may be taken up.`, pic: 'tech_the_flowering', at: k.actAt ?? s.time,
    opts: WORKS[i].opts.map((o, j) => ({ label: o.label, hint: o.need ? `${o.hint}. Needs ${o.need.text}.` : o.hint, cost: workCost(s, i, j), why: workWhy(s, k, i, j) })) };
  return null;
}
/** Answer the card that is showing. '' on success. */
export function choosePick(s: State, key: string, i: number): string {
  const p = pickCard(s), k = s.kingdoms[0]; if (!p || p.key !== key || !p.opts[i]) return 'That choice has passed.';
  if (p.kind === 'boon') { grantBoon(s, k, offers(boonDue(k))[i]); return ''; }
  if (p.kind === 'bid') return takeBid(s, i);
  return chooseWork(s, k, pendingWork(k), i);
}
