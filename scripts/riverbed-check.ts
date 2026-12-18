// npx tsx scripts/riverbed-check.ts
import assert from 'node:assert/strict';
import { DAY_SECONDS, skyAt } from '../src/sky';
import { landscape, RIVER_LEVEL, type MapData } from '../src/world/ground';
import { T } from '../src/sim/data';

for (const seed of [1, 1739, 999999]) {
  const labels = new Set(), weather = new Set();
  for (let i = 0; i <= 504; i++) {
    const a = skyAt(i, seed);
    assert.deepEqual(a, skyAt(i, seed));
    assert.equal(a.hour, skyAt(i + DAY_SECONDS, seed).hour);
    labels.add(a.label);
    weather.add(a.weather);
    if (i && i % 63 === 0) {
      const prev = skyAt(i - 1e-6, seed);
      for (const k of ['wind', 'rain', 'cloud', 'mist', 'daylight'] as const)
        assert.ok(Math.abs(a[k] - prev[k]) < 1e-5, k + ' jumps at ' + i);
    }
  }
  assert.deepEqual(labels, new Set(['Dawn','Day','Dusk','Night']));
  assert.deepEqual(weather, new Set(['Clear','Cloudy','Rain','Mist','Storm','Snow']));
  const storm = skyAt(123, seed, { light: 'night', weather: 'storm' });
  assert.equal(storm.label, 'Night');
  assert.equal(storm.weather, 'Storm');
  assert.equal(storm.daylight, 0);
  assert.deepEqual(skyAt(60, seed, {light:'unknown',weather:'constructor'}), skyAt(60, seed));
}

const s: MapData = { w:5, h:5, seed:37, terrain:Array(25).fill(T.FOREST), explored:Array(25).fill(1), bAt:Array(25).fill(0) };
s.explored[7] = 0;
for(let k=10;k<15;k++) s.terrain[k]=T.WATER;
s.terrain[12]=T.FORD;
const a = landscape(s);
s.terrain[7] = T.WATER;
s.bAt[7] = 100;
const b = landscape(s);
assert.deepEqual(a.banks,b.banks);
for(const type of ['ground','water'] as const) {
  const x=a[type], y=b[type];
  for (const [key, attr] of Object.entries(x.attributes)) {
    assert.ok(attr.array.every(Number.isFinite));
    assert.deepEqual(attr.array,y.attributes[key].array);
  }
  assert.ok(x.index!.count>0);
  assert.deepEqual(x.index!.array,y.index!.array);
  assert.ok(x.index!.array.every(i=>i<x.attributes.position.count));
}
const g=a.ground.attributes.position;
for(let col=0;col<5;col++) {
  let found=false;
  for(let i=0;i<g.count;i++) if(Math.hypot(g.getX(i)-col-.5,g.getZ(i)-2.5)<.05){
    found=true;
    assert.ok(g.getY(i)<RIVER_LEVEL);
  }
  assert.ok(found);
}
console.log('Sky transitions, weather overrides, river levels and unexplored banks passed');

// Both hulls must fit on a single-tile route, including on either side of
// a crossing. Probe the actual riverbed and the depth seen by the shader.
for(const seed of [1,37,96,1739,6081]){
  const strip=landscape({...s,seed,explored:Array(25).fill(1),
    terrain:Array.from({length:25},(_,i)=>i===12?T.FORD:i%5===2?T.WATER:T.HILL)});
  for(const geo of [strip.ground,strip.water]){
    const p=geo.attributes.position;
    let tested=0;
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getX(i)-2.5)>.42||p.getZ(i)<.5||p.getZ(i)>4.5)continue;
      const depth=geo===strip.water?geo.attributes.current.getZ(i):RIVER_LEVEL-p.getY(i);
      assert.ok(depth>.025,'dry or shallow passing lane');
      tested++;
    }
    assert.ok(tested>200);
  }
}

const winter=skyAt(43.2,1739,{weather:'storm'},true);
assert.equal(winter.weather,'Snow');
assert.equal(winter.strike,null);
assert.equal(winter.rain,0);

const strikes = new Map<number,number>(), directions = new Set(), intensities = new Set();
for (let i=0;i<1800;i++) {
  const t=i/10;
  const storm=skyAt(t,1739,{weather:'storm'});
  assert.equal(skyAt(t,1739,{weather:'rain'}).strike,null);
  if(storm.strike&&!strikes.has(storm.strike.id)) strikes.set(storm.strike.id,t);
  directions.add(Math.round(storm.direction*10));
  intensities.add(Math.round(storm.rain*100));
}
assert.ok(strikes.size>=10 && directions.size>8 && intensities.size>14);
const times=[...strikes.values()];
for (let i=1;i<times.length;i++) assert.ok(times[i]-times[i-1]>=5);

s.explored.fill(1); s.terrain.fill(T.WATER); s.bAt.fill(0);
const lake=landscape(s);
const points=lake.water.attributes.position;
assert.ok(points.count < 25*121);
for (let y=0;y<5;y++)for(let x=0;x<5;x++){
  let close=false;
  for(let i=0;i<points.count;i++) if(Math.hypot(points.getX(i)-x-.5,points.getZ(i)-y-.5)<.2){
    close=true;
    assert.ok(lake.water.attributes.current.getZ(i)>0);
  }
  assert.ok(close);
}
console.log('Variable wind, rainfall, strike spacing and open water geometry passed');
