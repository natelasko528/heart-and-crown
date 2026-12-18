import assert from 'node:assert/strict';
import { app } from '../src/app';
import { skyAt } from '../src/sky';
import { T } from '../src/sim/data';
import { marchFactor, spawnCompany, terrainSpeed, newGame } from '../src/sim/sim';
import { advanceLand } from '../src/sim/terrain';
import { createMatch, matchDigest, tickMatch } from '../src/online-match';
import { snowCover, snowDepth, setSoloSnow, visualSnowCover } from '../src/sim/snow';
import { snowTracks } from '../src/snow-tracks';

const s=newGame({seed:440,size:'small',difficulty:1,tutorial:false});
const a=spawnCompany(s,s.kingdoms[0],'militia');
s.terrain.fill(T.GRASS);
assert.equal(snowCover(s),0);
let peak=0;
for(let i=0;i<570;i++){
  s.time=i;
  const amount=snowCover(s);
  if(amount===1&&skyAt(i,s.seed).weather==='Snow')peak=i;
  assert(amount>=0&&amount<=1);
  assert.equal(snowCover(JSON.parse(JSON.stringify(s))),amount);
}
assert(peak);
assert.equal(snowCover(s),0);
setSoloSnow(s,'snow');
s.time=0;
for(const t of [T.GRASS,T.FERTILE,T.HILL,T.FOREST,T.FORD]){
  s.terrain.fill(t);
  const depth=snowDepth(s,8,7);
  assert.equal(depth,t===T.HILL?1:t===T.FOREST?.53:t===T.FORD?0:.7);
  for(const type of ['militia','archers','knights','siege'] as const){
    Object.assign(a,{x:8.5,y:7.5,type});
    const factor:number=terrainSpeed(type,t)*(1-.35*depth);
    assert.equal(marchFactor(s,a),factor);
    advanceLand(s,a,9.5,7.5,1);
    assert(Math.abs(a.x-8.5-factor)<1e-7);
  }
  const officer={x:8.5,y:7.5};
  advanceLand(s,officer,9.5,7.5,1);
  assert(Math.abs(officer.x-8.5-terrainSpeed('militia',t)*(1-.35*depth))<1e-7);
}
setSoloSnow(s,'clear');
assert.equal(snowCover(s),0);
s.kingdoms[0].famineUntil=35;
assert.equal(snowCover(s),1);
setSoloSnow(s,'auto');
s.kingdoms[0].famineUntil=0;
assert.equal(snowCover(s),0);
const game=createMatch({players:4,seed:s.seed,mode:'coop'});
const copy=structuredClone(game);
setSoloSnow(game,'snow');
assert.equal(visualSnowCover(game,'snow'),0);
game.time=copy.time=peak;
game.tick=copy.tick=peak*5;
for(let i=0;i<18;i++){
  tickMatch(game);tickMatch(copy);
  assert.equal(matchDigest(game),matchDigest(copy));
}
console.log('Snow front, thaw, saves, shared clock, officer pace and all land company speeds passed.');
const trail=createMatch({players:2,seed:s.seed});
trail.time=peak;
trail.terrain.fill(T.GRASS);
const unit=trail.companies.find(c=>c.owner===0)!;
const enemy=trail.companies.find(c=>c.owner===1)!;
const offset=unit.x>trail.w/2?-1:1;
const away=enemy.x>trail.w/2?-1:1;
app.onlineSeat=0;
assert.equal(snowCover(trail),1);
assert.equal(snowTracks(trail).length,0);
for(const [type,kind] of [['militia','boot'],['knights','hoof'],['siege','wheel']] as const){
  unit.type=type;
  unit.x+=.44*offset;enemy.x+=.44*away;
  trail.tick++;trail.time+=.2;
  const before=structuredClone(trail);
  const prints=snowTracks(trail);
  assert.deepEqual(trail,before);
  assert(prints.some(p=>p.kind===kind&&p.age===0));
  assert(prints.every(p=>Math.hypot(p.x-unit.x,p.y-unit.y)<2));
  assert.equal(snowTracks(trail).length,prints.length);
}
const initial=snowTracks(trail).length;
for(let i=0;i<160;i++){
  trail.time+=.2;trail.tick++;
  assert(snowTracks(trail).length<=initial);
}
assert.equal(snowTracks(trail).length,0);
console.log('Alternating boots, hooves and ruts passed visibility, expiry and non-mutation checks.');
