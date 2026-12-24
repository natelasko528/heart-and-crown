// A civilian opener. Spend only the starting resources and earned income.
// No injected bandits, altered timer, cash grant or terrain edit.
import assert from 'node:assert/strict';
import {swear} from '../src/sim/honors';
import {canResume} from '../src/sim/checkpoint';
import {defendSite} from '../src/sim/pursuit';
import {orderGroup, orderCompany, callMuster, newGame, step, placeBuilding, canPlace, canAfford, resolveEvent, EVENTS, seesTile, fmtTime} from '../src/sim/sim';
import {interceptionTime,issueFieldOrder} from '../src/sim/general-orders';
import '../src/sim/ai';

for(const tactic of ['intercept','preposition','ignore','wardens','vanguard','kingsguard']){
let stolen=0, recovered=0, stashed=0;
for (const seed of [1739,4242,9821,9822,9823,9922]) {
  const s=newGame({seed,difficulty:1,size:'small',tutorial:false}), k=s.kingdoms[0];
  const raids=new Set<number>();
  let farms=0, first='', result='No theft';
  let sent=false;
  const role=tactic==='wardens'?'rescues':tactic==='vanguard'?'away':tactic==='kingsguard'?'beside':undefined;
  if(role)result='No oath fulfilled';
  while(!s.over&&s.time<605){
    step(s);
    if(s.event){
      const e=s.event,pick=EVENTS[e.id].choices.findIndex(c=>{
        const cost=c.costFn?.(e.data)??c.cost;
        return !c.why?.(s,k,e.data)&&(!cost||canAfford(k,cost));
      });
      if(pick>=0)resolveEvent(s,pick);
    }
    if(s.tick%100===1&&farms<4){
      const options=s.explored.map((_,i)=>({x:i%s.w,y:Math.floor(i/s.w)})).filter(t=>!canPlace(s,k,'farm',t.x,t.y));
      const d=(t:{x:number;y:number})=>Math.hypot(t.x-k.hx,t.y-k.hy);
      const site=options.sort((a,b)=>d(b)-d(a))[0];
      if(site&&placeBuilding(s,k,'farm',site.x,site.y))farms++;
    }
    for(const c of s.companies)if(c.owner<0&&c.order.kind==='raid'&&c.order.k===0)raids.add(c.id);
    if(role){
      const warning=s.toasts.find(t=>t.text.includes('riding for your')&&t.x!==undefined);
      if(!sent&&warning&&s.time-warning.t>=3-1e-6){
        assert.equal(callMuster(s,k),'');
        const duty=s.companies.find(c=>c.owner===0)!;
        assert(swear(s,duty,role));
        if(role==='rescues')assert.equal(defendSite(s,duty.id,s.bAt[warning.y!*s.w+warning.x!]),'');
        else {
          if(role==='beside')assert(!issueFieldOrder(s,0,'move',warning.x!,warning.y!));
          orderGroup(s,[duty],'guard',warning.x!,warning.y!);
        }
        sent=true;
      }
      const band=s.companies.find(c=>c.stolen),company=s.companies.find(c=>c.honors?.oath);
      if(band&&company&&company.order.kind==='guard'&&seesTile(s,0,Math.floor(band.x),Math.floor(band.y)))
        orderCompany(s,company,{kind:'attack',tt:'c',id:band.id,tx:Math.floor(band.x),ty:Math.floor(band.y),k:-1});
      if(band)result='Supplies taken';
      if(s.swornDeeds?.[role]){
        const oath=s.swornDeeds[role]!;
        assert(canResume(JSON.parse(JSON.stringify(s))));
        result=oath.name+' kept their oath';first=fmtTime(oath.at);recovered++;
        break;
      }
      continue;
    }
    if(!sent&&tactic==='preposition'){
      const warning=s.toasts.find(t=>t.text.includes('riding for your')&&t.x!==undefined);
      if(warning&&s.time-warning.t>=3-1e-6){
        assert(!issueFieldOrder(s,0,'move',warning.x!,warning.y!));
        sent=true;
      }
    }
    const thief=s.companies.find(c=>c.stolen);
    if(!thief)continue;
    first=fmtTime(s.time);
    stolen++;
    const id=thief.id;
    if(tactic==='ignore'){
      const start=s.time;
      while(s.time-start<100&&thief.stolen)step(s);
      if(s.camps?.find(cp=>cp.id===thief.camp)?.stolen)stashed++;
      result='Camp at +'+(s.time-start).toFixed(1)+'s';
      break;
    }
    for(let i=0;i<15;i++)step(s);
    const x=Math.floor(thief.x),y=Math.floor(thief.y);
    result='Out of sight';
    if(seesTile(s,0,x,y)&&thief.stolen){
      console.log('Estimated seconds to site',seed,interceptionTime(s,thief),'until departure',Math.round(thief.stolen.depart!-s.time));
      assert(!issueFieldOrder(s,0,'attack',x,y,{type:'company',id}));
      for(let n=0;n<120&&thief.stolen&&!s.over;n++)step(s);
      const receipt=s.toasts.find(t=>t.text.startsWith('Recovered '));
      result=receipt?.text??'Missed';
      if(receipt)recovered++;
    }
    break;
  }
  console.log({seed,farms,raiders:raids.size,first,result});
}
if(['wardens','vanguard','kingsguard'].includes(tactic)){
  console.log(tactic,'oaths fulfilled',recovered);continue;
}
console.log('Unguarded settlements', {tactic,stolen,recovered,stashed});
assert(stolen>=4);
if(tactic==='ignore')assert.equal(stashed,stolen);
else assert(recovered>=(tactic==='preposition'?stolen:3));
}
