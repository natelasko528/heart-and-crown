import {newGame,step,callMuster,orderCompany,EVENTS,canAfford,resolveEvent,fmtTime} from '../src/sim/sim';
import {issueFieldOrder} from '../src/sim/general-orders';
import {swear} from '../src/sim/honors';
import '../src/sim/ai';
// An active alternative to holding a farm. Use the general's actual exploration
// orders, choose only discovered camps and commit the two free Vale spearmen.
import assert from 'node:assert/strict';
import {canResume} from '../src/sim/checkpoint';
for(const kind of ['away','beside'] as const){
let fulfilled=0;
for(const seed of [1739,4242,9821,9822,9823,9922]){
 const s=newGame({seed,difficulty:1,size:'small',tutorial:false}),k=s.kingdoms[0],g=s.generals![0];
 callMuster(s,k);
 const cs=s.companies.filter(c=>c.owner===0);
 swear(s,cs[0],kind);
 let goal=0;
 while(!s.over&&s.time<540){
  step(s);
  if(s.event){
    const e=s.event,pick=EVENTS[e.id].choices.findIndex(c=>{
      const cost=c.costFn?.(e.data)??c.cost;
      return !c.why?.(s,k,e.data)&&(!cost||canAfford(k,cost));
    });
    if(pick>=0)resolveEvent(s,pick);
  }
  if(s.swornDeeds)break;
  if(s.tick%10)continue;
  const camp=s.camps?.filter(c=>c.kind==='camp'&&s.explored[c.y*s.w+c.x]).sort((a,b)=>Math.hypot(a.x-k.hx,a.y-k.hy)-Math.hypot(b.x-k.hx,b.y-k.hy))[0];
  if(!camp){if(!g.field)issueFieldOrder(s,0,'explore',-1,-1);continue}
  if(goal===camp.id)continue;
  goal=camp.id;
  for(const c of cs)orderCompany(s,c,{kind:'attack',tx:camp.x,ty:camp.y,k:-1,id:goal,tt:'camp'});
  if(kind==='away')issueFieldOrder(s,0,'move',k.hx,k.hy);
  else issueFieldOrder(s,0,'move',camp.x,camp.y);
 }
 if(s.swornDeeds?.[kind]){fulfilled++;assert(canResume(JSON.parse(JSON.stringify(s))))}
 console.log('Camp expedition',seed,kind,fmtTime(s.time),s.swornDeeds?.[kind]?.name??'No deed');
}
console.log(kind,'expeditions fulfilled',fulfilled);
assert(fulfilled>=2);
}
