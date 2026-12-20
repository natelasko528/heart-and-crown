// After a build: PORT=49185 DPR=1 node scripts/qa.mjs scripts/orchestral-check.mjs
import assert from 'node:assert/strict';
import { press } from './box-play.mjs';

export const waitUntil = 'load';

export default async function orchestralCheck({ page, evalJs, wait }) {
  await page.waitForFunction(() => window.__hcAudio && window.__hc);
  assert(await evalJs(() => !__hcAudio.ctx() && !__hcAudio.music.info().unlocked), 'Audio before a gesture');

  // Tap the real output after the master gain. Silence effects and weather so
  // a button click or a gust cannot pass a check for a missing recording.
  await evalJs(() => {
    Object.assign(__hc.app.settings, { sfxVol: 0, light: 'day' });
    const connect = AudioNode.prototype.connect, start = AudioBufferSourceNode.prototype.start;
    const samples = new Float32Array(4096);
    let meter, active = 0, starts = 0, peak = 0;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) {
        meter = this.context.createAnalyser();
        meter.fftSize = samples.length;
        connect.call(this, meter);
      }
      return connect.call(this, dest, ...args);
    };
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      // Exclude the short looping noise buffers used for ambience.
      if (this.buffer?.duration > 8) {
        starts++;
        peak = Math.max(peak, ++active);
        this.addEventListener('ended', () => active--, { once: true });
      }
    };
    window.scoreProbe = () => {
      meter?.getFloatTimeDomainData(samples);
      let power = 0;
      for (const x of samples) power += x * x;
      const { ctx, recording, scheduled } = __hcAudio.music.info();
      return { ctx, ...recording, scheduled, active, starts, peak, rms: Math.sqrt(power / samples.length) };
    };
  });

  const tap = action => press(page, '[data-s="' + action + '"]');
  const read = () => evalJs(() => scoreProbe());
  const files = new Set();
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (response.ok() && path.includes('/assets/music/')) files.add(path);
  });
  async function hear(key, failures = 0) {
    // A retiring track may overlap its successor only during the crossfade.
    const result = await page.waitForFunction(key => {
      const m = scoreProbe();
      if (m.ctx === 'running' && m.state === 'playing' && m.playing === key &&
        m.active === 1 && m.position > .25 && m.rms > .0005) return m;
    }, { timeout: 18000, polling: 80 }, key).catch(async err => {
      throw new Error('Waiting for ' + key + ' ' + JSON.stringify(await read()), { cause: err });
    });
    const m = await result.jsonValue();
    await result.dispose();
    assert(files.has('/assets/music/' + key + '.mp3'), 'No successful MP3 response for ' + key);
    assert.equal(m.failures, failures, key);
    if (!failures) assert.equal(m.scheduled, 0, 'Synth playing alongside ' + key);
    assert(m.peak <= 2, 'More than two recordings overlapping');
    console.log(key, { seconds: m.duration, rms: +m.rms.toFixed(5), starts: m.starts });
    return m;
  }

  await tap('about');
  const first = await hear('title');
  await tap('about-close');
  await wait(600);
  const same = await read();
  assert.equal(same.starts, first.starts, 'Returning to the same music restarted it');
  assert(same.position > first.position);
  await tap('music');
  await page.waitForFunction(() => {
    const m = scoreProbe();
    return m.ctx === 'running' && m.state === 'off' && !m.active && m.rms < .00001;
  }, { timeout: 6000 });
  await tap('music');
  assert((await hear('title')).position >= same.position, 'Music lost its place on mute');
  await tap('sound');
  await page.waitForFunction(() => __hcAudio.ctx().state === 'suspended', { timeout: 6000 });
  await tap('sound');
  await hear('title');

  // Exercise the actual game-to-music adapter. Hold the simulation still
  // while the real audio clock qualifies war and a recent battle.
  await tap('new');
  await page.$eval('#seed', el => { el.value = '4242'; });
  for (const action of ['tut:0', 'start', 'brief-go']) await tap(action);
  await hear('peace');
  await page.waitForFunction(() => __hc.app.s?.time > 0);
  await evalJs(() => {
    const { app } = __hc;
    app.speed = 0;
    app.s.war[0][1] = app.s.war[1][0] = true;
  });
  await hear('war');
  await evalJs(() => {
    const { s } = __hc.app, keep = s.kingdoms[0];
    keep.alarm = { x: keep.hx, y: keep.hy, t: s.time };
  });
  await hear('battle');
  await evalJs(() => {
    const { s } = __hc.app;
    s.over = { winner: 0, type: 'conquest', time: s.time, why: 'The valley is secured.' };
  });
  await hear('victory');
  await tap('title');
  // Interrupt the victory-to-title crossfade. Loading the next scene must
  // retire the oldest recording before another source starts.
  await page.waitForFunction(() => {
    const m = scoreProbe();
    return m.playing === 'title' && m.active === 2;
  }, { timeout: 12000, polling: 50 });

  // Seed separate realm openings via the music API to avoid waiting for
  // whole movements to finish before checking each peaceful activity.
  for (const [key, focus] of [['river', 'sailing'], ['road', 'exploring'], ['market', 'prosperous'],
    ['vigil', 'night'], ['cloister', 'studying']]) {
    await evalJs(focus => {
      const { music } = __hcAudio;
      music.setState({ screen: 'title' });
      music.setState({ screen: 'game', [focus]: true });
    }, focus);
    await hear(key);
  }
  await evalJs(() => __hcAudio.music.setState({ screen: 'game', calamity: true }));
  await hear('calamity');

  // Corrupt exactly one response. Exercise the real decoder, then allow
  // recovery from the original file without a reload or another gesture.
  await evalJs(() => {
    const fetchFile = window.fetch;
    window.fetch = async (input, init) => {
      if (new URL(input.url ?? input, location.href).pathname === '/assets/music/defeat.mp3') {
        window.fetch = fetchFile;
        return new Response('damaged recording', { headers: { 'Content-Type': 'audio/mpeg' } });
      }
      return fetchFile(input, init);
    };
    __hcAudio.music.setState({ screen: 'end', won: false });
  });
  await page.waitForFunction(() => {
    const m = scoreProbe();
    return m.state === 'fallback' && m.failures === 1 && !m.active && m.scheduled > 0 && m.rms > .0005;
  }, { timeout: 12000, polling: 80 });
  await evalJs(() => window.dispatchEvent(new Event('online')));
  const recovered = await hear('defeat', 1);
  await wait(1000);
  assert.equal((await read()).scheduled, recovered.scheduled, 'Synth kept playing after recovery');
  console.log('All 12 recordings passed with gesture unlock, mute, crossfades and recovery.');
}
