import { generals } from './generals';
import type { State } from './sim';

export const NAME_LIMIT = 22;
export const MIN_TERM = 30;
const SAFE_FOR = 8;
const EPS = 1e-7;

// A commission changes command of the existing general slot. Troop orders,
// injuries, position and all combat timers belong to that slot.
const staff = [
  { id: 'rowan', name: 'Rowan Vale', fee: 18, bonus: { label: 'March warden', morale: .25, cohesion: .2, radius: 3 } },
  { id: 'edith', name: 'Edith Bell', fee: 32, bonus: { label: 'Standard bearer', morale: .65, cohesion: 0, radius: 4 } },
  { id: 'hugh', name: 'Hugh Ironwood', fee: 32, bonus: { label: 'Drill master', morale: 0, cohesion: .6, radius: 4 } },
  { id: 'maud', name: 'Maud of Fenwick', fee: 48, bonus: { label: 'High marshal', morale: .4, cohesion: .4, radius: 3 } },
  { id: 'captain', name: 'Alden Pike', fee: 0, bonus: { label: 'Acting captain', morale: 0, cohesion: 0, radius: 0 } },
] as const;
type OfficerId = typeof staff[number]['id'];
export interface OfficerState {
  id: OfficerId;
  name: string;
  availableAt: number;
  // Retain each officer's chosen name through dismissal and reappointment.
  aliases: Partial<Record<OfficerId, string>>;
}
const find = (id: unknown) => staff.find(person => person.id === id);
const clean = (name: string) => name.normalize('NFC').trim().replace(/ +/g, ' ');
export const proper = (n: unknown): n is string => typeof n === 'string' && n.length <= NAME_LIMIT &&
  n === clean(n) && /^\p{L}[\p{L}\p{M}]*(?:[ '’-]\p{L}[\p{L}\p{M}]*)*$/u.test(n);
const names = (aliases: OfficerState['aliases']) => staff.map(person => aliases[person.id] ?? person.name);

export function validOfficer(o: unknown): o is OfficerState {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const { id, name, availableAt, aliases } = o as OfficerState;
  const person = find(id);
  if (!person || !proper(name) || !Number.isFinite(availableAt) || availableAt < 0 ||
      !aliases || typeof aliases !== 'object' || Array.isArray(aliases)) return false;
  if (!Object.entries(aliases).every(([key, value]) => find(key) && proper(value))) return false;
  return name === (aliases[id] ?? person.name) &&
    new Set(names(aliases).map(n => n.toLowerCase())).size === staff.length;
}

export function officerBonus(s: State, owner: number) {
  return (find(s.generals?.[owner]?.officer?.id) ?? staff[0]).bonus;
}

function changeWhy(s: State) {
  if (s.over || !s.kingdoms[0]?.alive) return 'The reign has ended.';
  const g = generals(s)[0];
  const remaining = (until: number) => Math.max(0, Math.ceil(until - s.time - EPS));
  const safe = remaining(g.hurtAt + SAFE_FOR);
  const term = remaining(g.officer?.availableAt ?? 0);
  if (g.hp <= 0 || remaining(g.downUntil)) return 'Wait for your general to recover before changing command.';
  if (safe) return 'Under attack. Stay unharmed for ' + safe + 's to change command.';
  return term ? 'The commission runs for ' + term + 's more. Resume play to change command.' : '';
}

export function officerRoster(s: State) {
  const o = generals(s)[0].officer;
  const roster = staff.map(p => ({...p, name: o?.aliases[p.id] ?? p.name}));
  const current = roster.find(p => p.id === (o?.id ?? 'rowan'))!;
  return {
    current, candidates: roster.filter(p => p !== current && p.id !== 'captain'),
    captain: roster.find(p => p.id === 'captain')!,
    reason: changeWhy(s),
  };
}

export function renameOfficer(s: State, input: string): string {
  if (s.over || !s.kingdoms[0]?.alive) return 'The reign has ended.';
  const name = clean(input);
  if (!proper(name)) return 'Use up to ' + NAME_LIMIT + ' letters, spaces, hyphens or apostrophes.';
  const g = generals(s)[0], old = g.officer;
  const id = old?.id ?? 'rowan';
  const aliases = {...old?.aliases, [id]: name};
  if (new Set(names(aliases).map(n => n.toLowerCase())).size !== staff.length) return 'Another officer already has that name.';
  g.officer = {id, name, availableAt: old?.availableAt ?? 0, aliases};
  return '';
}

/** Hire directly over the incumbent, or hand over to the free captain. */
export function appointOfficer(s: State, id: string): string {
  const person = find(id);
  if (!person) return 'That officer is unavailable.';
  const why = changeWhy(s);
  if (why) return why;
  const g = generals(s)[0], old = g.officer;
  if (person.id === (old?.id ?? 'rowan')) return 'Already in command.';
  const treasury = s.kingdoms[0].res;
  if (person.fee && !(treasury.gold >= person.fee)) return 'You need ' + person.fee + ' gold.';
  const aliases = old?.aliases ?? {};
  treasury.gold -= person.fee;
  g.officer = {
    id: person.id, name: aliases[person.id] ?? person.name, aliases,
    availableAt: person.id === 'captain' ? 0 : s.time + MIN_TERM,
  };
  return '';
}
