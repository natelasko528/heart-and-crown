import { T, type BType } from './data';
import { N8 } from './terrain';
import type { Kingdom, State } from './sim';

export const PRACTICE_BONUS = .2;
const practice: Record<string, { building: BType; source: string }> = {
  crop_rotation: { building: 'farm', source: 'a farm on rich soil by water' },
  forestry: { building: 'lumber', source: 'a lumber camp by 3 forest tiles' },
  masonry: { building: 'quarry', source: 'a quarry by 3 empty hills' },
  guilds: { building: 'harbor', source: 'a harbor' },
};

// Placement and study progress share the same terrain and visibility rules.
// A preview can reserve one hill without touching the building or fog grids.
function qualifies(s: State, k: Kingdom, type: BType, col: number, row: number, reserved = -1) {
  const checkFog = k.human && !s.headless;
  const at = row * s.w + col;
  if (checkFog && !s.explored[at]) return false;
  if (type === 'harbor') return true;
  if (type === 'farm' && s.terrain[at] !== T.FERTILE) return false;
  let nearby = 0;
  for (const [dx, dy] of N8) {
    const x = col + dx, y = row + dy;
    if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
    const i = y * s.w + x;
    if (checkFog && !s.explored[i]) continue;
    const tile = s.terrain[i];
    if (type === 'farm' && (tile === T.WATER || tile === T.FORD)) return true;
    if (type === 'lumber' && tile === T.FOREST) nearby++;
    if (type === 'quarry' && tile === T.HILL && !s.bAt[i] && i !== reserved) nearby++;
    if (nearby >= 3) return true;
  }
  return false;
}

export function practicalStudy(s: State, k: Kingdom, id: string | null) {
  const rule = id && practice[id];
  if (!rule) return;
  const active = s.buildings.some(b => b.owner === k.id && b.type === rule.building &&
    b.prog >= 1 && b.hp > 0 && qualifies(s, k, b.type, b.x, b.y));
  return { source: rule.source, active };
}

export type StudyPreview = { gain?: string; loss?: string };
// Snapshot the existing sources once per placement scan. Sites already under
// construction will teach the subject too, so don't offer a stacking bonus.
export function previewStudy(s: State, k: Kingdom, type: BType) {
  const subject = Object.keys(practice).find(id => practice[id].building === type && !k.techs.includes(id));
  const known = s.buildings.filter(b => b.owner === k.id && b.hp > 0 &&
    (b.type === 'quarry' || (subject && b.type === type)) && qualifies(s, k, b.type, b.x, b.y));
  const quarries = k.techs.includes('masonry') ? [] : known.filter(b => b.type === 'quarry' && b.prog >= 1);
  const existing = subject && known.filter(b => b.type === type);
  return (x: number, y: number): StudyPreview => {
    const at = y * s.w + x;
    const replaces = quarries.length > 0 && s.terrain[at] === T.HILL &&
      !quarries.some(q => qualifies(s, k, q.type, q.x, q.y, at));
    const adds = subject && existing && (!existing.length || (type === 'quarry' && replaces)) &&
      qualifies(s, k, type, x, y);
    return { gain: adds ? subject : undefined, loss: replaces ? 'masonry' : undefined };
  };
}
