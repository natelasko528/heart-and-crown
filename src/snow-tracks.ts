import { hash } from './sky';
import { app } from './app';
import { snowTerrain, visualSnowCover } from './sim/snow';
import { reveal, type State } from './sim/sim';
import { density, project, view } from './world/view';

export type Track={
  x:number; y:number; angle:number; age:number; strength:number;
  kind:'boot'|'hoof'|'wheel'; side:-1|1; length:number;
};
type Print=Track & {born:number; tile:number};
type Trail={x:number;y:number;step:number;side:-1|1;tick:number;steps:number};
type Field={tick:number;time:number;seat:number;cover:number;mask:Uint8Array;trail:WeakMap<object,Trail>;
  marks:Print[];visible:Track[]};
const fields=new WeakMap<State,Field>();
const none:Track[]=[];
const limit=1800;

// Track samples live only in this view. Never use them for pathfinding,
// serialization or networking. Drop the pen when a unit goes out of sight.
export function snowTracks(s:State):readonly Track[]{
  const cover=visualSnowCover(s,app.settings.weather);
  if(!(cover>.06)){fields.delete(s);return none}
  const seat=app.onlineSeat;
  let f=fields.get(s);
  if(!f||f.seat!==seat||s.time<f.time||s.time-f.time>2){
    f={tick:-1,time:-1,seat,cover,mask:new Uint8Array(s.w*s.h),trail:new WeakMap(),marks:[],visible:[]};
    fields.set(s,f);
  }
  if(f.tick===s.tick&&f.time===s.time&&f.cover===cover)return f.visible;
  const field=f;
  const {mask,marks,trail,visible}=field;
  mask.fill(0);reveal(s,mask,seat);
  function follow(unit:{x:number;y:number;hp:number},kind:Track['kind'],files:number){
    const {x,y}=unit;
    const here=Math.floor(x)+Math.floor(y)*s.w;
    if(unit.hp<=0||!mask[here]||!snowTerrain(s.terrain[here])){
      trail.delete(unit);return;
    }
    const prev=trail.get(unit);
    if(!prev||prev.tick!==field.tick||Math.hypot(x-prev.x,y-prev.y)>1.5){
      trail.set(unit,{x,y,step:0,side:-1,tick:s.tick,steps:here});return;
    }
    prev.tick=s.tick;
    const dx=x-prev.x,dy=y-prev.y,d=Math.hypot(dx,dy);
    if(d<.0001)return;
    const a=dx/d,b=dy/d,angle=Math.atan2(dy,dx);
    const stride=kind==='wheel'?.115:kind==='hoof'?.195:.142;
    let k=stride-prev.step;
    for(;k<=d;k+=stride){
      // Keep wheel rims parallel. Two ranks on foot plant at slightly
      // different times and drift independently across uneven ground.
      const n=++prev.steps;
      const foot=kind!=='wheel';
      for(let file=0;file<files;file++){
        const side=file===0?prev.side:prev.side===1?-1:1;
        const jitter=foot?hash(n*7+file)-.5:0;
        const travel=k+(foot?stride*(jitter*.28-file*.34):0);
        const px=prev.x+a*travel,py=prev.y+b*travel;
        const offset=foot?(file-(files-1)*.5)*.225+side*.036+(hash(n*11+file)-.5)*.027:side*.13;
        const u=px-b*offset,v=py+a*offset,tile=Math.floor(v)*s.w+Math.floor(u);
        if(u<0||v<0||u>=s.w||v>=s.h||!mask[tile]||!snowTerrain(s.terrain[tile]))continue;
        marks.push({x:u,y:v,angle:angle+jitter*.32,side,tile,kind,born:s.time,age:0,strength:0,
          length:kind==='wheel'?.136:(kind==='hoof'?.08:.083)*(1+jitter*.19)});
      }
      prev.side=prev.side===1?-1:1;
    }
    prev.step=d+stride-k;prev.x=x;prev.y=y;
  }
  for(const c of s.companies)follow(c,c.type==='siege'?'wheel':c.type==='knights'?'hoof':'boot',2);
  for(const g of s.generals??[])if(g.downUntil<=s.time)follow(g,'boot',1);
  field.tick=s.tick;field.time=s.time;field.cover=cover;
  visible.length=0;
  let used=0;
  for(let i=Math.max(0,marks.length-limit);i<marks.length;i++){
    const p=marks[i],depth=cover*snowTerrain(s.terrain[p.tile]);
    p.age=(s.time-p.born)/(12+15*depth);
    if(p.age>=1||!mask[p.tile])continue;
    p.strength=Math.min(1,depth*1.6)*(1-p.age*p.age);
    marks[used++]=p;visible.push(p);
  }
  marks.length=used;
  return visible;
}

// Stamp a compressed heel and toe with a pale lip on the sunward edge.
// Mountain tracks last longer. Each wheel makes a continuous narrow rut.
export function drawTracks(g:CanvasRenderingContext2D,s:State,visible:(s:State,x:number,y:number)=>boolean){
  const marks=snowTracks(s);
  if(!marks.length)return;
  const unit=density(),base=g.globalAlpha;
  g.save();
  for(const p of marks){
    const [x,y]=project(p.x,p.y);
    if(x< -15||x>view.width+15||y< -15||y>view.height+15||
       !visible(s,Math.floor(p.x),Math.floor(p.y)))continue;
    const length=Math.max(3,p.length*unit*(p.kind==='wheel'?1:1.16));
    const w=Math.max(1.7,length*(p.kind==='hoof'?.82:p.kind==='wheel'?.26:.54));
    g.save();g.translate(x,y);g.rotate(p.angle+(p.kind==='boot'?p.side*.1:0));
    g.globalAlpha=base*.62*p.strength;
    g.fillStyle='#f9fcff';
    if(p.kind==='wheel')g.fillRect(-length/2,-w*.14,length,w);
    else{g.beginPath();g.ellipse(0,w*.23,length*.49,w*.56,0,0,Math.PI*2);g.fill()}
    g.fillStyle='#142737';g.globalAlpha=base*.78*p.strength;
    if(p.kind==='wheel')g.fillRect(-length/2,-w/2,length,w);
    else{
      g.beginPath();g.ellipse(length*.14,0,length*.36,w/2,0,0,Math.PI*2);g.fill();
      if(p.kind==='boot')g.fillRect(-length*.5,-w*.38,length*.23,w*.76);
    }
    g.restore();
  }
  g.restore();
}
