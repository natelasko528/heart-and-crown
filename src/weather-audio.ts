import type { Sky } from './sky';

type Strike = NonNullable<Sky['strike']>;

// Continuous weather uses the sky's gusts. Independent playback speeds and
// offsets let the layers share one noise buffer without phasing or ticking.
export class WeatherAudio {
  private air: GainNode;
  private water: GainNode;
  private rush: BiquadFilterNode;
  private whistle: BiquadFilterNode;
  private breeze?: StereoPannerNode;
  private drift: {rate: AudioParam; speed: number}[] = [];
  private nextDrop = 0;
  private lastStrike?: number;
  private pending?: { strike: Strike; at: number };
  private roll?: GainNode;

  constructor(private c: BaseAudioContext, private noise: AudioBuffer, private out: AudioNode, private random: () => number) {
    this.air = c.createGain();
    this.water = c.createGain();
    this.air.gain.value = this.water.gain.value = 0;
    this.water.connect(out);
    if (c.createStereoPanner) {
      this.breeze = c.createStereoPanner();
      this.air.connect(this.breeze).connect(out);
    } else this.air.connect(out);

    const layer = (bus: GainNode, hz: number, q: number, gain: number, speed: number, pan: number) => {
      const src = this.source(speed), filter = c.createBiquadFilter(), level = c.createGain();
      this.drift.push({rate:src.playbackRate,speed});
      filter.type = 'bandpass';
      filter.frequency.value = hz;
      filter.Q.value = q;
      level.gain.value = gain;
      src.connect(filter).connect(level).connect(this.pan(bus, pan));
      src.start(0, this.random() * noise.duration);
      return filter;
    };
    this.rush = layer(this.air, 320, .86, .62, .787, 0);
    this.whistle = layer(this.air, 680, 4.7, .29, .913, 0);
    // Rain hitting the ground under the brighter patter on the leaves.
    layer(this.water, 1210, .72, .33, .845, -.48);
    layer(this.water, 3780, 1.05, .215, .977, .47);
  }

  private source(rate: number) {
    const src = this.c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = rate;
    return src;
  }

  private pan(out: AudioNode, position: number): AudioNode {
    if (!position || !this.c.createStereoPanner) return out;
    const p = this.c.createStereoPanner();
    p.pan.value = position;
    p.connect(out);
    return p;
  }

  private burst(out: AudioNode, t: number, from: number, to: number, q: number, volume: number, attack: number, decay: number) {
    const src = this.source(.75 + this.random() * .25), f = this.c.createBiquadFilter(), g = this.c.createGain();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + attack + decay * .6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + attack);
    g.gain.setTargetAtTime(0, t + attack, decay / 5);
    src.connect(f).connect(g).connect(out);
    src.start(t, this.random() * this.noise.duration);
    src.stop(t + attack + decay * 1.6);
  }

  private thunder(t: number, strike: Strike) {
    const r = this.random, near = 1 - strike.distance, volume = .55 + .55 * strike.strength;
    const bus = this.roll = this.c.createGain();
    bus.connect(this.out);
    const front = this.pan(bus, (strike.x - .5) * 1.6);
    // A near crack, a low boom with enough midrange for phone speakers,
    // then overlapping, progressively darker returns from the hills.
    this.burst(front, t, 540 + 1450 * near, 280, .75, volume * (.24 + near * .65), .008, .24 + r() * .25);
    this.burst(front, t + .03, 320 + 180 * near, 85, .66, volume * 1.9, .045, 1.5 + r());
    for (let i = 0; i < 5; i++) {
      const delay = .14 + i * .38 + r() * .28;
      const side = this.pan(bus, (r() - .5) * .95);
      this.burst(side, t + delay, 170 + 180 * r(), 54 + r() * 66, .6, volume * (1.6 - i * .22), .07 + r() * .23, 1.45 + r() * 1.5);
    }
  }

  advance(now: number, until: number, wind: number, rain: number, direction: number, snow: boolean, strike: Sky['strike'], audible: boolean) {
    const r = this.random;
    const gust = wind * (1 + .075 * Math.sin(now * 1.31) + .095 * Math.sin(now * .71));
    // At a fixed speed the deep wind repeated every 2 / .787 seconds.
    // Vary the grain under the filter, independently of the louder gusts.
    // This works on a quiet night and keeps the four beds from locking.
    this.drift.forEach(({rate,speed},i)=>{
      const swell = Math.sin(now*(.61+i*.17)+i*2.2);
      const eddy = Math.sin(now*(1.79-i*.13)+i);
      rate.setTargetAtTime(speed*(1+.062*swell+.031*eddy+.025*gust),now,.31);
    });
    this.air.gain.setTargetAtTime(audible ? gust : 0, now, .5);
    this.breeze?.pan.setTargetAtTime(direction * .42, now, .7);
    this.rush.frequency.setTargetAtTime(210 + 260 * gust, now, .37);
    this.whistle.frequency.setTargetAtTime((snow ? 710 : 350) + 420 * gust, now, .48);
    this.water.gain.setTargetAtTime(audible ? Math.pow(rain, .65) : 0, now, .27);

    if (audible && rain > .035) {
      if (this.nextDrop < now) this.nextDrop = now + r() * .08;
      while (this.nextDrop < until) {
        const f = 1050 + r() * 3100;
        this.burst(this.pan(this.water, r() * 1.8 - .9), this.nextDrop, f, f * (.48 + r() * .4),
          1.1 + r() * 2.7, .22 + r() * .53, .002, .025 + r() * .06);
        this.nextDrop += .024 - Math.log(1 - r()) / (4 + 15 * rain);
      }
    }

    // A paused simulation may present the same flash for minutes. Consume
    // each id once, even on mute. Let the audio clock carry the delayed roll.
    if (strike && strike.id !== this.lastStrike) {
      this.lastStrike = strike.id;
      const delay = .29 + 1.67 * strike.distance;
      if (strike.age < delay + .45) this.pending = { strike, at: now + Math.max(.05, delay - strike.age) };
    }
    if (!audible || rain === 0) {
      this.pending = undefined;
      this.roll?.gain.setTargetAtTime(0, now, .09);
      this.roll = undefined;
    } else if (this.pending && this.pending.at < until) {
      this.thunder(Math.max(now, this.pending.at), this.pending.strike);
      this.pending = undefined;
    }
  }
}
