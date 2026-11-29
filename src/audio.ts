// All sound is synthesised with WebAudio: no audio files.
import { app } from './app';
let ctx: AudioContext | null = null;
function ac() { if (!ctx) { try { ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch { return null; } } if (ctx.state === 'suspended') ctx.resume(); return ctx; }
function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slide = 0, delay = 0) {
  if (!app.settings.sound) return; const a = ac(); if (!a) return; const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur: number, vol = 0.1, freq = 800, delay = 0) {
  if (!app.settings.sound) return; const a = ac(); if (!a) return; const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource(); src.buffer = buf; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; const g = a.createGain(); g.gain.value = vol; src.connect(f).connect(g).connect(a.destination); src.start(t);
}
export const sfx = {
  tap: () => tone(520, 0.05, 'triangle', 0.06),
  place: () => { noise(0.12, 0.14, 300); tone(180, 0.12, 'square', 0.05, -60); },
  done: () => { tone(660, 0.1, 'triangle', 0.09); tone(880, 0.16, 'triangle', 0.09, 0, 0.09); },
  good: () => { tone(523, 0.1, 'triangle', 0.09); tone(659, 0.1, 'triangle', 0.09, 0, 0.1); tone(784, 0.2, 'triangle', 0.09, 0, 0.2); },
  bad: () => { tone(220, 0.25, 'sawtooth', 0.07, -80); },
  warn: () => { tone(440, 0.12, 'square', 0.05); tone(440, 0.12, 'square', 0.05, 0, 0.18); },
  horn: () => { tone(196, 0.5, 'sawtooth', 0.07, 30); tone(294, 0.6, 'sawtooth', 0.05, 20, 0.15); },
  clash: () => { noise(0.08, 0.1, 2500); tone(900, 0.06, 'square', 0.03, -400); },
  deny: () => tone(150, 0.12, 'square', 0.05),
  fanfare: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.1, 0, i * 0.14)),
  dirge: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.5, 'sawtooth', 0.06, 0, i * 0.3)),
};
