// Run after a build with node scripts/qa.mjs scripts/music-check.mjs
import assert from 'node:assert/strict';

export const waitUntil = 'load';
export default async function musicCheck({ page, evalJs }) {
  await page.waitForFunction(() => window.__hcAudio);
  const result = await evalJs(async () => {
    const { Engine, validateScore, scoreSeconds } = window.__hcAudio;
    const rate = 24000;
    const simulate = (steps, probe = true) => {
      const ctx = new OfflineAudioContext(2, rate * steps.at(-1)[0], rate);
      const e = new Engine(ctx);
      if (probe) {
        e.probe = ctx.createConstantSource();
        e.probe.offset.value = .04;
        e.probe.start();
      }
      const changes = [], samples = [];
      let t = 0;
      for (const [end, state, vol = .75] of steps) {
        e.setState({ screen: 'game', ...state });
        e.setVol(true, vol, 0, t);
        for (; t < end; t += .08) {
          e.tick(t);
          const { piece, level, since } = e.info();
          if (piece !== changes.at(-1)?.piece || level !== changes.at(-1)?.level) changes.push({ piece, level, since, t });
        }
        samples.push(e.info());
      }
      return { ctx, changes, samples };
    };
    const journey = simulate([[15, {}], [16, { danger: true }], [17, {}], [19, { war: true }], [21, {}],
      [43, { sailing: true }], [49, { danger: true }], [54, {}], [57, { danger: true }], [72, {}]]);
    const buffer = await journey.ctx.startRendering(), channel = buffer.getChannelData(0);
    let low = Infinity, high = 0;
    for (let i = 3 * rate; i < channel.length; i++) {
      low = Math.min(low, channel[i]); high = Math.max(high, channel[i]);
    }
    const mute = simulate([[26, {}], [31, {}, 0], [32, {}]]);
    const campaign = simulate([[8, { war: true }], [15, { war: true, danger: true }], [33, { war: true }],
      [42, { war: true, calamity: true }], [56, {}], [57, { screen: 'end', won: true }], [58, { screen: 'title' }]]);
    const peaceful = simulate([[210, {}]]);
    const levels = [];
    for (const state of [{ sailing: true }, { exploring: true }, { prosperous: true }, { night: true }, { studying: true }]) {
      const { ctx, samples } = simulate([[12, state]], false);
      const data = (await ctx.startRendering()).getChannelData(0);
      let power = 0, peak = 0;
      for (const x of data) { power += x * x; peak = Math.max(peak, Math.abs(x)); }
      levels.push({ piece: samples[0].piece, rms: Math.sqrt(power / data.length), peak });
    }
    return { errors: validateScore(), lengths: scoreSeconds(), levels, low, high, journey: journey.changes,
      mute: mute.samples, campaign: campaign.changes, peaceful: peaceful.changes };
  });
  const { errors, lengths, levels, low, high, journey, mute, campaign, peaceful } = result;
  console.log({ levels, low, high, journey, campaign, peaceful });
  assert.deepEqual(errors, []);
  assert.deepEqual(levels.map(row => row.piece), ['river', 'road', 'market', 'vigil', 'cloister']);
  for (const { piece, rms, peak } of levels) {
    assert.ok(lengths[piece][0] >= 70 && rms > .005 && peak < .95, piece);
  }
  assert.deepEqual(journey.map(c => c.piece), ['peace', 'river', 'war', 'peace']);
  assert.ok(Math.abs(journey[1].since - (journey[0].since + 20 * 60 / 36)) < .01);
  assert.ok(journey[2].since > 44.5 && journey[2].since < 47);
  assert.ok(journey[3].since >= 66.9);
  assert.ok(low > 0 && high / low < 1.3, 'fader continuity');
  assert.ok(mute[0].pass > 0 && mute[1].piece === null && mute[2].pass === mute[0].pass);
  assert.deepEqual(campaign.map(c => [c.piece, c.level]), [['peace', 0], ['war', 0], ['war', 1], ['war', 0],
    ['calamity', 0], ['peace', 0], ['victory', 0], ['title', 0]]);
  assert.deepEqual(peaceful.map(c => c.piece), ['peace', 'road', 'peace']);
}
