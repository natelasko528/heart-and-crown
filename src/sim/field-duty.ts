import { canStep } from './terrain';
import { DT, U } from './data';
import { fatigue, foot, SHOTS } from './readiness';
import { bmap, getB, canReach, isDone, orderCompany, toast, type Building, type Company, type State } from './sim';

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
  orderCompany(s,c,{kind:'move',tx:b.x,ty:b.y,k:-1});
  return true;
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
  if(c.type==='siege'&&(c.ammo??SHOTS)<SHOTS){
    const depot=s.buildings.some(b=>store(c,b)&&range(c,b)<=1.75);
    if(depot){
      c.ammo=SHOTS;
      // Only resume the original siege if the depot trip was not replaced
      // and the enemy is still at war. A truce must survive resupply.
      if(!s.kingdoms[c.owner].human&&c.order.kind==='move'&&c.then?.kind==='assault'){
        const prior=c.then;
        c.then=undefined;
        if(s.kingdoms[prior.k]?.alive&&s.war[c.owner][prior.k])orderCompany(s,c,prior);
      }
      toast(s,c.owner,'Trebuchets resupplied.','good',Math.floor(c.x),Math.floor(c.y));
    }else if(c.ammo===0&&c.order.kind!=='move'&&c.order.kind!=='recall'){
      if(!s.kingdoms[c.owner].human&&s.tick%5===0){
        const prior=c.order;
        if(resupply(s,c)&&prior.kind==='assault')c.then=prior;
      }
      else if(c.order.kind!=='hold'){
        hold(s,c);
        toast(s,c.owner,'Trebuchets out of shots. Select them in Army and choose Resupply.','warn',Math.floor(c.x),Math.floor(c.y));
      }
    }
  }
  return false;
}
export function finishDuty(s:State,c:Company,x:number,y:number){
  const travel=Math.hypot(c.x-x,c.y-y);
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
