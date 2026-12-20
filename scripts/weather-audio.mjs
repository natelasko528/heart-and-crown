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
      // Check all four layer periods in both ears. Their sample rates differ
      // from the original buffer duration, even in clear weather.
      let repetition=0;
      for (const channel of [left,right]) for (const speed of [.787,.913,.845,.977]) {
        const lag=Math.round(2*rate/speed);
        let dot=0,first=0,second=0;
        for(let i=rate+lag;i<channel.length;i++){
          const x=channel[i-lag], y=channel[i];
          dot+=x*y; first+=x*x; second+=y*y;
        }
        if(first*second>0)repetition=Math.max(repetition,Math.abs(dot/Math.sqrt(first*second)));
      }
      const rms = sum => Math.sqrt(sum / (left.length - rate));
      return { repetition, rms: rms(power), stereo: rms(side), peak, correlation: cross / Math.sqrt(a * b), calls };
    };
    return Promise.all([render('clear'), render('rain'), render('storm'), render('storm', 0),
      render('storm', .75, 2.48, 1912), render('storm', .75, 3.6, 1739), render('storm', .75, 2.48, 1912, true)]);
  });
  const [clear, rain, storm, muted, near, far, snow] = levels;
  console.table(levels);
  for(const bed of [clear,rain,storm]) assert.ok(bed.repetition<.25,'Audible weather loop');
  assert.ok(clear.rms > .001, 'Missing wind with Music off');
  assert.ok(rain.rms > clear.rms * 1.4 && storm.rms > rain.rms * 1.1, 'Weather levels should be distinct');
  assert.ok(rain.stereo > .001 && Math.abs(rain.correlation) < .25, 'Rain should move beyond one repeated noise buffer');
  assert.ok(muted.peak < .00001, 'Effects off must silence weather');
  assert.deepEqual([near.calls.length, far.calls.length, snow.calls.length], [1, 1, 0]);
  assert.ok(near.calls[0] > .1 && far.calls[0] > near.calls[0] + .5, 'Thunder follows the flash at a distance');
  assert.ok(near.peak > storm.peak && near.peak < 1, 'Thunder should be audible without clipping');

  // The first two channels are the actual master. Meter weather separately
  // and split dry combat effects before the room reflections reach them.
  const mixes = await evalJs(async () => {
    const { app, view } = window.__hc, { Engine } = window.__hcAudio;
    const original = { s: app.s, settings: app.settings, cam: app.cam };
    const size = { width:view.width, height:view.height, field:view.field };
    const rate = 44100, jobs = [];
    try {
      Object.assign(view,{width:640,height:480,field:false});
      app.s = {seed:1,time:0};
      app.cam = {x:0,y:0,z:1};
      for (const weatherMix of ['mute','soft','half','normal']) {
        app.settings = {...original.settings,three:false,weather:'storm',light:'night',weatherMix,spatial:'stereo'};
        const ctx = new OfflineAudioContext(5,rate*5,rate);
        const engine = new Engine(ctx), split = ctx.createChannelSplitter(2), meters = ctx.createChannelMerger(5);
        engine.amb.weatherBus.connect(meters,0,2);
        engine.sfxIn.connect(split);
        split.connect(meters,0,3); split.connect(meters,1,4);
        meters.connect(ctx.destination);
        engine.setState({screen:'game'});
        engine.setVol(true,0,.75,0);
        for (let t=0;t<5;t+=.08) {
          // Restore the same full and muted levels on every running engine.
          if(t>=3)app.settings.weatherMix=t<4?'normal':'mute';
          engine.tick(t);
        }
        // Same tile, observed first on the left and then on the right.
        const point={x:5,y:5};
        app.cam.x=240; engine.playEffect('clash',.4,point);
        app.cam.x=-240; engine.playEffect('clash',1.25,point);
        app.settings.spatial='center'; engine.playEffect('clash',2.1,point);
        jobs.push({weatherMix,ctx});
      }
    } finally {
      Object.assign(view,size); Object.assign(app,original);
    }
    return Promise.all(jobs.map(async ({weatherMix,ctx})=>{
      const output=await ctx.startRendering();
      const rms=(channel,from,to)=>{
        const samples=output.getChannelData(channel);
        const start=Math.round(rate*from),end=Math.round(rate*to);
        let sum=0;
        for(let i=start;i<end;i++)sum+=samples[i]**2;
        return Math.sqrt(sum/(end-start));
      };
      const pair=t=>[rms(3,t,t+.3),rms(4,t,t+.3)];
      return {weatherMix,weather:rms(2,.6,3),startup:rms(2,0,.6),
        restored:rms(2,3.6,3.95),faded:rms(2,4.7,5),
        left:pair(.4),right:pair(1.25),center:pair(2.1),master:rms(0,.4,.7)};
    }));
  });
  console.log('Weather and camera-relative combat RMS',mixes);
  const normal=mixes[3].weather;
  assert(normal>.001,'Weather signal absent');
  for(const [index,m] of mixes.entries()){
    const gain=[0,.25,.5,1][index];
    assert(Math.abs(m.weather/normal-gain)<.001,m.weatherMix+' weather level');
    assert(Math.abs(m.restored/mixes[3].restored-1)<.001&&m.faded<.00001,'Weather must respond during play');
    assert(m.left[0]>2*m.left[1]&&m.right[1]>2*m.right[0],'Combat must move with the camera');
    assert(Math.abs(m.center[0]-m.center[1])<.00001,'Center option must balance combat');
    assert(Math.min(...m.left,...m.right,...m.center,m.master)>.0001,'Missing combat with '+m.weatherMix+' weather');
  }
  assert(mixes[0].startup<.000001,'Muted weather must start silent');

  // Play the real instruments and weather together. Leave the stereo master
  // on channels 0/1 and meter each bus separately on two spare channels.
  const mix = await evalJs(async () => {
    const { app } = window.__hc, { Engine } = window.__hcAudio;
    const original = { s: app.s, settings: app.settings };
    const rate = 44100, seconds = 34;
    const ctx = new OfflineAudioContext(4, seconds * rate, rate);
    const engine = new Engine(ctx), meters = ctx.createChannelMerger(4);
    engine.musicIn.connect(meters, 0, 2);
    engine.ambIn.connect(meters, 0, 3);
    meters.connect(ctx.destination);
    const changes = [];
    try {
      app.s = { seed: 1, time: 0 };
      app.settings = { ...original.settings };
      for (let t = 0; t < seconds; t += .08) {
        app.s.time = t;
        app.settings.light = t < 20 ? 'day' : 'night';
        app.settings.weather = t < 5 ? 'clear' : t < 11 ? 'rain' : t < 19 ? 'storm' : t < 24 ? 'rain' : 'clear';
        engine.setState({ screen: 'game', sailing: true, danger: t >= 9 && t < 13 });
        engine.tick(t);
        const { piece, level, since } = engine.info();
        if (piece !== changes.at(-1)?.piece) changes.push({ piece, level, since });
      }
    } finally {
      Object.assign(app, original);
    }
    const buffer = await ctx.startRendering();
    const meter = (channel, start = 0, end = seconds) => {
      const samples = buffer.getChannelData(channel);
      let peak = 0, power = 0;
      for (let i = Math.round(start * rate); i < Math.round(end * rate); i++) {
        peak = Math.max(peak, Math.abs(samples[i]));
        power += samples[i] ** 2;
      }
      return { rms: Math.sqrt(power / ((end - start) * rate)), peak };
    };
    const master = [meter(0), meter(1)];
    const music = changes.map(({ since }) => meter(2, since, since + 5));
    const weather = [meter(3, 2, 5), meter(3, 7, 10), meter(3, 15, 18), meter(3, 28, 31)];
    let floor = Infinity;
    for (let t = 1; t < seconds; t += .25) {
      floor = Math.min(floor, meter(0, t, t + .25).rms, meter(1, t, t + .25).rms);
    }
    return { master, changes, music, weather, floor };
  });
  console.log(mix);
  assert.deepEqual(mix.changes.map(c => [c.piece, c.level]), [['river', 0], ['war', 1], ['vigil', 0]]);
  assert.ok(mix.music.every(m => m.rms > .005), 'Missing instruments during the weather changes');
  const [wind, shower, thunder, calm] = mix.weather;
  assert.ok(shower.rms > wind.rms && thunder.peak > shower.peak && calm.rms < shower.rms, 'Missing weather transition');
  assert.ok(mix.master.every(m => m.peak < .95 && m.rms > .005), 'Silent or clipped stereo mix');
  assert.ok(mix.floor > .001, 'Dropout while the score and weather change');
}
