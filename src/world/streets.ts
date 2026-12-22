// Streets, yards and fields. Both maps paint the same plan into their baked
// ground, so a town costs nothing per frame. Units here are tiles.
import { T } from '../sim/data';

export type StreetSite={x:number;y:number;type:string;owner:number};
type StreetMap={w:number;h:number;terrain:ArrayLike<number>;explored:ArrayLike<number>};
type Spot=[number,number];
export type StreetPlan={
  key:number;
  /** Per-tile contribution, so a cached piece of ground knows when its streets moved. */
  stamp:Int32Array;
  yards:Spot[]; lanes:[number,number,number,number][]; aprons:[number,number,number][]; fields:Spot[];
};

const h=(x:number,y:number,k=0)=>{let n=(x*374761393+y*668265263+k*1274126177)|0;n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967296};

export function streetPlan(s:StreetMap,sites:readonly StreetSite[]):StreetPlan{
  const {w,h:height}=s, n=w*height;
  const plan:StreetPlan={key:17,stamp:new Int32Array(n),yards:[],lanes:[],aprons:[],fields:[]};
  const at=new Map<number,StreetSite>();
  for(const b of sites)if(b.x>=0&&b.y>=0&&b.x<w&&b.y<height&&s.explored[b.x+b.y*w]&&b.type!=='wall'&&b.type!=='harbor')at.set(b.x+b.y*w,b);
  const mark=(x:number,y:number,v:number)=>{
    const i=Math.floor(x),j=Math.floor(y);
    if(i>=0&&j>=0&&i<w&&j<height)plan.stamp[i+j*w]=(Math.imul(plan.stamp[i+j*w],31)+v)|0;
  };
  const open=(i:number)=>!!s.explored[i]&&s.terrain[i]!==T.WATER;
  // Every node keeps one gentle offset, so lanes wander yet always meet.
  const node=(i:number):Spot=>{const x=i%w,y=(i/w)|0;return[x+.5+(h(x,y,31)-.5)*.3,y+.5+(h(x,y,47)-.5)*.3]};
  const seen=new Set<string>();
  const lane=(a:Spot,b:Spot)=>{
    const key=a[0].toFixed(2)+a[1].toFixed(2)+b[0].toFixed(2)+b[1].toFixed(2),back=b[0].toFixed(2)+b[1].toFixed(2)+a[0].toFixed(2)+a[1].toFixed(2);
    if(seen.has(key)||seen.has(back))return;
    seen.add(key);plan.lanes.push([a[0],a[1],b[0],b[1]]);
    mark((a[0]+b[0])/2,(a[1]+b[1])/2,Math.round(a[0]*97+a[1]*193+b[0]*389+b[1]*769));
  };
  for(const [i,b] of at){
    const x=b.x,y=b.y;
    mark(x,y,b.type.length*131+b.type.charCodeAt(0)+7);
    if(b.type==='farm'){plan.fields.push([x,y]);continue}
    plan.yards.push([x,y]);
    if(b.type==='keep')plan.aprons.push([x+.5,y+.5,1.15]);
    else if(b.type==='market')plan.aprons.push([x+.5,y+.62,.62]);
    // The street between two neighbours runs along their shared boundary.
    for(const [dx,dy] of [[1,0],[0,1]]){
      const other=x+dx<w&&y+dy<height?at.get(i+dx+dy*w):undefined;
      if(!other||other.type==='farm')continue;
      if(dx)lane([x+1,y],[x+1,y+1]);else lane([x,y+1],[x+1,y+1]);
    }
  }
  // A lane from each building to its own keep, preferring to pass other doors.
  const cost=new Int32Array(n),from=new Int32Array(n);
  for(const keep of at.values()){
    if(keep.type!=='keep')continue;
    cost.fill(1e6);from.fill(-1);
    const start=keep.x+keep.y*w,buckets:number[][]=[[start]];
    cost[start]=0;
    for(let c=0;c<buckets.length&&c<=96;c++)for(const i of buckets[c]??[]){
      if(cost[i]!==c)continue;
      const x=i%w,y=(i/w)|0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const u=x+dx,v=y+dy,j=u+v*w;
        if((!dx&&!dy)||u<0||v<0||u>=w||v>=height||!open(j))continue;
        const next=c+(at.has(j)?2:4)+(dx&&dy?1:0);
        if(next<cost[j]){cost[j]=next;from[j]=i;(buckets[next]??=[]).push(j)}
      }
    }
    for(const [i,b] of at){
      if(b.owner!==keep.owner||i===start||from[i]<0)continue;
      for(let j=i;from[j]>=0;j=from[j])lane(node(j),node(from[j]));
    }
  }
  for(let i=0;i<n;i++)if(plan.stamp[i])plan.key=(Math.imul(plan.key,31)+plan.stamp[i]+i)|0;
  return plan;
}

let soft:HTMLCanvasElement|undefined;
function softStamp(){
  if(soft)return soft;
  soft=document.createElement('canvas');soft.width=soft.height=64;
  const g=soft.getContext('2d')!,fade=g.createRadialGradient(32,32,8,32,32,32);
  fade.addColorStop(0,'#a5855ae0');fade.addColorStop(.62,'#a5855ab8');fade.addColorStop(1,'#a5855a00');
  g.fillStyle=fade;g.fillRect(0,0,64,64);
  return soft;
}

/** Paint the plan inside [x0,x1) x [y0,y1). The context must already map one unit to one tile. */
export function paintStreets(g:CanvasRenderingContext2D,plan:StreetPlan,x0:number,y0:number,x1:number,y1:number){
  const near=(x:number,y:number,r=2)=>x>x0-r&&x<x1+r&&y>y0-r&&y<y1+r;
  g.save();
  const stamp=softStamp();
  for(const [x,y] of plan.yards)if(near(x,y))g.drawImage(stamp,x-.22,y-.22,1.44,1.44);
  for(const [x,y] of plan.fields){
    if(!near(x,y))continue;
    const across=h(x,y,9)>.5;
    g.fillStyle='#4a2f1ce6';g.fillRect(x+.03,y+.03,.94,.94);
    for(let i=0;i<6;i++){
      const at=.08+i*.155;
      g.fillStyle='#8a5c34';
      if(across)g.fillRect(x+.06,y+at,.88,.06);else g.fillRect(x+at,y+.06,.06,.88);
      g.fillStyle='#c9b25c8c';
      for(let j=0;j<9;j++){
        const u=.09+j*.099+h(x*9+i,y*9+j,3)*.03;
        g.fillRect(x+(across?u:at+.008),y+(across?at+.008:u),.038,.038);
      }
    }
    g.strokeStyle='#c2a06a9e';g.lineWidth=.05;g.strokeRect(x+.025,y+.025,.95,.95);
  }
  g.lineCap='round';g.lineJoin='round';
  g.beginPath();
  for(const [a,b,c,d] of plan.lanes)if(near(a,b)){g.moveTo(a,b);g.lineTo(c,d)}
  // Trodden earth that fades into the grass. A dark kerb drew hard outlines between close-set houses.
  for(const [style,width] of [['#8f724938',.46],['#a5855a70',.34],['#b0916490',.24],['#bfa27666',.12]] as const){
    g.strokeStyle=style;g.lineWidth=width;g.stroke();
  }
  for(const [cx,cy,r] of plan.aprons){
    if(!near(cx,cy))continue;
    // Trodden earth first, then worn setts in rough courses. They thin out toward a ragged edge, so a yard never reads as a drawn disc.
    g.drawImage(stamp,cx-r*1.25,cy-r*1.25,r*2.5,r*2.5);
    const sx=Math.round(cx*7),sy=Math.round(cy*7),step=.112;
    for(let row=-Math.ceil(r/step);row*step<r;row++)for(let col=-Math.ceil(r/step);col*step<r;col++){
      const k=h(sx+col,sy+row,5),u=(col+(row&1)*.5+(k-.5)*.22)*step*1.12,v=(row+(h(sx+col,sy+row,8)-.5)*.2)*step;
      const angle=Math.atan2(v,u),edge=r*(.74+.13*Math.sin(angle*3+sx)+.09*Math.sin(angle*5+sy*2));
      const worn=1-Math.hypot(u,v)/edge;
      if(worn<=0||h(sx+col,sy+row,12)>.35+worn*2.2)continue;
      g.globalAlpha=Math.min(.8,.3+worn*1.3);
      g.fillStyle=k<.33?'#8d8069':k<.66?'#80745f':'#998b73';
      g.beginPath();g.ellipse(cx+u,cy+v,.053,.041,(k-.5)*.7,0,7);g.fill();
    }
    g.globalAlpha=1;
  }
  g.restore();
}
