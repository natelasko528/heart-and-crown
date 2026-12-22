// Street plan rules and a painted emblem for every study.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { T, TECH } from '../src/sim/data';
import { streetPlan } from '../src/world/streets';

const w=12, map={w,h:w,terrain:Array<number>(w*w).fill(T.GRASS),explored:Array<number>(w*w).fill(1)};
for(let y=0;y<w;y++)if(y!==9)map.terrain[8+y*w]=T.WATER;
const at=(type:string,x:number,y:number,owner=0)=>({type,x,y,owner});
const town=[at('keep',3,3),at('cottage',4,3),at('market',3,4),at('cottage',6,6),at('farm',1,1),at('farm',2,1),at('wall',5,3),at('cottage',10,3)];
const plan=streetPlan(map,town);
assert.deepEqual(plan.fields,[[1,1],[2,1]],'farms get furrowed soil');
assert.equal(plan.aprons.length,2,'keep and market get cobbled yards');
assert.equal(plan.yards.length,5,'walls and farms get no town floor');
// Every building that dry land connects to the keep has a lane reaching it.
const ends=plan.lanes.flatMap(([a,b,c,d])=>[[a,b],[c,d]]);
const reached=(x:number,y:number)=>ends.some(([u,v])=>Math.abs(u-x-.5)<=.5&&Math.abs(v-y-.5)<=.5);
for(const b of [town[1],town[2],town[3],town[7]])assert(reached(b.x,b.y),'no lane to '+b.type+' at '+b.x+','+b.y);
// No lane runs over the river except at the one open crossing.
for(const [a,b,c,d] of plan.lanes){
  const x=Math.floor((a+c)/2),y=Math.floor((b+d)/2);
  assert.notEqual(map.terrain[x+y*w],T.WATER,'lane across water');
}
assert.equal(streetPlan(map,town).key,plan.key,'the same town paints the same streets');
assert.notEqual(streetPlan(map,town.slice(0,-1)).key,plan.key);
map.explored.fill(0);
assert.equal(streetPlan(map,town).lanes.length,0,'nothing shows through the fog');
for(const id of Object.keys(TECH))assert(fs.existsSync('public/assets/img/tech_'+id+'.webp'),'missing emblem for '+id);
console.log('looks: streets and study emblems ok');
