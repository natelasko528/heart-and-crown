// Run after a build with node scripts/qa.mjs scripts/weather-audio.mjs
import assert from 'node:assert/strict';

export const waitUntil = 'load';
export default async function weatherAudio({ page, evalJs }) {
  await page.waitForFunction(() => window.__hc && window.__hcAudio);
  const levels = await evalJs(async () => {
    const { app } = window.__hc, { Engine } = window.__hcAudio;
    const original = { s: app.s, settings: app.settings };
    const rate = 44100, seconds = 5;
    const render = async (weather, effects = .75, time = 0, seed = 1, snow = false) => {
      const context = new OfflineAudioContext(2, seconds * rate, rate);
      const engine = new Engine(context), calls = [];
      const atmosphere = engine.amb.weather;
      const roll = atmosphere.thunder.bind(atmosphere);
      atmosphere.thunder = (t, strike) => { calls.push(t); roll(t, strike); };
      try {
        // Pause through the thunder, change the settings, then run at 2x
        // while the same strike is visible. It must not replay.
        app.s = { seed, time, kingdoms: [{ famineUntil: snow ? 120 : 0 }] };
        app.settings = { ...original.settings, light: 'night', weather };
        engine.setState({ screen: 'game' });
        engine.setVol(true, 0, effects, 0);
        for (let t = 0; t < seconds; t += .08) {
          if (time) {
            app.settings.weather = t >= 2.4 && t < 2.7 ? 'clear' : weather;
            engine.setVol(t < 3.3 || t >= 3.6, 0, t >= 2.9 && t < 3.1 ? 0 : effects, t);
            app.s.time = time + Math.max(0, t - 3.8) * 2;
          }
          engine.tick(t);
        }
      } finally {
        Object.assign(app, original);
      }
      const audio = await context.startRendering();
      const left = audio.getChannelData(0), right = audio.getChannelData(1);
      let power = 0, side = 0, peak = 0, cross = 0, a = 0, b = 0;
      for (let i = 0; i < left.length; i++) {
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
        if (i < rate) continue;
        power += (left[i] ** 2 + right[i] ** 2) / 2;
        side += (left[i] - right[i]) ** 2 / 4;
        if (i >= 3 * rate) {
          const prior = left[i - 2 * rate];
          cross += prior * left[i];
          a += prior ** 2;
          b += left[i] ** 2;
        }
      }
      const rms = sum => Math.sqrt(sum / (left.length - rate));
      return { rms: rms(power), stereo: rms(side), peak, correlation: cross / Math.sqrt(a * b), calls };
    };
    return Promise.all([render('clear'), render('rain'), render('storm'), render('storm', 0),
      render('storm', .75, 2.48, 1912), render('storm', .75, 3.6, 1739), render('storm', .75, 2.48, 1912, true)]);
  });
  const [clear, rain, storm, muted, near, far, snow] = levels;
  console.table(levels);
  assert.ok(clear.rms > .001, 'Missing wind with Music off');
  assert.ok(rain.rms > clear.rms * 1.4 && storm.rms > rain.rms * 1.1, 'Weather levels should be distinct');
  assert.ok(rain.stereo > .001 && Math.abs(rain.correlation) < .25, 'Rain should move beyond one repeated noise buffer');
  assert.ok(muted.peak < .00001, 'Effects off must silence weather');
  assert.deepEqual([near.calls.length, far.calls.length, snow.calls.length], [1, 1, 0]);
  assert.ok(near.calls[0] > .1 && far.calls[0] > near.calls[0] + .5, 'Thunder follows the flash at a distance');
  assert.ok(near.peak > storm.peak && near.peak < 1, 'Thunder should be audible without clipping');
}
