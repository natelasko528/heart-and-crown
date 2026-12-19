import { firstSide, reveal, type State } from './sim';

// Each bit represents a kingdom. An ally can lend its own scouts, never
// the scouts of a third crown with which it has a separate agreement.
export function sightOwners(s: State, seat: number): number {
  if (!s.multiplayer) return 1 << seat;
  const viewer = s.kingdoms[seat];
  if (!viewer) return 0;
  if (s.coop || s.teams) {
    let team = 0;
    for (const k of s.kingdoms) if (firstSide(s,k)===firstSide(s,viewer) && k.alive) team |= 1 << k.id;
    return team;
  }
  if (!viewer.alive) return 0;
  let mask = 1 << seat;
  for (const {a, b, alliance} of s.treaties?.pairs ?? []) {
    if (!alliance || s.time + 1e-7 >= alliance.until || (a !== seat && b !== seat)) continue;
    const ally = s.kingdoms[a === seat ? b : a];
    if (ally?.alive && ally.human) mask |= 1 << ally.id;
  }
  return mask;
}

// Several orders can apply on the same tick. The previous order may have
// just ratified an alliance, so never use the camera's cached sight here.
export function fieldVisible(s: State, seat: number, x: number, y: number) {
  if (x < 0 || y < 0 || x >= s.w || y >= s.h) return false;
  const sight = new Uint8Array(s.w * s.h);
  reveal(s, sight, seat);
  return sight[Math.floor(y) * s.w + Math.floor(x)] === 1;
}
