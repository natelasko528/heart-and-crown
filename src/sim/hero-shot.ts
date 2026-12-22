// Both the reticle and the host sweep the same ray. The packet supplies
// facing, never a destination, a target, or a claim that the path is clear.
import { getB, hostile, isDone, type State } from './sim';
import type { StrikeTarget } from './generals';

type Ray = {x:number;y:number;yaw:number;reach:number};
export type Flight = Ray & {
  weapon:'bow'|'crossbow'; started:number; speed:number; travelled:number; power:number;
};
const eps=1e-7;

// Walk all tile boundaries, including a pair of walls that only touch at
// a corner. Water and low crops are open to arrows, even outside land paths.
function obstruction(s:State,ray:Ray,dx:number,dy:number,from:number,to:number){
  let x=Math.floor(ray.x),y=Math.floor(ray.y);
  const sx=Math.sign(dx),sy=Math.sign(dy);
  let tx=dx===0?Infinity:((dx>0?x+1:x)-ray.x)/dx;
  let ty=dy===0?Infinity:((dy>0?y+1:y)-ray.y)/dy;
  const solid=(i:number,j:number)=>{
    if(i<0||i>=s.w||j<0||j>=s.h)return true;
    const id=s.bAt[j*s.w+i],b=id&&getB(s,id);
    return b&&b.hp>0&&isDone(b)&&b.type!=='farm';
  };
  for(let at=Math.min(tx,ty);at<=to+eps;at=Math.min(tx,ty)){
    const crossX=tx<=at+eps,crossY=ty<=at+eps;
    if(at>=from-eps&&crossX&&crossY&&solid(x+sx,y)&&solid(x,y+sy))return at;
    if(crossX){x+=sx;tx+=1/Math.abs(dx)}
    if(crossY){y+=sy;ty+=1/Math.abs(dy)}
    if(at>=from-eps&&solid(x,y))return at;
  }
  return Infinity;
}

// undefined means continue flying. null means the shot stopped without
// damaging anyone. Units can enter or leave the lane after the shot leaves.
export function traceShot(s:State,owner:number,ray:Ray,from=0,to=ray.reach):StrikeTarget|null|undefined {
  const dx=Math.sin(ray.yaw),dy=-Math.cos(ray.yaw);
  let best=obstruction(s,ray,dx,dy,from,to);
  let result:StrikeTarget|null|undefined=best<Infinity?null:undefined;
  const test=(target:StrikeTarget,radius:number)=>{
    const x=target.x-ray.x,y=target.y-ray.y;
    const along=dx*x+dy*y;
    if(along<from-eps||along>to+eps||along>=best-eps||Math.abs(dy*x-dx*y)>radius||
        x*x+y*y>ray.reach*ray.reach+eps)return;
    best=along;
    result='owner' in target&&!hostile(s,owner,target.owner)?null:target;
  };
  for(const c of s.companies){
    if(c.hp>0&&(c.owner<0||s.kingdoms[c.owner]?.alive))test(c,.32);
  }
  for(const g of s.generals??[]){
    if(g.owner!==owner&&g.hp>0&&s.kingdoms[g.owner]?.alive)test(g,.23);
  }
  for(const camp of s.camps??[]){
    if(camp.kind==='camp'&&camp.hp>0)test({x:camp.x+.5,y:camp.y+.5,camp},.38);
  }
  return result;
}
