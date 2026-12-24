import { canStep } from './terrain';
import { DT, U } from './data';
import { fatigue, foot, SHOTS } from './readiness';
import { SUPPLY } from './data';
import { bmap, chronicle, type Site, getB, canReach, formationSlots, hostile, isDone, orderCompany, toast, type Building, type Company, type Order, type State } from './sim';

const range=(c:Company,b:Building)=>Math.hypot(c.x-b.x-.5,c.y-b.y-.5);
function available(s:State,c:Company){
  return !s.over&&!s.multiplayer&&c.owner>=0&&c.hp>0&&s.companies.includes(c)&&
    c.proj===undefined&&c.route===undefined&&c.rest===undefined&&!s.ships?.some(v=>v.pickup===c.id);
}
function hold(s:State,c:Company){
  orderCompany(s,c,{kind:'hold',tx:Math.floor(c.x),ty:Math.floor(c.y),k:-1});
}
function store(c:Company,b:Building){
  return b.owner===c.owner&&b.hp>0&&isDone(b)&&(b.type==='keep'||b.type==='barracks');
}
export function resupply(s:State,c:Company){
  if(!available(s,c)||c.type!=='siege'||(c.ammo??SHOTS)>=SHOTS)return false;
  const b=s.buildings.filter(v=>store(c,v)).sort((a,b)=>range(c,a)-range(c,b)).find(v=>canReach(s,c,v.x,v.y));
  if(!b)return false;
  // the siege it leaves is taken up again once the carts are full (a fresh order from its ruler cancels that)
  const prior=c.order.kind==='assault'||c.order.kind==='raid'?c.order:c.order.kind==='move'?c.then:undefined;
  orderCompany(s,c,{kind:'move',tx:b.x,ty:b.y,k:-1});
  c.then=prior;
  return true;
}
const near=(a:Company,b:{x:number;y:number},r:number)=>Math.hypot(a.x-b.x,a.y-b.y)<=r;
const threatened=(s:State,c:Company)=>s.companies.some(e=>hostile(s,c.owner,e.owner)&&near(e,c,SUPPLY.foe));
/** Can this engine reload where it stands: spearmen or archers beside it and no foe near. */
export function supplied(s:State,c:Company){
  return s.companies.some(u=>u!==c&&u.owner===c.owner&&foot(u)&&u.hp>0&&u.route===undefined&&near(u,c,SUPPLY.near))&&!threatened(s,c);
}
/** A rival engine on its way to a depot: its ruler leaves it be. */
export const fetching=(c:Company)=>c.type==='siege'&&c.order.kind==='move'&&!!c.then;
function takeUp(s:State,c:Company,prior:Order|undefined){
  c.then=undefined;
  if(prior&&(prior.kind==='assault'||prior.kind==='raid')&&s.kingdoms[prior.k]?.alive&&s.war[c.owner][prior.k])orderCompany(s,c,prior);
}
// Keep the usual free Rest order. A village can instead divert a single cart
// to refresh the nearby part of the selection without cancelling its march.
export function villageCart(s:State,sel:Company[],id?:number){
  if(s.multiplayer||s.over||!s.kingdoms[0].alive||!sel.some(c=>(c.fatigue??0)>40))return;
  let best:{village:Site;troops:Company[]}|undefined;
  for(const v of s.sites??[]){
    if(v.sk!=='village'||v.friend!==0||(id!==undefined&&v.id!==id)||!s.explored[v.y*s.w+v.x]||
      v.next===undefined||v.next<=s.time||v.next>s.time+60+1e-7)continue;
    const troops=sel.filter(c=>c.owner===0&&(c.fatigue??0)>40&&!c.swing&&
      (!c.fight||s.time-c.fight>=2)&&Math.hypot(c.x-v.x-.5,c.y-v.y-.5)<=2&&available(s,c));
    if(troops.length>(best?.troops.length??0))best={village:v,troops};
  }
  return best;
}
export function useVillageCart(s:State,sel:Company[],id:number){
  const offer=villageCart(s,sel,id);
  if(!offer)return 'No cart available. Tired troops must be within two tiles and clear of combat.';
  const {village:v,troops}=offer;
  // Moving the existing deadline spends exactly one delivery, even across saves.
  v.next=v.next!+60;
  for(const c of troops){c.fatigue=undefined;c.camped=undefined;}
  const note=`${v.name} gave up its next cart to refresh ${troops.length===1?'one company':troops.length+' companies'}.`;
  chronicle(s,note);
  return note;
}
export function restCompany(s:State,c:Company){
  if(!available(s,c)||!(c.fatigue??0)||s.time-c.fight<2&&c.fight>0)return false;
  hold(s,c);
  c.camped=true;
  return true;
}
export function garrison(s:State,c:Company,b:Building){
  if(!available(s,c)||!foot(c)||b.owner!==c.owner||b.type!=='tower'||b.hp<=0||!isDone(b)||b.garrison||
    s.companies.some(u=>u.billet===b.id)||getB(s,b.id)!==b||!canReach(s,c,b.x,b.y))return false;
  orderCompany(s,c,{kind:'move',tx:b.x,ty:b.y,k:-1});
  c.billet=b.id;
  return true;
}
export function leaveTower(s:State,b:Building,collapse=false){
  const c=b.garrison;
  if(!c||s.multiplayer||getB(s,b.id)!==b)return false;
  b.garrison=undefined;
  if(!s.kingdoms[b.owner].alive)return true;
  if(collapse)c.hp=Math.max(1,c.hp*.6);
  // A sealed-in tower still has a walkable base. Prefer the nearest
  // free tile outside it, never across water or another fortification.
  c.x=b.x+.5;c.y=b.y+.5;
  for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]]){
    const x=b.x+dx,y=b.y+dy;
    if(canStep(s,b.x,b.y,x,y)&&!s.bAt[y*s.w+x]&&
       !s.companies.some(u=>Math.floor(u.x)===x&&Math.floor(u.y)===y)){
      c.x=x+.5;c.y=y+.5;break;
    }
  }
  s.companies.push(c);hold(s,c);
  if(collapse)toast(s,b.owner,'Tower lost. The garrison escaped wounded.','warn',b.x,b.y);
  return true;
}

// Called only on a solo simulation tick, before the next action.
export function startDuty(s:State,c:Company){
  if(c.billet!==undefined){
    const b=getB(s,c.billet);
    if(c.order.kind!=='move')c.billet=undefined;
    else if(!b||b.owner!==c.owner||b.garrison||b.hp<=0||!isDone(b)||b.type!=='tower'){
      hold(s,c);
    }else if(range(c,b)<.65&&available(s,c)){
      hold(s,c);
      c.swing=undefined;c.abOn=undefined;c.abT=undefined;c.braceAt=undefined;
      c.x=b.x+.5;c.y=b.y+.5;c.order.tx=b.x;c.order.ty=b.y;
      b.garrison=c;s.companies.splice(s.companies.indexOf(c),1);
      toast(s,b.owner,U[c.type].name+' hold the tower. Its arrows hit 50% harder.','good',b.x,b.y);
      return true;
    }
  }
  if(c.supply!==undefined){ // foot sent back to help an engine reload returns to its own work when the engine is full
    const e=s.companies.find(u=>u.id===c.supply);
    const done=!e||(e.ammo??SHOTS)>=SHOTS||e.order.kind==='move';
    // the engine may still be rolling up to its range: follow it
    if(!done&&c.order.kind==='hold'&&s.tick%5===0&&Math.hypot(c.order.tx+.5-e!.x,c.order.ty+.5-e!.y)>SUPPLY.near-.3){
      const prior=c.then,[tx,ty]=formationSlots(s,Math.floor(e!.x),Math.floor(e!.y),2)[1];
      orderCompany(s,c,{kind:'hold',tx,ty,k:-1});c.then=prior;
    }
    if(done||c.order.kind!=='hold'){c.supply=undefined;if(c.order.kind==='hold')takeUp(s,c,c.then);else c.then=undefined}
  }
  if(c.type==='siege'&&(c.ammo??SHOTS)<SHOTS){
    const ai=!s.kingdoms[c.owner].human||s.headless;
    const depot=s.buildings.some(b=>store(c,b)&&range(c,b)<=1.75);
    // dry, or idle with a part load, and standing still: the foot beside it hand up fresh stones
    const reloading=!depot&&c.order.kind!=='move'&&c.order.kind!=='recall'&&c.route===undefined&&
      (c.ammo===0||c.reload!==undefined||c.order.kind==='hold'&&s.time-c.fight>3)&&supplied(s,c);
    if(depot){
      c.ammo=SHOTS;c.reload=undefined;
      // Only resume the siege if the depot trip was not replaced and the
      // enemy is still at war. A truce must survive resupply.
      if(c.order.kind==='move')takeUp(s,c,c.then);
      toast(s,c.owner,'Trebuchets resupplied.','good',Math.floor(c.x),Math.floor(c.y));
    }else if(reloading){
      c.reload=Math.min(SUPPLY.reload,(c.reload??0)+DT);
      if(c.reload>=SUPPLY.reload-1e-6){c.ammo=SHOTS;c.reload=undefined;toast(s,c.owner,'Trebuchets reloaded where they stand.','good',Math.floor(c.x),Math.floor(c.y))}
    }else{
      c.reload=undefined;
      if(c.ammo===0&&c.order.kind!=='move'&&c.order.kind!=='recall'){
        if(ai){if(s.tick%5===0)fetchShot(s,c)}
        else{
          // the assault stays ordered: it fires again as soon as it is loaded
          if(c.order.kind!=='assault'&&c.order.kind!=='raid'&&c.order.kind!=='hold')hold(s,c);
          // spearmen or archers on the same assault step back to reload them; anyone else is left where you put them
          const k=s.kingdoms[c.owner],o=c.order,coming=s.tick%5===0&&o.kind==='assault'&&callBack(s,c,f=>f.order.kind==='assault'&&f.order.k===o.k);
          if(!coming&&!s.companies.some(u=>u.supply===c.id)&&(k.warn.shot??-1e9)+45<=s.time){k.warn.shot=s.time;toast(s,c.owner,`Trebuchets out of shots. Keep spearmen or archers beside them to reload in ${SUPPLY.reload} seconds, or choose Resupply in Army to fetch from a keep or barracks.`,'warn',Math.floor(c.x),Math.floor(c.y))}
        }
      }
    }
  }else c.reload=undefined;
  return false;
}
/** A rival's dry engine: call the nearest foot back to it, or else send it to the carts, to return to the siege afterwards. */
function fetchShot(s:State,c:Company){
  if(!callBack(s,c))resupply(s,c);
}
/** Send the nearest free foot company to stand by a dry engine; its own order waits until the engine is full. */
function callBack(s:State,c:Company,fit:(f:Company)=>boolean=()=>true){
  if(threatened(s,c))return false;
  if(s.companies.some(u=>u.supply===c.id))return true;
  const f=s.companies.filter(u=>u.owner===c.owner&&foot(u)&&u.hp>0&&u.route===undefined&&u.rest===undefined&&u.supply===undefined&&u.proj===undefined&&near(u,c,SUPPLY.fetch)&&fit(u))
    .sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y))[0];
  if(!f)return false;
  const prior=f.order,[tx,ty]=formationSlots(s,Math.floor(c.x),Math.floor(c.y),2)[1];
  orderCompany(s,f,{kind:'hold',tx,ty,k:-1});f.then=prior;f.supply=c.id;return true;
}
export function finishDuty(s:State,c:Company,x:number,y:number){
  const travel=Math.hypot(c.x-x,c.y-y);
  if(travel>.01)c.reload=undefined;
  const fighting=c.fight>0&&s.time-c.fight<2;
  if(c.camped&&(fighting||c.order.kind!=='hold'||!c.fatigue))c.camped=undefined;
  if(c.billet!==undefined&&c.order.kind!=='move')c.billet=undefined;
  const posted=c.order.kind==='hold'&&Math.hypot(c.x-c.order.tx-.5,c.y-c.order.ty-.5)<.8;
  if(!posted&&travel>.01)fatigue(c,Math.min(1,travel)*1.65);
  else if(!fighting&&c.fatigue)fatigue(c,-DT*(c.camped?9:3));
}

// The map index is rebuilt when a structure is added or removed. Most early
// battles have no walls, so skip per-tile traversal entirely in those games.
const walls=new WeakMap<Map<number,Building>,boolean>();
export function wallMap(s:State){
  if(s.multiplayer)return;
  const map=bmap(s);
  if(!walls.has(map))walls.set(map,s.buildings.some(b=>b.type==='wall'));
  return walls.get(map)?map:undefined;
}
// Walk the exact sequence of tiles crossed by the center-to-center ray.
// The first wall remains visible. A diagonal gap between joined walls is shut.
export function clearRay(s:State,map:Map<number,Building>|undefined,fromX:number,fromY:number,x:number,y:number){
  if(!map)return true;
  let a=Math.floor(fromX),b=Math.floor(fromY);
  x=Math.floor(x);y=Math.floor(y);
  const dx=Math.abs(x-a),dy=Math.abs(y-b),sx=Math.sign(x-a),sy=Math.sign(y-b);
  const wall=(i:number,j:number)=>{
    const id=s.bAt[j*s.w+i],block=id&&map.get(id);
    return block&&block.type==='wall'&&block.hp>0&&isDone(block);
  };
  for(let ix=0,iy=0;ix<dx||iy<dy;){
    const decision=(1+2*ix)*dy-(1+2*iy)*dx;
    if(decision===0&&wall(a+sx,b)&&wall(a,b+sy))return false;
    if(decision<=0){a+=sx;ix++}
    if(decision>=0){b+=sy;iy++}
    if((a!==x||b!==y)&&wall(a,b))return false;
  }
  return true;
}
