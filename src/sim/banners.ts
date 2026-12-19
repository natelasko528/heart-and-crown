// A banner stores company identities. A passenger keeps the banner while at sea
// but receives no land orders until the company disembarks.
import type { Company, Kingdom, State } from './sim';

export const shapes = ['Ranks', 'Line', 'Column', 'Wedge'] as const;
export type Shape = typeof shapes[number];
export interface Banners {
  groups: number[][];
  shape: Shape;
  join?: number;
  shapes?: Shape[];
  selected?: number;
  reinforce?: boolean;
}
export function validBanners(b:Banners|undefined, next:number) {
  return b===undefined || (!!b && shapes.includes(b.shape) &&
    (b.join===undefined || [0,1,2].includes(b.join)) &&
    (b.shapes===undefined || (Array.isArray(b.shapes)&&b.shapes.length===3&&b.shapes.every(v=>shapes.includes(v)))) &&
    (b.selected===undefined || [0,1,2].includes(b.selected)) &&
    (b.reinforce===undefined || typeof b.reinforce==='boolean') &&
    Array.isArray(b.groups) && b.groups.length===3 &&
    b.groups.every(ids=>Array.isArray(ids) && ids.length<=256 &&
      new Set(ids).size===ids.length && ids.every(id=>Number.isSafeInteger(id) && id>0 && id<next)));
}
export function standards(k:Kingdom):Banners {
  return k.banners??={groups:[[],[],[]],shape:'Ranks'};
}

export function bannerMembers(s:State,k:Kingdom,slot:number) {
  const ids=k.banners?.groups[slot]??[];
  return s.companies.filter(c=>c.owner===k.id && c.hp>0 && ids.includes(c.id));
}

export function setBannerShape(k:Kingdom,slot:number,shape:Shape){
  const b=standards(k);
  b.shapes??=[b.shape,b.shape,b.shape];
  b.shapes[slot]=shape;
  b.selected=slot;
  b.shape=shape;
}
export function selectedBanner(s:State,k:Kingdom,cs:Company[]){
  const b=k.banners;
  if(!b||!cs.length)return -1;
  const matches=(slot:number)=>{
    const members=bannerMembers(s,k,slot);
    return members.length===cs.length&&cs.every(c=>members.includes(c));
  };
  return b.selected!==undefined&&matches(b.selected)?b.selected:[0,1,2].findIndex(matches);
}
export function joinBanner(s:State,k:Kingdom,c:Company) {
  const b=k.banners;
  if (!b || b.join===undefined || c.owner!==k.id) return;
  const ids=b.groups[b.join], active=new Set(bannerMembers(s,k,b.join).map(u=>u.id));
  for(const b of s.buildings)if(b.owner===k.id&&b.garrison)active.add(b.garrison.id);
  for (const ship of s.ships??[]) if (ship.owner===k.id && ship.passenger) active.add(ship.passenger.id);
  b.groups[b.join]=[...ids.filter(id=>active.has(id) && id!==c.id),c.id];
}

// Shape a destination relative to the march. Keep the normal access checks
// for every slot, including disconnected islands and narrow crossings.
export function arrange(shape:Shape, slots:number[][], count:number, tx:number, ty:number, dx:number, dy:number, width?:number) {
  const left = slots.slice(), result:number[][]=[];
  const heading=Math.round(Math.atan2(dy,dx)*4/Math.PI)*Math.PI/4;
  const u=Math.round(Math.cos(heading)), v=Math.round(Math.sin(heading));
  for(let i=0;i<count && left.length;i++){
    const row=Math.floor((i+1)/2), wing=i%2===1?-1:1;
    const forward=width?-Math.floor(i/width):shape==='Wedge'?-row:shape==='Column'?-i:0;
    const across=width?Math.ceil((i%width)/2)*(i%width%2?-1:1):shape==='Column'?0:row*wing;
    const x=tx+u*forward-v*across, y=ty+v*forward+u*across;
    let best=0,score=Infinity;
    for(let j=0;j<left.length;j++){
      const cost=(left[j][0]-x)**2+(left[j][1]-y)**2;
      if(cost<score){score=cost;best=j}
      if(!cost)break;
    }
    result.push(left.splice(best,1)[0]);
  }
  slots.splice(0,slots.length,...result,...left);
}
