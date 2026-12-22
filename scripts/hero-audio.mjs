// Run after building with node scripts/qa.mjs scripts/hero-audio.mjs
import assert from 'node:assert/strict';
export const waitUntil = 'load';

export default async function check({ page, evalJs, tapXY }) {
  await page.waitForFunction(() => window.__hcAudio && window.__hc);
  // Measure the real stereo output before and after the recordings decode.
  const render = () => evalJs(async () => {
    const { Engine, heroFoley } = window.__hcAudio;
    const cues = [['step', 0], ['step', 0], ['step', 2], ['step', 3], ['step', 5],
      ['attack', 0], ['attack', 1], ['attack', 2], ['hit', 0], ['hit', 2],
      ['blocked'], ['lift'], ['parry'], ['hurt'], ['draw', 0], ['draw', 1], ['loose', 0], ['loose', 1],
      ['attack', 0, 'spear'], ['attack', 0, 'axe'],
      ['attack', 0, 'sword','backhand'], ['attack', 1, 'sword','point'],
      ['attack', 0, 'axe','hewingCut']];
    const rate = 44100;
    const ctx = new OfflineAudioContext(2, (cues.length + 2) * rate, rate);
    const engine = new Engine(ctx);
    cues.forEach((args, i) => heroFoley(engine, i + .25, ...args));
    engine.setVol(true, 0, 0, cues.length + .2);
    heroFoley(engine, cues.length + 1.5, 'hit', 2);
    const buf = await ctx.startRendering();
    const l = buf.getChannelData(0), r = buf.getChannelData(1);
    function meter(at, duration) {
      const start = Math.round(at * rate), n = Math.round(duration * rate);
      let left = 0, right = 0, peak = 0;
      for (let i = start; i < start + n; i++) {
        left += l[i] ** 2;
        right += r[i] ** 2;
        peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      }
      return { peak, rms: Math.sqrt((left + right) / (2 * n)), pan: (right - left) / (right + left || 1) };
    }
    return {
      readings: cues.map((_, i) => meter(i + .25, .37)),
      rushes: [18,19].map(i=>[meter(i+.45,.055).rms,meter(i+.55,.055).rms]),
      windup: [5,6,20,21,22].map(i=>meter(i+.25,.09)),
      muted: meter(cues.length + 1.5, .3).peak
    };
  });
  const dry = await render();
  await tapXY(10, 10);
  await page.waitForFunction(() => window.__hcAudio.music.info().samples >= 73 &&
    window.__hcAudio.ctx()?.state === 'running', { timeout: 30000 });
  const full = await render();
  for (const { readings, windup, muted, rushes } of [dry, full]) {
    const [spear,axe]=rushes;
    assert(spear[0]>spear[1]&&axe[1]>axe[0], 'Spear rush should peak earlier than the axe');
    const [left, right, forest, stone, ford, cut, backhand, finish, hit, heavy, block, lift, parry] = readings;
    assert(readings.every(({ peak, rms }) => peak < 1 && rms > .001));
    assert(left.pan < 0 && right.pan > 0, 'Alternating feet');
    assert(Math.max(left.rms, right.rms) < Math.min(forest.rms, stone.rms, ford.rms), 'Soft ground');
    assert(finish.rms > Math.max(cut.rms, backhand.rms) && heavy.rms > hit.rms, 'Heavier finisher');
    assert(lift.pan < 0 && lift.rms < block.rms && lift.rms < parry.rms, 'Quiet shield lift');
    assert(windup[0].pan > 0 && windup[1].pan < 0);
    assert(windup[2].pan<0&&windup[3].pan>0&&windup[4].pan>0,'Pan must follow the actual attack direction');
    assert(muted < .0001);
  }
  for (const i of [8, 9, 10, 12]) assert(Math.abs(full.readings[i].rms - dry.readings[i].rms) > .001, 'Recorded layer');
  // Inspect both shared clash takes before mixing. The immediate synthetic
  // thump would otherwise mask a late start in the recording.
  const onsets = await evalJs(() => {
    const { Engine, heroFoley } = window.__hcAudio;
    const ctx = new OfflineAudioContext(2, 88200, 44100), engine = new Engine(ctx);
    const make = ctx.createBufferSource.bind(ctx), sources = [];
    ctx.createBufferSource = () => {
      const source = make();
      sources.push(source);
      return source;
    };
    heroFoley(engine, 0, 'blocked');
    heroFoley(engine, 1, 'blocked');
    return sources.filter(s => !s.loop).map(({ buffer }) => {
      const pcm = buffer.getChannelData(0);
      let peak = 0;
      for (const sample of pcm) peak = Math.max(peak, Math.abs(sample));
      return pcm.findIndex(v => Math.abs(v) > peak * .25) / buffer.sampleRate;
    });
  });
  assert.equal(onsets.length, 2);
  assert(onsets.every(t => t >= 0 && t < .015), 'Map and shield knocks must start at contact');
  const events = await evalJs(() => {
    const { buildingAudio, sfx } = window.__hcAudio;
    const original = { burn: sfx.burn, collapse: sfx.collapse }, log = [];
    const s = { w: 4, time: 1, rubble: [{ x: 1, y: 1, t: 1 }], bAt: [], buildings: [] };
    const frame = (enabled = true, visible = true) => buildingAudio(s, enabled, () => visible);
    const collapse = () => s.rubble.push({ x: 1, y: 1, t: s.time });
    try {
      sfx.collapse = () => log.push('collapse ' + s.time);
      sfx.burn = () => log.push('burn ' + s.time);
      frame(); // Loaded rubble
      s.time++; collapse(); frame(false); frame(); // Pause then resume
      s.time++; collapse(); frame(true, false); frame(); // Fog then reveal
      s.time++; collapse(); collapse(); frame(); frame(); // One cue across redraws
      s.time++; s.bAt[5] = 1; collapse(); frame(); // Rebuilt
      s.buildings.push({ prog: 1, hp: 59, maxHp: 100, x: 1, y: 1 });
      s.time++; frame(true, false);
      s.time++; frame(false);
      s.time++; frame(); frame();
      s.time++; s.buildings[0].hp = 60; frame();
      return log;
    } finally {
      Object.assign(sfx, original);
    }
  });
  assert.deepEqual(events, ['collapse 4', 'burn 8']);
  const calls = await evalJs(() => {
    const { app } = window.__hc, { music, sfx } = window.__hcAudio;
    const original = { s: app.s, speed: app.speed, settings: app.settings };
    const initial = music.info().samplePlays;
    function play() {
      sfx.heroContact(0, false);
      return music.info().samplePlays - initial;
    }
    try {
      app.s = {};
      app.settings = { ...app.settings, sound: true, sfxVol: .75 };
      app.speed = 0;
      const paused = play();
      app.speed = 1;
      app.settings.sfxVol = 0;
      const muted = play();
      app.settings.sfxVol = .75;
      return [paused, muted, play(), play()];
    } finally {
      Object.assign(app, original);
    }
  });
  assert.deepEqual(calls, [0, 0, 1, 1]);
  console.log('General audio, map impact timing and building sounds passed.');
}
