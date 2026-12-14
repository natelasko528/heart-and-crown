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

// A working site teaches one subject. Recompute from the realm itself so
// destroying or rebuilding a site changes the rate without changing progress.
export function practicalStudy(s: State, k: Kingdom, id: string | null) {
  const rule = id && practice[id];
  if (!rule) return;
  const checkFog = k.human && !s.headless;
  const active = s.buildings.some(b => {
    if (b.owner !== k.id || b.type !== rule.building || b.prog < 1 || b.hp <= 0) return false;
    const at = b.y * s.w + b.x;
    if (checkFog && !s.explored[at]) return false;
    if (b.type === 'harbor') return true;
    if (b.type === 'farm' && s.terrain[at] !== T.FERTILE) return false;
    let nearby = 0;
    for (const [dx, dy] of N8) {
      const x = b.x + dx, y = b.y + dy;
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      const i = y * s.w + x;
      if (checkFog && !s.explored[i]) continue;
      const tile = s.terrain[i];
      if (b.type === 'farm' && (tile === T.WATER || tile === T.FORD)) return true;
      if (b.type === 'lumber' && tile === T.FOREST) nearby++;
      if (b.type === 'quarry' && tile === T.HILL && !s.bAt[i]) nearby++;
      if (nearby >= 3) return true;
    }
    return false;
  });
  return { source: rule.source, active };
}
