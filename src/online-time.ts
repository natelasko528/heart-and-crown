import { DT } from './sim/data';

// Keep the same one-tick interpolation window as solo play. Never predict
// purchases, combat or movement beyond the last confirmed simulation sample.
const stepMs = DT * 1000;
export function renderRemainder(now: number, start: number) {
  return Math.min(DT - 1e-6, Math.max(0, (now - start) / 1000));
}

// Ordered lockstep playout. Direct links usually have nothing queued. When a
// relay delivers several ticks together, present them at simulation speed.
// Orders and checksums stay in the exact sequence in which the host sent them.
export class MatchPlayback {
  private pending: { tick: boolean; apply: () => void }[] = [];
  private ticks = 0;
  private start = -Infinity;

  push(tick: boolean, apply: () => void) {
    this.pending.push({ tick, apply });
    if (tick) this.ticks++;
    // Bound memory even when a background tab gets no animation frames.
    if (this.pending.length >= 64) this.flush();
  }

  flush() {
    this.advance(performance.now(), true);
  }

  advance(now: number, drain = false) {
    let steps = 0;
    while (this.pending.length) {
      const next = this.pending[0];
      if (next.tick) {
        const due = this.start + stepMs;
        // Skip the wait on a long outage, but limit catch-up work per draw.
        if (!drain && (steps >= 4 || (now < due && this.ticks <= 3))) break;
        this.ticks--;
        steps++;
        // Retain fractional frame time. Re-anchor after a stall instead of
        // trying to play the entire gap at once.
        this.start = now - due > stepMs / 2 ? now : Math.min(now, due);
      }
      this.pending.shift();
      next.apply();
    }
    return Number.isFinite(this.start) ? renderRemainder(now, this.start) : 0;
  }
}
