// Army planning is a solo order. Saved posts store the player's anchor as
// well as each company's assigned tile, so editing never drifts the route.
import { canLeadArmy } from './army-orders';
import { generals, setOrder, unavailable } from './generals';
import { companiesOf, canReach, keepTogether, orderCompany, planGroup, toast,
  type State, type Company, type Order } from './sim';
import { walkable } from './terrain';

export type Facing = { dx:number; dy:number; width:number };
export type Post = { x:number; y:number; kind:'move'|'amove'; line?:Facing };
type Stop = Post & {tx:number;ty:number};
export type Itinerary = { posts:Stop[]; index:number; loop:boolean };
export const MAX_POSTS=8;
export function validItinerary(s:State,o?:Order){
  const trip=o?.trip;
  if(o?.heading!==undefined&&(s.multiplayer||o.kind!=='hold'||!Number.isFinite(o.heading)||Math.abs(o.heading)>Math.PI))return false;
  if(trip===undefined)return true;
  const at=(x:number,y:number)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<s.w&&y<s.h;
  return !!trip && !s.multiplayer && typeof trip.loop==='boolean' && Array.isArray(trip.posts) &&
    trip.posts.length>=(trip.loop?2:1) && trip.posts.length<=MAX_POSTS &&
    Number.isInteger(trip.index)&&trip.index>=0&&trip.index<trip.posts.length &&
    trip.posts.every(p=>p&&at(p.x,p.y)&&at(p.tx,p.ty)&&(p.kind==='move'||p.kind==='amove')&&
      (p.line===undefined||p.line&&Number.isFinite(p.line.dx)&&Number.isFinite(p.line.dy)&&
        Math.hypot(p.line.dx,p.line.dy)>0&&Math.hypot(p.line.dx,p.line.dy)<=s.w+s.h&&
        Number.isInteger(p.line.width)&&p.line.width>0&&p.line.width<=32)) &&
    o?.kind===trip.posts[trip.index].kind&&o.tx===trip.posts[trip.index].tx&&o.ty===trip.posts[trip.index].ty;
}

function postOrder(trip:Itinerary):Order {
  const {tx,ty,kind}=trip.posts[trip.index];
  return {kind,tx,ty,k:-1,trip};
}

export function issueMarch(s:State,cs:Company[],includeGeneral:boolean,posts:Post[],loop:boolean){
  if(s.multiplayer||s.over||!cs.length)return 'Select companies on land first.';
  if(!posts.length||posts.length>MAX_POSTS||loop&&posts.length<2)return loop?'Choose two or more patrol points.':'Place at least one waypoint.';
  const k=s.kingdoms[0], roster=companiesOf(s,0);
  if(includeGeneral&&!canLeadArmy(s,0))return 'The general is unavailable.';
  if(new Set(cs).size!==cs.length||cs.some(c=>!roster.includes(c)||c.hp<=0||c.proj!==undefined||
    c.route!==undefined||s.ships?.some(v=>v.pickup===c.id)))return 'Select available companies. Leave boarding and assigned troops to their duties.';
  // Validate the entire route before committing even the first order.
  const routes=new Map(cs.map(c=>[c,[] as Stop[]]));
  for(const [index,p] of posts.entries()){
    if(!Number.isInteger(p.x)||!Number.isInteger(p.y)||!walkable(s,p.x,p.y)||!s.explored[p.y*s.w+p.x])return 'Choose explored land for point '+(index+1)+'.';
    const slots=planGroup(s,cs,p.kind,p.x,p.y,{},p.line,true);
    if(slots.length!==cs.length||slots.some(({o})=>!s.explored[o.ty*s.w+o.tx])){
      return 'Not all companies can reach point '+(index+1)+'. Try open, explored ground.';
    }
    for(const {c,o} of slots)routes.get(c)!.push({...p,tx:o.tx,ty:o.ty});
  }
  const orders=cs.map(c=>postOrder({posts:routes.get(c)!,index:0,loop}));
  if(!orders.every(o=>validItinerary(s,o)))return 'Check the waypoints before marching.';
  if(loop&&orders.some(o=>o.trip!.posts.every(p=>p.tx===o.tx&&p.ty===o.ty)))return 'Space the patrol points further apart.';
  cs.forEach((c,i)=>orderCompany(s,c,orders[i]));
  keepTogether(cs,posts[0].x+.5,posts[0].y+.5);
  if(includeGeneral){
    const g=generals(s)[k.id];
    setOrder(g,'follow');
    g.guide=cs[0].id;
  }
  return '';
}

// marchTo can finish when blocked as well as on arrival. Never skip through
// a newly blocked post and never repeat a failed leg indefinitely.
export function nextPost(s:State,c:Company){
  const trip=c.order.trip;
  if(!trip)return false;
  if(Math.hypot(c.x-c.order.tx-.5,c.y-c.order.ty-.5)>.31){
    toast(s,c.owner,'Route blocked at point '+(trip.index+1)+'. Company holding.','warn',Math.floor(c.x),Math.floor(c.y));
    return false;
  }
  if(!trip.loop&&trip.index+1===trip.posts.length)return false;
  orderCompany(s,c,postOrder({...trip,index:(trip.index+1)%trip.posts.length}));
  return true;
}

// New recruits track the general until they make contact. Stop tracking
// after arrival or if the player issues a different order.
export function meetGeneral(s:State,c:Company){
  const k=s.kingdoms[c.owner];
  if(!k.banners?.reinforce||unavailable(s,c.owner)){
    orderCompany(s,c,{kind:'hold',tx:Math.floor(c.x),ty:Math.floor(c.y),k:-1});
    return;
  }
  const g=generals(s)[c.owner],tx=Math.floor(g.x),ty=Math.floor(g.y);
  if(Math.hypot(g.x-c.x,g.y-c.y)<=1.55){
    orderCompany(s,c,{kind:'hold',tx:Math.floor(c.x),ty:Math.floor(c.y),k:-1});
    return;
  }
  if(c.order.meeting&&tx===c.order.tx&&ty===c.order.ty)return;
  if(!canReach(s,c,tx,ty)){
    toast(s,c.owner,'No route to the general. Recruits holding.','warn',Math.floor(c.x),Math.floor(c.y));
    orderCompany(s,c,{kind:'hold',tx:Math.floor(c.x),ty:Math.floor(c.y),k:-1});
    return;
  }
  orderCompany(s,c,{kind:'move',tx,ty,k:-1,meeting:true});
}
