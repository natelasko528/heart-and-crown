import { app } from './app';
import { T } from './sim/data';
import { sightOwners } from './sim/field-sight';
import { reveal, hostile, type State } from './sim/sim';
import { snowCover, snowTerrain } from './sim/snow';

type Pen=CanvasRenderingContext2D;
type Point={x:number;y:number};
const ink='#101b1d',cream='#fff5ce',gold='#ffd05d',ours='#fffdf1',ally='#54ecdf',enemy='#ff7057',neutral='#d6af91';
const pigments=[
  [143,151,94],[190,167,91],[39,92,67],[163,139,104],[27,93,118],[98,174,177]
];
const sea=(t:number)=>+(t===T.WATER||t===T.FORD);
const ease=(t:number)=>t*t*(3-2*t);

// Cache the relief separately from the viewing player's current line of
// sight. Unexplored cells are blank even when sampling the next cell over
// for a coastline. Only newly charted ground and its neighbours need paint.
class Survey {
  readonly map=document.createElement('canvas');
  readonly veil=document.createElement('canvas');
  readonly sight:Uint8Array;
  private readonly land:Int8Array;
  private readonly dirty:Uint8Array;
  private readonly pixels:ImageData;
  private readonly shade:ImageData;
  private uploadedVeil=false;
  private readonly step:number;
  private snow=-1;
  readonly keeps=new Map<number,boolean>();
  readonly marks=new Map<number,Point&{color:string;name:string}>();

  constructor(readonly state:State,readonly seat:number){
    const {w,h}=state;
    this.sight=new Uint8Array(w*h);
    this.land=new Int8Array(w*h).fill(-2);
    this.dirty=new Uint8Array(w*h);
    this.step=Math.ceil(320/Math.max(w,h));
    this.map.width=w*this.step;this.map.height=h*this.step;
    this.veil.width=w;this.veil.height=h;
    this.pixels=new ImageData(this.map.width,this.map.height);
    this.shade=new ImageData(w,h);
    const shadow=this.shade.data;
    for(let j=0;j<shadow.length;j+=4){shadow[j+1]=17;shadow[j+2]=26}
    // Multiplayer starts with a public chart of the original landmarks.
    // Take a value snapshot before the first tick, never a live reference.
    if(state.multiplayer&&state.tick===0)this.remember(true);
  }
  private remember(initial=false){
    const {state:s,marks,sight}=this;
    // A defeat is public in Realms, but this chart describes the site as
    // observed by our scouts. Keep stale reports until sight returns.
    for(const k of s.kingdoms){
      const id=k.hy*s.w+k.hx;
      if(!s.explored[id])this.keeps.delete(id);
      else if(sight[id])this.keeps.set(id,k.alive);
      else if(!this.keeps.has(id))this.keeps.set(id,true);
    }
    // Clear changed or missing objects only when revisiting their tile.
    for(const id of marks.keys())if(!s.explored[id]||sight[id])marks.delete(id);
    for(const p of s.sites??[]){
      const id=p.y*s.w+p.x;
      if(s.explored[id]&&!marks.has(id))marks.set(id,{x:p.x,y:p.y,name:p.name,
        color:(initial||sight[id])&&p.friend===this.seat?ally:gold});
    }
    for(const p of s.proj??[]){
      const id=p.y*s.w+p.x;
      if(!s.explored[id]||marks.has(id))continue;
      if(p.kind==='manuscript'&&(!(initial||sight[id])||p.owner>=0))continue;
      marks.set(id,{x:p.x,y:p.y,name:p.name,color:gold});
    }
    for(const p of s.camps??[]){
      const id=p.y*s.w+p.x;
      if(!s.explored[id]||!(initial||sight[id]))continue;
      const camp=p.kind==='camp';
      marks.set(id,{x:p.x,y:p.y,name:camp?'Bandit camp':'Ruins',color:camp?enemy:gold});
    }
  }
  refresh(){
    const {state:s,land,dirty,sight}=this;
    const snow=Math.round(snowCover(s)*6);
    const {w,h}=s;
    let changed=false;
    if(snow!==this.snow){this.snow=snow;dirty.fill(1);changed=true}
    // Old solo saves may lack generals. Never initialise them by rendering.
    sight.fill(0);
    reveal(s.generals||s.multiplayer?s:{...s,generals:[]},sight,this.seat);
    this.remember();
    // Recompute sight every update, including diplomacy and movement
    // within a tick. Only send a new canvas bitmap when a texel changed.
    const shadow=this.shade.data;
    let veilChanged=!this.uploadedVeil;
    for(let i=0;i<land.length;i++){
      const t=s.explored[i]?s.terrain[i]:-1;
      const alpha=t<0||sight[i]?0:91;
      if(shadow[i*4+3]!==alpha){shadow[i*4+3]=alpha;veilChanged=true}
      if(land[i]===t)continue;
      land[i]=t;changed=true;
      const x=i%w;
      for(let j=i-w;j<=i+w;j+=w){
        if(j>=0&&j<land.length)dirty.fill(1,j-Number(x>0),j+1+Number(x+1<w));
      }
    }
    if(veilChanged){
      const context=this.veil.getContext('2d');
      if(context){context.putImageData(this.shade,0,0);this.uploadedVeil=true}
    }
    if(!changed)return;
    for(let i=0;i<dirty.length;i++)if(dirty[i])this.paint(i);
    dirty.fill(0);
    this.map.getContext('2d')?.putImageData(this.pixels,0,0);
  }
  private paint(i:number){
    const {w,h}=this.state,{step:n,land}=this,data=this.pixels.data;
    const t=land[i],x=i%w,y=(i-x)/w;
    const north=y?land[i-w]:t,south=y<h-1?land[i+w]:t;
    const west=x?land[i-1]:t,east=x<w-1?land[i+1]:t;
    let hash=Math.imul(i+1,0x45d9f3b);
    const frost=this.snow*snowTerrain(t)/8;
    const water=sea(t);
    for(let j=0;j<n;j++)for(let k=0;k<n;k++){
      const a=x*n+k,b=y*n+j,q=(b*this.map.width+a)*4;
      hash=Math.imul(hash,1664525)+1013904223|0;
      const grain=(hash>>>0)/4294967296-.5;
      const u=(k+.5)/n-.5,v=(j+.5)/n-.5;
      if(t<0){
        // Subtle ruled vellum in the unexplored part of the chart.
        const line=(a%(4*n)===0||b%(4*n)===0)?14:0;
        const tone=line+grain*10+4*Math.sin((a+b)*.046);
        data[q]=29+tone;data[q+1]=47+tone;data[q+2]=47+tone;
      }else{
        const tx=u<0?west:east,ty=v<0?north:south;
        const l=tx<0?t:tx,m=ty<0?t:ty;
        const a1=ease(Math.abs(u)),a2=ease(Math.abs(v));
        const coast=water?Math.max(a1*(1-sea(l)),a2*(1-sea(m))):Math.max(a1*sea(l),a2*sea(m));
        const relief=t===T.HILL?Math.max(0,1-Math.abs(u)*1.8-Math.abs(v)*1.3)*(u<-.08?59:-40):0;
        const shade=grain*(t===T.FOREST?62:19)+relief+coast*(water?132:84);
        for(let c=0;c<3;c++){
          const base=pigments[t][c];
          const mix=base+(pigments[l][c]-base)*a1*.57+(pigments[m][c]-base)*a2*.57;
          data[q+c]=mix*(1-frost)+(196+11*c)*frost+shade;
        }
      }
      data[q+3]=255;
    }
  }
}

function disc(g:Pen,x:number,y:number,r:number){
  g.beginPath();g.arc(x,y,r,0,2*Math.PI);
}
function emblem(g:Pen,x:number,y:number,r:number,shape:number[],color:string){
  g.beginPath();
  for(let i=0;i<shape.length;i+=2)g.lineTo(x+r*shape[i],y+r*shape[i+1]);
  g.closePath();g.strokeStyle=ink;g.stroke();g.fillStyle=color;g.fill();
}
const tent=[-.29,-.78,-.37,-1,0,-.87,.37,-1,.29,-.78,1,.86,.25,.86,0,.11,-.25,.86,-1,.86];
const diamond=[0,-1,1,0,0,1,-1,0],triangle=[0,-1,1,.8,-1,.8];
const square=[-1,-1,1,-1,1,1,-1,1];
const truce=[-1,-.42,1,-.42,1,.42,-1,.42];
const ship=[-1.1,.1,-.25,.1,-.25,-1.1,.9,-.1,0,-.1,0,.1,1.1,.1,.63,.78,-.62,.78];
const crown=[-1,-.65,-.47,-.15,0,-1,.47,-.15,1,-.65,.74,.65,-.74,.65];
const tower=[-1,-1,-.48,-1,-.48,-.44,-.18,-.44,-.18,-1,.18,-1,.18,-.44,.48,-.44,.48,-1,1,-1,1,.05,.78,.23,.78,.94,-.78,.94,-.78,.23,-1,.05];

// Pin the outer silhouettes clear of the ranks at a crowded gate. Filter
// the obstacles by sight first: even an icon shift can give away a scout.
const offsets=[[0,0],[0,-1],[1,0],[-1,0],[0,1],[.84,-.84],[-.84,-.84],[.84,.84],[-.84,.84],
  [0,-1.4],[1.4,0],[-1.4,0],[0,1.4],[1.12,-.48],[-1.12,-.48],[1.12,.48],[-1.12,.48],
  [.48,-1.12],[-.48,-1.12],[.48,1.12],[-.48,1.12]];
type Obstacle=Point&{site?:boolean};
function pin(g:Pen,occupied:Obstacle[],x:number,y:number,r:number,w:number,h:number){
  // At a busy gate use the clearest of the nearby positions even when no
  // candidate has a full margin. Sites need less space than a unit halo.
  const inset=2.85*r,space=6.25*r;
  let u=x,v=y,best=-1;
  for(const [ax,ay] of offsets){
    const a=Math.max(inset,Math.min(w-inset,x+ax*space));
    const b=Math.max(inset,Math.min(h-inset,y+ay*space));
    let gap=space*space;
    for(const p of occupied){
      const dx=p.x-a,dy=p.y-b;
      gap=Math.min(gap,(dx*dx+dy*dy)*(p.site?1.95:1));
      if(gap<=best)break;
    }
    if(gap>best){best=gap;u=a;v=b}
    if(gap>=space*space-.1)break;
  }
  if(x!==u||y!==v){
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);
    g.strokeStyle=ink;g.lineWidth=r*.94;g.stroke();
    g.strokeStyle=cream;g.lineWidth=r*.4;g.stroke();
    disc(g,x,y,r*.55);g.strokeStyle=ink;g.stroke();g.fillStyle=cream;g.fill();
  }
  occupied.push({x:u,y:v});return [u,v];
}

// North stays at the top. The viewport is the ground-plane quadrilateral
// unprojected by the actual camera, including its current tilt and orbit.
export class MiniatureMap {
  private survey?:Survey;
  reset(){this.survey=undefined}
  prepare(s:State,seat:number){
    if(!this.survey||this.survey.state!==s||this.survey.seat!==seat)this.survey=new Survey(s,seat);
    return this.survey;
  }
  label(index:number){
    const survey=this.survey,mark=survey?.marks.get(index);
    if(!survey)return;
    const name=survey.keeps.has(index)?(survey.keeps.get(index)?'Keep':'Fallen keep'):mark?.name;
    return name?name+(survey.sight[index]?'':' (last known)'):undefined;
  }
  draw(canvas:HTMLCanvasElement,s:State,seat:number,frame:[number,number][],point?:Point){
    const g=canvas.getContext('2d');
    if(!g||!canvas.width||!canvas.height)return;
    const survey=this.prepare(s,seat);
    survey.refresh();
    const w=canvas.width,h=canvas.height,dx=w/s.w,dy=h/s.h;
    const width=canvas.clientWidth||w,scale=w/width,r=Math.min(4,Math.max(2.6,width/57))*scale;
    // Keep the crown and keep readable even at the smallest phone size.
    const crest=width<200?Math.max(3.65*scale,r):r;
    // On the HUD reserve a dark backing for the player's two landmarks.
    // Their edges stay distinct even where the camera border runs through.
    const badge=(x:number,y:number,color:string)=>{
      if(width>=200)return;
      disc(g,x,y,2.41*crest);
      g.fillStyle=ink;g.fill();
      g.lineWidth=scale;g.strokeStyle=color;g.stroke();
    };
    const owners=sightOwners(s,seat);
    const palette=app.settings.palette;
    const friendly=palette==='accessible'?'#58baff':palette==='contrast'?'#62ffff':ally;
    const opponent=palette==='accessible'?'#ffac35':palette==='contrast'?'#fff42d':enemy;
    const colour=(owner:number)=>owner===seat?ours:owner>=0&&(owners&(1<<owner))?friendly:hostile(s,seat,owner)?opponent:neutral;
    const tile=(a:Point)=>Math.floor(a.y)*s.w+Math.floor(a.x);
    const known=(a:Point)=>a.x>=0&&a.x<s.w&&a.y>=0&&a.y<s.h&&s.explored[tile(a)]===1;
    const visible=(a:Point&{owner:number;hp:number})=>a.hp>0&&known(a)&&(a.owner===seat||survey.sight[tile(a)]);
    g.save();
    g.setTransform(1,0,0,1,0,0);
    g.imageSmoothingEnabled=true;
    g.drawImage(survey.map,0,0,w,h);g.drawImage(survey.veil,0,0,w,h);
    g.lineJoin=g.lineCap='round';
    if(frame.length>=3){
      g.beginPath();
      for(const [x,y] of frame)g.lineTo(x*dx,y*dy);
      g.closePath();g.fillStyle='#fff9d324';g.fill();
      g.strokeStyle='#0b181fcc';g.lineWidth=3.3*scale;g.stroke();
      g.strokeStyle='#99cef5';g.lineWidth=(width<200?1:1.35)*scale;g.stroke();
    }
    g.lineWidth=1.9*scale;
    const units=s.companies.filter(visible),ships=(s.ships??[]).filter(visible);
    const occupied:Obstacle[]=[...units,...ships].map(c=>({x:c.x*dx,y:c.y*dy}));
    for(const p of survey.marks.values()){
      const x=(p.x+.5)*dx,y=(p.y+.5)*dy;
      occupied.push({x,y,site:true});
      if(p.color===enemy)emblem(g,x,y,1.75*r,tent,p.color);
      else emblem(g,x,y,1.38*r,diamond,p.color);
    }
    const leaders=(s.generals??[]).filter(a=>visible(a)&&a.downUntil<=s.time&&s.kingdoms[a.owner].alive);
    // Leave a clear approach to the general's real position. Otherwise
    // a leader line can pass directly through the keep at the start.
    const keepObstacles=occupied.concat(leaders.map(a=>({x:a.x*dx,y:a.y*dy})));
    for(const k of s.kingdoms){
      if(!survey.keeps.get(k.hy*s.w+k.hx))continue;
      const [x,y]=pin(g,keepObstacles,(k.hx+.5)*dx,(k.hy+.5)*dy,crest,w,h);
      occupied.push({x,y});
      if(k.id===seat)badge(x,y,'#e1dec4');
      g.lineWidth=1.9*scale;
      emblem(g,x,y,crest*1.75,tower,colour(k.id));
      g.fillStyle=ink;g.fillRect(x-crest*.4,y,crest*.8,crest*1.6);
    }
    for(const a of leaders){
      const [x,y]=pin(g,occupied,a.x*dx,a.y*dy,crest,w,h);
      occupied.push({x,y});
      if(a.owner===seat)badge(x,y,gold);
      g.lineWidth=2.2*scale;
      emblem(g,x,y,crest*1.95,crown,a.owner===seat?gold:colour(a.owner));
    }
    for(const v of ships)
      emblem(g,v.x*dx,v.y*dy,1.35*r,ship,colour(v.owner));
    for(const c of units){
      g.lineWidth=1.9*scale;
      const x=c.x*dx,y=c.y*dy,col=colour(c.owner);
      if(c.owner===seat){
        disc(g,x,y,r*1.12);
        g.strokeStyle=ink;g.lineWidth=4.4*scale;g.stroke();g.fillStyle=ours;g.fill();
        if(app.sel.includes(c.id)){
          disc(g,x,y,r+2*scale);g.strokeStyle=ink;g.lineWidth=3*scale;g.stroke();
          g.strokeStyle=gold;g.lineWidth=1.5*scale;g.stroke();
        }
      }else emblem(g,x,y,r*(palette==='classic'?1.12:1.42),col===opponent?triangle:col===friendly?square:truce,col);
    }
    if(point){
      const x=point.x*dx,y=point.y*dy;
      disc(g,x,y,2.3*r);g.strokeStyle=ink;g.lineWidth=4*scale;g.stroke();
      g.strokeStyle=gold;g.lineWidth=2*scale;g.stroke();
      disc(g,x,y,1.3*scale);g.fillStyle=gold;g.fill();
    }
    g.restore();
  }
}
