import type { Company } from '../sim/sim';

// Measure the room between interpolated centres in tiles, before projection.
// The scratch list only contains visible companies of the local house.
export function spaceRanks<T extends {x:number; gap?:number}>(ranks:T[], depth:(rank:T)=>number) {
  ranks.sort((a,b)=>a.x-b.x);
  for(const rank of ranks)rank.gap=Infinity;
  for(let i=0;i<ranks.length;i++){
    const a=ranks[i];
    for(let j=i+1;j<ranks.length;j++){
      const b=ranks[j], dx=b.x-a.x;
      if(dx>=1.25)break;
      const dy=depth(b)-depth(a);
      const d=Math.sqrt(dx*dx+dy*dy);
      a.gap=Math.min(a.gap!,d);
      b.gap=Math.min(b.gap!,d);
    }
  }
}

// A shared post can have zero separation. Keep the figures readable there
// and ease back to their full size as the ranks march apart.
export function rankScale(gap=Infinity) {
  const t=Math.min(1,Math.max(0,(gap-.24)/.62));
  return 1-.32*(1-t)*(1-t)*(1+2*t);
}

export function ringRadius(radius:number,unit:number,gap=Infinity) {
  return Math.min(radius,Math.max(5,unit*gap*.5-2));
}

// The local house has a silver-edged standard at the feet. Leave the
// upper half open for weapons and use CSS-sized strokes at overview zoom.
export function drawHouseArc(g:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,colour:string,z=1) {
  const px=Math.min(1,rx*z/11)/z;
  g.beginPath();
  g.ellipse(x,y,rx,ry,0,-.14,Math.PI+.14);
  g.strokeStyle='#160f0b';g.lineWidth=5*px;g.stroke();
  g.strokeStyle='#d4f0ff';g.lineWidth=3*px;g.stroke();
  g.strokeStyle=colour;g.lineWidth=1.4*px;g.stroke();
}

export type MarkerBox={cx:number;cy:number;w:number;h:number};
type PlateAnchor={c:Company; x:number; y:number; foot:number};
type Plate=PlateAnchor & MarkerBox & {side:number};
const shifts=new WeakMap<Company,{dx:number;dy:number}>();

// Keep each number attached to its own HP and morale. Work in CSS pixels,
// including at overview zoom. Stable roster order avoids exchanging badges
// as companies pass each other. Ease displaced badges home when space opens.
export function placePlates(anchors:PlateAnchor[],width:number,dt:number,reduced:boolean,crown?:MarkerBox) {
  const plates:Plate[]=[];
  const occupied:MarkerBox[]=crown?[crown]:plates;
  // Include both dark strokes and a sliver of terrain between neighbours.
  const gap=5;
  const retain=reduced?0:Math.exp(-19*dt);
  for(const {c,x,y:head,foot} of anchors.sort((a,b)=>a.c.id-b.c.id)){
    if(x<0||x>width)continue;
    const w=Math.max(42,30+9*String(c.id).length),h=(c.mor??100)<99?28:24;
    const inset=w/2+2;
    // In a column, a plaque above the front rank would cover the troops
    // behind it. Use the clear side of the formation for the front line.
    const reach=Math.max(10,(foot-head)*.26);
    const behind=anchors.some(a=>Math.abs(a.x-x)<inset+reach && a.y<head-reach && a.foot>head-h);
    const below=behind && !anchors.some(a=>Math.abs(a.x-x)<inset+reach && a.foot>foot+reach && a.y<foot+h);
    const side=below?-1:1,y=below?foot:head;
    let cx=Math.max(inset,Math.min(width-inset,x)),cy=y*side-h/2;
    // A lateral nudge keeps neighbours on one line. When a post is shared
    // by several ranks, use the next clear line out from the formation.
    for(let row=0;row<occupied.length;row++){
      let left=cx,right=cx,above=cy;
      for(const p of occupied){
        const dy=(p.h+h)/2+gap;
        if(Math.abs(side*p.cy-cy)>=dy)continue;
        const dx=(p.w+w)/2+gap;
        if(Math.abs(p.cx-cx)<dx){
          left=Math.min(left,p.cx-dx);right=Math.max(right,p.cx+dx);
          above=Math.min(above,side*p.cy-dy);
        }
      }
      if(above===cy)break;
      const clear=(u:number)=>u>=inset && u<=width-inset && !occupied.some(p=>
        Math.abs(side*p.cy-cy)<(p.h+h)/2+gap && Math.abs(p.cx-u)<(p.w+w)/2+gap);
      const first=cx-left<right-cx?left:right,second=first===left?right:left;
      if(Math.abs(first-x)<w+gap+1 && clear(first)){cx=first;break}
      if(Math.abs(second-x)<w+gap+1 && clear(second)){cx=second;break}
      cy=above;
    }

    const plate={c,x,y:head,foot,cx,cy:side*cy,w,h,side};
    plates.push(plate);
    if(crown)occupied.push(plate);
  }
  // Resolve every destination independently of previous frames. Feeding
  // interpolated offsets back into the packing can make an idle stack drift.
  for(const p of plates){
    const shift=shifts.get(p.c)??{dx:p.cx-p.x,dy:p.cy-p.y};
    const dx=p.x+shift.dx-p.cx,dy=p.y+shift.dy-p.cy;
    // As two ranks exchange sides, ease only through unoccupied space.
    // Each move respects both the settled badges and remaining destinations.
    if(Math.abs(dx)>2||Math.abs(dy)>2){
      for(let factor=retain;factor>.05;factor*=.5){
        const nx=p.cx+dx*factor,ny=p.cy+dy*factor;
        if(nx<p.w/2+1||nx>width-p.w/2-1)continue;
        if(occupied.some(q=>q!==p && Math.abs(nx-q.cx)<(p.w+q.w)/2+gap && Math.abs(ny-q.cy)<(p.h+q.h)/2+gap))continue;
        p.cx=nx;p.cy=ny;break;
      }
    }
    shift.dx=p.cx-p.x;shift.dy=p.cy-p.y;
    shifts.set(p.c,shift);
  }
  return plates;
}

export function drawPlates(g:CanvasRenderingContext2D,plates:Plate[],house:string) {
  g.save();
  g.lineJoin='round';g.lineCap='round';
  g.font='bold 14px system-ui,sans-serif';
  g.textAlign='center';g.textBaseline='middle';
  for(const {x,y,foot,cx,cy,h,side} of plates){
    const end=side<0?foot:y;
    if((end-cy)*side<h/2-1)continue;
    g.beginPath();g.moveTo(cx,cy+side*(h/2-1));g.lineTo(x,end+side*4);
    g.strokeStyle='#180f09db';g.lineWidth=3;g.stroke();
    g.strokeStyle='#ffe4a0';g.lineWidth=1.25;g.stroke();
  }
  for(const {c,cx,cy,w,h} of plates){
    const left=Math.round(cx-w/2),top=Math.round(cy-h/2);
    g.beginPath();
    if(g.roundRect)g.roundRect(left+.5,top+.5,w-1,h-1,4);
    else g.rect(left+.5,top+.5,w-1,h-1);
    g.fillStyle='#1f1914';g.fill();
    g.strokeStyle='#1a1109dc';g.lineWidth=3;g.stroke();
    g.strokeStyle='#ebc070';g.lineWidth=1;g.stroke();
    // Repeat the commander's colours at a fixed screen size. Cloth
    // standards are only a few pixels wide in the overview.
    g.beginPath();g.moveTo(left+4,top+4);g.lineTo(left+14,top+4);
    g.lineTo(left+13,top+11);g.lineTo(left+9,top+14);g.lineTo(left+5,top+11);g.closePath();
    g.fillStyle=house;g.fill();g.strokeStyle='#fce1ae';g.lineWidth=1.2;g.stroke();
    g.fillStyle='#fff2d2';g.fillText('#'+c.id,left+w/2+6,top+9,w-18);
    const hp=Math.max(0,Math.min(1,c.hp/c.maxHp));
    g.fillStyle='#52322a';g.fillRect(left+3,top+17,w-6,4);
    g.fillStyle=hp>.5?'#99e395':hp>.25?'#ffc15b':'#ff735d';
    g.fillRect(left+3,top+17,(w-6)*hp,4);
    if(c.mor!==undefined && c.mor<99){
      g.fillStyle='#363f4b';g.fillRect(left+3,top+24,w-6,2);
      g.fillStyle=c.mor<40?'#ffae67':'#acdaff';g.fillRect(left+3,top+24,(w-6)*c.mor/100,2);
    }
  }
  g.restore();
}

// Give each nearby commander a separate touch target. When they meet,
// drop the long captions and keep the crests in the same order as the feet.
type GeneralBadge={x:number;badgeX:number;badgeY:number;named:boolean};
export function spreadCrowns(badges:GeneralBadge[],width:number){
  if(badges.length<2)return;
  const ordered=badges.slice().sort((a,b)=>a.x-b.x);
  const labels=ordered.map(b=>b.named);
  const origins=ordered.map(b=>b.badgeY);
  for(let i=0;i<ordered.length;i++){
    const b=ordered[i];
    let side=0;
    for(let j=0;j<ordered.length;j++){
      if(j===i||Math.abs(origins[i]-origins[j])>=47)continue;
      const gap=Math.abs(b.x-ordered[j].x);
      if(gap<(labels[i]||labels[j]?138:56))b.named=false;
      if(gap<56&&!side)side=j<i?1:-1;
    }
    if(side){
      b.badgeX=Math.min(width-24,Math.max(24,b.x+29*side));
      b.badgeY=Math.max(24,origins[i]-21);
    }
    const y=b.badgeY;
    // Prefer the closest free row. At the top edge search down as well.
    for(let row=0;row<=i*2;row++){
      const test=y+(row%2? -1:1)*Math.ceil(row/2)*46;
      if(test<22&&side)continue;
      if(ordered.some((a,j)=>j<i&&Math.abs(a.badgeX-b.badgeX)<46&&Math.abs(a.badgeY-test)<44))continue;
      b.badgeY=test;
      break;
    }
  }
}
