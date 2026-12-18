import { T } from './sim/data';
import { hostile, reveal, type State } from './sim/sim';
import { sightOwners } from './sim/field-sight';

// Use the simulation's shared sight only while the chart is open. Filter
// before laying out any mark, so concealed ranks cannot displace a label.
export function chartContacts(s:State,seat:number){
  const owners=sightOwners(s,seat);
  const sight=new Uint8Array(s.w*s.h);
  reveal(s,sight,seat);
  return s.companies.flatMap(c=>{
    if(c.hp<=0||c.owner===seat||c.x<0||c.y<0||c.x>=s.w||c.y>=s.h||
       !sight[Math.floor(c.y)*s.w+Math.floor(c.x)])return [];
    const ally=c.owner>=0&&!!(owners&(1<<c.owner));
    if(!ally&&!hostile(s,seat,c.owner))return [];
    return [{x:c.x,y:c.y,ally}];
  });
}

type Pen = CanvasRenderingContext2D;
const charts = new WeakMap<State,HTMLCanvasElement>();
const inks = [
  [131,137,90], [169,161,98], [43,80,60], [140,117,86], [28,76,89], [103,154,153],
];

// Multiplayer terrain is charted at the outset and static for the match.
// Paint once, independently of zoom level, screen orientation and the game RNG.
function landscape(s:State) {
  const scale=Math.max(6,Math.min(14,2*Math.floor(320/Math.max(s.w,s.h)))), map=document.createElement('canvas');
  map.width=s.w*scale; map.height=s.h*scale;
  const g=map.getContext('2d')!;
  let seed=s.seed;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const tile=(x:number,y:number)=>s.terrain[Math.min(s.h-1,Math.max(0,y))*s.w+Math.min(s.w-1,Math.max(0,x))];
  const pixels=g.createImageData(map.width,map.height);
  // Interpolate between tile centres, keeping a crisp coastline and a
  // pale band of shoals. Highland slopes face the light to the northwest.
  const phases=Array.from({length:scale},(_,i)=>{
    const t=(i+.5)/scale;
    return t*t*(3-2*t);
  });
  const water=(t:number)=>Number(t===T.WATER||t===T.FORD);
  for(let j=0,p=0;j<map.height;j++){
    const y=Math.floor(j/scale-.5),v=phases[(j+scale/2)%scale];
    for(let i=0;i<map.width;i++){
      const x=Math.floor(i/scale-.5),u=phases[(i+scale/2)%scale];
      const a=tile(x,y),b=tile(x+1,y),c=tile(x,y+1),d=tile(x+1,y+1);
      const top=water(a)*(1-u)+water(b)*u,bottom=water(c)*(1-u)+water(d)*u;
      const depth=top*(1-v)+bottom*v;
      const grain=random()-.5;
      const hill=(Number(b===T.HILL)-Number(c===T.HILL))*(u-v)+Number(d===T.HILL)-Number(a===T.HILL);
      const shade=grain*17+(depth<.5?hill*21:0);
      for(let k=0;k<3;k++){
        const near=inks[a][k]*(1-u)+inks[b][k]*u,far=inks[c][k]*(1-u)+inks[d][k]*u;
        const colour=near*(1-v)+far*v;
        pixels.data[p++]=shade+(depth+grain*.06>.5?
          colour*(.25+.75*depth)+inks[T.WATER][k]*.75*(1-depth):
          colour+depth*(k===0?127:k===1?80:16));
      }
      pixels.data[p++]=255;
    }
  }
  g.putImageData(pixels,0,0);
  g.scale(scale,scale);
  g.lineWidth=.075;
  for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){
    const t=tile(x,y);
    if(t===T.FOREST){
      for(let i=0;i<7;i++){
        const u=x+.1+.8*random(),v=y+.1+.8*random();
        g.fillStyle='#0c302bb0';g.beginPath();g.arc(u,v,.17,0,Math.PI*2);g.fill();
        g.strokeStyle='#bad19272';g.beginPath();g.arc(u,v,.13,3,4.7);g.stroke();
      }
    }else if(t===T.HILL){
      const u=x+.35+.3*random(),v=y+.25+.2*random();
      g.strokeStyle='#ffe1abbd';g.beginPath();g.moveTo(u-.34,v+.37);g.lineTo(u,v);g.stroke();
      g.strokeStyle='#402f27b0';g.beginPath();g.moveTo(u,v);g.lineTo(u+.32,v+.4);g.stroke();
    }else if(t===T.WATER){
      const u=x+.15+.36*random(),v=y+.17+.6*random();
      g.strokeStyle='#93c7bb4d';g.beginPath();g.moveTo(u,v);g.lineTo(u+.34,v-.04);g.stroke();
    }else if(t===T.FORD){
      g.fillStyle='#f6d892'; g.fillRect(x+.26,y+.33,.48,.34);
    }
  }
  charts.set(s,map);
  return map;
}

function keep(g:Pen,x:number,y:number,r:number,colour:string){
  g.save();
  g.translate(x,y);
  g.scale(r/8,r/8);
  g.lineJoin='round';
  g.beginPath();
  g.moveTo(-6,7);g.lineTo(-6,-1);g.lineTo(-8,-3);g.lineTo(-8,-8);
  for(const u of [-5,1]){
    g.lineTo(u,-8);g.lineTo(u,-5);g.lineTo(u+3,-5);g.lineTo(u+3,-8);
  }
  g.lineTo(8,-8);g.lineTo(8,-3);g.lineTo(6,-1);g.lineTo(6,7);g.closePath();
  g.lineWidth=4;g.strokeStyle='#131b19';g.stroke();
  g.fillStyle=colour;g.fill();g.lineWidth=1.4;g.strokeStyle='#fff0c9';g.stroke();
  g.fillStyle='#141d1a';g.fillRect(-2,1,4,6);
  g.restore();
}

export function drawChart(canvas:HTMLCanvasElement,s:State,seat:number,ids:number[]):void {
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  const ratio=Math.min(2,window.devicePixelRatio||1);
  const w=Math.round(width*ratio),h=Math.round(height*ratio);
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  const g=canvas.getContext('2d');
  if(!g)return;
  g.setTransform(w/width,0,0,h/height,0,0);
  g.drawImage(charts.get(s)??landscape(s),0,0,width,height);
  const dx=width/s.w,dy=height/s.h;
  const occupied:ChartBox[]=[];
  const contacts=chartContacts(s,seat);
  const ours=s.companies.filter(c=>c.owner===seat&&c.hp>0);
  const ranks=[...ours,...contacts];
  for(const k of s.kingdoms){
    if(!k.alive||!s.explored[k.hy*s.w+k.hx])continue;
    const tx=(k.hx+.5)*dx,ty=(k.hy+.5)*dy,r=Math.max(6,Math.min(10,width/43));
    // If the garrison covers its tower, tether the tower to its actual
    // position and keep the troops at their precise coordinates.
    let x=tx,y=ty;
    for(const [u,v] of [[0,0],[0,-1],[1,0],[-1,0],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]){
      const a=tx+u*(r+13),b=ty+v*(r+13);
      if(a<r+2||a>width-r-2||b<r+2||b>height-r-2)continue;
      if(ranks.some(c=>Math.abs(c.x*dx-a)<r+9&&Math.abs(c.y*dy-b)<r+9))continue;
      x=a;y=b;break;
    }
    if(x!==tx||y!==ty){
      g.beginPath();g.moveTo(tx,ty);g.lineTo(x,y);
      g.lineWidth=3;g.strokeStyle='#13201c';g.stroke();
      g.lineWidth=1.5;g.strokeStyle='#fff0c9';g.stroke();
    }
    keep(g,x,y,r,k.color);
    occupied.push({x,y,w:r*2,h:r*2});
  }
  for(const c of contacts){
    const x=c.x*dx,y=c.y*dy;
    g.beginPath();
    if(c.ally)g.rect(x-3.7,y-3.7,7.4,7.4);
    else {g.moveTo(x,y-5);g.lineTo(x+5,y+4);g.lineTo(x-5,y+4);g.closePath()}
    g.strokeStyle='#10232a';g.lineWidth=3;g.stroke();
    g.fillStyle=c.ally?'#5aefeb':'#ff806d';g.fill();
    occupied.push({x,y,w:11,h:11});
  }
  const marked=ours.filter(c=>ids.includes(c.id));
  for(const c of ours){
    const x=c.x*dx,y=c.y*dy;
    g.beginPath();g.arc(x,y,3.4,0,Math.PI*2);
    g.fillStyle='#fff6de';g.fill();g.lineWidth=1.8;g.strokeStyle='#112827';g.stroke();
    const size=ids.includes(c.id)?14:8;
    occupied.push({x,y,w:size,h:size});
  }
  for(const c of marked){
    const x=c.x*dx,y=c.y*dy;
    // Keep the centres true to the simulation. Tight pairs get a smaller
    // rim so both remain distinct even on a narrow chart.
    const tight=marked.some(b=>b!==c&&Math.hypot(b.x*dx-x,b.y*dy-y)<16);
    g.beginPath();g.arc(x,y,tight?3.8:5,0,Math.PI*2);
    g.lineWidth=tight?3.6:5;g.strokeStyle='#13201c';g.stroke();
    g.lineWidth=tight?2:2.5;g.strokeStyle='#ffcf54';g.stroke();
  }
  // Keep the marker at the true map coordinate. Leave a number off
  // rather than covering another troop or castle with it.
  g.font='700 12px system-ui';g.textAlign='center';g.textBaseline='middle';
  for(const c of marked){
    const label='#'+c.id,w=Math.ceil(g.measureText(label).width)+8,h=18;
    const cx=c.x*dx,cy=c.y*dy;
    const place=chartLabel(cx,cy,w,h,width,height,occupied);
    if(!place)continue;
    const {x,y}=place,length=Math.hypot(x-cx,y-cy);
    g.beginPath();g.moveTo(cx+(x-cx)*7/length,cy+(y-cy)*7/length);g.lineTo(x,y);
    g.lineWidth=2.8;g.strokeStyle='#15251f';g.stroke();
    g.strokeStyle='#ffda85';g.lineWidth=1.2;g.stroke();
    g.fillStyle='#102623';g.fillRect(x-w/2,y-h/2,w,h);
    g.fillStyle='#ffdf8e';g.fillText(label,x,y);
    occupied.push(place);
  }
}

type ChartBox={x:number;y:number;w:number;h:number};
export function chartLabel(cx:number,cy:number,w:number,h:number,width:number,height:number,occupied:ChartBox[]){
  const sides=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[-1,1],[1,-1]];
  sides.sort(([u,v],[a,b])=>(u-a)*(cx-width/2)+(v-b)*(cy-height/2));
  for(const [u,v] of sides){
    // Slide along the map edge. Dropping an entire row of candidates
    // leaves clustered defenders unlabelled at corner keeps on phones.
    const x=Math.max(w/2+2,Math.min(width-w/2-2,cx+u*(14+w/2)));
    const y=Math.max(h/2+2,Math.min(height-h/2-2,cy+v*(14+h/2)));
    if(occupied.some(b=>Math.abs(b.x-x)<(b.w+w)/2+1&&Math.abs(b.y-y)<(b.h+h)/2+1))continue;
    return {x,y,w,h};
  }
}
