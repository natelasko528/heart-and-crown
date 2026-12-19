import { embark, isWater, landTroops, orderShip, possibleLandings, type Ship } from './navy';
import { canReach, chronicle, getB, orderCompany, reveal, toast, type State } from './sim';

// One real crossing at a time. No free ships, free troops, extra vision or
// wars. Reuse the player's rendezvous, shipping, attrition and landing rules.
function assign(s:State,v:Ship){
  if(v.type!=='barge'||v.hp<=0||v.cargo||v.passenger||v.pickup||s.kingdoms[v.owner]?.human)return;
  const home=getB(s,v.home);
  if(!home)return;
  const enemy=s.kingdoms.find(k=>k.alive&&s.war[v.owner][k.id]&&(!k.human||s.time>=s.graceUntil));
  if(!enemy)return;
  const troops=s.companies.filter(c=>c.owner===v.owner&&c.hp>c.maxHp*.55&&!c.route&&c.proj===undefined);
  if(troops.length<2)return; // Keep a home guard.
  const post=troops.filter(c=>c.order.kind==='hold'||c.order.kind==='guard'||c.order.kind==='recall')
    .sort((a,b)=>Math.hypot(a.x-v.x,a.y-v.y)-Math.hypot(b.x-v.x,b.y-v.y));
  const trade=v.order.kind==='trade'?v.order.ty*s.w+v.order.tx:undefined;
  for(const c of post)if(!embark(s,v,c)){
    (s.dominion??={}).voyage={ship:v.id,troop:c.id,enemy:enemy.id,until:s.time+150,trade};
    return true;
  }
}
// Captains can only order courses through water currently in sight. Short
// legs reveal more river as the ship advances, just as a scout would.
function approach(s:State,v:Ship,x:number,y:number,sight:Uint8Array){
  const cx=Math.floor(v.x),cy=Math.floor(v.y);
  const options:{x:number;y:number;distance:number}[]=[];
  for(let i=cx-3;i<=cx+3;i++)for(let j=cy-3;j<=cy+3;j++){
    if(!isWater(s,i,j)||!sight[j*s.w+i])continue;
    const distance=Math.hypot(i-x,j-y);
    if(distance<Math.hypot(cx-x,cy-y)-.3)options.push({x:i,y:j,distance});
  }
  return options.sort((a,b)=>a.distance-b.distance).some(o=>!orderShip(s,v,'move',o.x,o.y));
}
export function tickLandings(s:State){
  if(s.multiplayer||s.over||s.headless||s.tut>=0)return;
  const d=s.dominion, voyage=d?.voyage;
  if(!d||!voyage){
    if((d?.sailAt??0)>s.time||!s.ships?.length)return;
    for(const v of s.ships)if(assign(s,v))break;
    return;
  }
  const v=s.ships?.find(b=>b.id===voyage.ship&&b.hp>0);
  function finish(){
    d!.voyage=undefined;
    d!.sailAt=s.time+(voyage!.sailed?140:15);
    if(!v||v.passenger)return;
    const trade=voyage!.trade;
    if(trade===undefined||orderShip(s,v,'trade',trade%s.w,Math.floor(trade/s.w)))orderShip(s,v,'return');
  }
  if(!v||v.type!=='barge'||s.kingdoms[v.owner]?.human||!s.kingdoms[v.owner]?.alive)return finish();
  const enemy=s.kingdoms[voyage.enemy], home=getB(s,v.home);
  const abort=!enemy?.alive||!s.war[v.owner][enemy.id]||s.time>voyage.until;
  if(v.pickup!==undefined){
    if(abort){orderShip(s,v,'hold');finish()}
    return;
  }
  const sight=new Uint8Array(s.w*s.h);
  reveal(s,sight,v.owner);
  if(v.passenger){
    if(abort&&!voyage.withdraw){
      orderShip(s,v,'hold');
      voyage.withdraw=true;
    }
    if(v.path.length||v.landing)return;
    const tx=abort?home?.x??v.x:enemy.hx, ty=abort?home?.y??v.y:enemy.hy;
    if(Math.hypot(v.x-tx,v.y-ty)>6&&approach(s,v,tx,ty,sight))return;
    const shore=possibleLandings(s,v).filter(tile=>sight[tile]).map(tile=>{
      const x=tile%s.w,y=Math.floor(tile/s.w),range=Math.hypot(x-tx,y-ty);
      return {x,y,score:range+(!abort&&range<4?8:0)};
    }).sort((a,b)=>a.score-b.score);
    const beach=abort?shore[0]:shore.find(p=>canReach(s,{...v.passenger!,x:p.x+.5,y:p.y+.5},tx,ty));
    if(!beach&&!abort){voyage.until=0;return}
    if(beach&&!landTroops(s,v,beach.x,beach.y)){
      if(!abort&&!voyage.sailed&&enemy.human)
        toast(s,0,'Lookouts report a troop barge. Guard the coast with archers or cutters.','warn');
      voyage.sailed=true;
    }
    return;
  }
  if(voyage.withdraw&&home){
    if(v.path.length||approach(s,v,home.x,home.y,sight))return;
    return finish();
  }
  const c=s.companies.find(c=>c.id===voyage.troop&&c.hp>0&&c.owner===v.owner);
  if(c&&voyage.sailed&&!abort){
    // An economic raid never bypasses the normal siege warm-up against people.
    const targets=s.buildings.filter(b=>b.owner===enemy.id&&sight[b.y*s.w+b.x]&&b.type!=='keep'&&b.type!=='wall'&&b.type!=='harbor')
      .sort((a,b)=>Math.hypot(c.x-a.x,c.y-a.y)-Math.hypot(c.x-b.x,c.y-b.y));
    const b=targets.find(t=>canReach(s,c,t.x,t.y));
    if(b)orderCompany(s,c,{kind:'raid',k:enemy.id,tx:b.x,ty:b.y,id:b.id});
    if(enemy.human){
      const msg='Raiders have landed from a barge. Defend your shore!';
      toast(s,0,msg,'warn',Math.floor(c.x),Math.floor(c.y));chronicle(s,msg);
    }
  }
  if(home&&approach(s,v,home.x,home.y,sight)){voyage.withdraw=true;return}
  finish();
}
