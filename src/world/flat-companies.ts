import rects from './pose-rects.json';
import { poseSheet, drawPose } from './pose-atlas';
import { ABIL } from '../sim/data';
import type { BattleState, Company } from '../sim/sim';
import { design, variant, withStandard } from './kit';
import { companyFrame, scale, type Family, type FrameAttack } from './company-frames';
import { shadow } from './flat-motion';

type Pen=CanvasRenderingContext2D;
type Member={key:Family; x:number; y:number; scale:number; banner:boolean};
const ranks=new Map<string,Member[]>();

// Use the same formations and standard bearers as the 3D view. Cache their
// projection once, sorted so the front rank passes in front of the crew.
function rank(key:Family, v:number) {
  const id=key+v;
  const known=ranks.get(id);
  if(known)return known;
  const parts=design(key==='bandits'?'militia':key==='brigands'?'archers':key,v);
  const members=parts.flatMap((p,i)=>p.key==='flag1'?[]:[{
    key:key==='siege'?p.key as Family:key,x:.82*p.x+.57*p.z,y:.42*(.82*p.z-.57*p.x),
    scale:p.scale,banner:parts[i+1]?.key==='flag1',
  }]);
  members.sort((a,b)=>a.y-b.y);
  ranks.set(id,members);
  return members;
}

// The same flutter appears across every banner of a house. Cache only
// distant flags at 2x density, retaining the full moving cloth up close.
// Rows phase the fabric by under 0.1 px at 1x; columns follow march pace.
type FlagPage=HTMLCanvasElement[];
const flags=new Map<string,FlagPage>();
function pennon(g:Pen,x:number,y:number,colour:string,t:number,pace:number,small:boolean,award:0|1|2){
  const flap=Math.sin(t*5.8)*1.4;
  const paint=award?honorPennon:paintFlag;
  // Reuse the fabric shading whenever a 2× atlas covers the output.
  if(!small&&(!award||Math.abs(g.getTransform().a)>2)){paint(g,x,y,colour,flap,pace,award===2);return}
  const key=award?colour+award:colour;
  let page=flags.get(key);
  const w=award?56:32,h=award?60:48,cols=6,rows=17;
  const dx=w-4,dy=h-4;
  if(!page){
    if(flags.size>=8)flags.delete(flags.keys().next().value!);
    flags.set(key,page=[]);
  }
  const col=Math.round(pace*(cols-1)),row=Math.round((flap/1.4+1)*(rows-1)/2);
  // Complete one pace strip before sampling it. Modifying a shared
  // canvas between draws can trigger copies of its whole backing store.
  let strip=page[col];
  if(!strip){
    strip=page[col]=document.createElement('canvas');
    strip.width=w;strip.height=h*rows;
    const pen=strip.getContext('2d')!;
    pen.lineCap='round';
    for(let r=0;r<rows;r++){
      pen.setTransform(2,0,0,2,dx,r*h+dy);
      paint(pen,0,0,colour,1.4*(r/8-1),col/(cols-1),award===2);
    }
  }
  g.drawImage(strip,0,row*h,w,h,x-dx/2,y-dy/2,w/2,h/2);
}
function paintFlag(g:Pen,x:number,y:number,colour:string,flap:number,pace:number){
  const tip=y-16, fly=tip+flap;
  const end=x-10-pace*2;
  g.fillStyle='#352110';
  g.fillRect(x-.6,tip-1,1.2,17);
  g.beginPath();g.moveTo(x,tip);
  g.quadraticCurveTo(x-5,fly-2,end,fly);g.lineTo(end+2,fly+3);
  g.lineTo(end,fly+6);g.quadraticCurveTo(x-6,fly+4,x,tip+7);
  g.closePath();
  g.fillStyle=colour;g.fill();
  g.strokeStyle='#daac60';g.lineWidth=.62;g.stroke();
  g.save();g.clip();
  g.fillStyle='#19111958';
  g.beginPath();g.moveTo(x-1,tip);g.lineTo(x-5,fly+3);
  g.lineTo(end,fly);g.lineTo(x-4,fly+6);g.lineTo(x-1,tip+7);g.fill();
  g.restore();
  g.fillStyle='#f4d393';g.fillRect(x-5,tip+1.2,1.4,4);
}

// Match the cut and honours of the 3D standard. The gold chevron is
// joined by an ivory one for a victory beside the general.
function honorPennon(g:Pen,x:number,y:number,colour:string,flap:number,pace:number,beside:boolean) {
  g.save();
  g.translate(x,y-21);
  g.fillStyle='#392416';g.fillRect(-.78,-1,1.56,22);
  g.fillStyle='#ffe298';
  g.beginPath();g.moveTo(0,-3.3);g.lineTo(-1.25,-.8);g.lineTo(1.25,-.8);g.fill();
  g.scale(1.13+pace*.09,1.13);
  g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-8,-2,-17,flap);
  g.lineTo(-14,flap+5.3);g.lineTo(-17,flap+10.5);
  g.quadraticCurveTo(-9,8.5,0,10.5);g.closePath();
  g.fillStyle=colour;g.fill();
  g.strokeStyle='#170e08';g.lineWidth=2.7;g.stroke();
  g.strokeStyle='#ffdf90';g.lineWidth=1.1;g.stroke();
  g.clip();
  const chevron=(offset:number,ink:string)=>{
    g.beginPath();g.moveTo(-offset,-2);g.lineTo(-offset-3,4.6+flap*.4);g.lineTo(-offset,12);
    g.strokeStyle=ink;g.lineWidth=2.6;g.stroke();
  };
  chevron(beside?3:5.3,'#ffc454');
  if(beside)chevron(7.5,'#ffedbf');
  const pleat=g.createLinearGradient(0,0,-16,2+flap);
  pleat.addColorStop(0,'#160f2080');
  pleat.addColorStop(.26,'#fff6c61a');
  pleat.addColorStop(.5,'#100a1b8f');
  pleat.addColorStop(.79,'#fff3b42a');
  pleat.addColorStop(1,'#21152c61');
  g.fillStyle=pleat;g.fillRect(-18,-3,19,17);
  g.restore();
}

// The first arrow in battle-fx uses the Volley clock even when an ordinary
// attack is cooling down. Keep the simulation's attack and aim intact.
export function formationAttack(attack:BattleState, volley:Company['abT']):FrameAttack {
  return volley ? {started:volley.t-ABIL.archers!.dur,impact:volley.t,target:volley,braced:false} : attack;
}

// Shield Wall can be raised without a defensive post. Match the 3D brace
// transition while preserving any passive brace already in progress.
export function formationBrace(c:Company, time:number, passive:number, reduced:boolean) {
  if(c.type!=='militia' || c.abOn===undefined || time>=c.abOn)return passive;
  if(reduced)return 1;
  const elapsed=Math.max(0,time-(c.abOn-ABIL.militia!.dur));
  return Math.max(passive,1-Math.exp(-19*elapsed));
}

// A close-up pose has four source pixels per world pixel. Prefilter
// distant ranks once per frame of animation, without resampling adjacent
// atlas entries. The cache is bounded by the fixed pose set and expires
// with the decoded sheet. Every frame retains its original gait and pivot.
const distant=new WeakMap<HTMLImageElement,Map<number[],HTMLCanvasElement>>();
function drawDistant(g:Pen,src:HTMLImageElement,key:Family|'crew',frame:number,x:number,y:number){
  let page=distant.get(src);
  if(!page){page=new Map();distant.set(src,page)}
  const cell=rects[key][frame];
  const [sx,sy,w,h,dx,dy]=cell;
  let stamp=page.get(cell);
  if(!stamp){
    stamp=document.createElement('canvas');
    stamp.width=Math.ceil(w*.375);stamp.height=Math.ceil(h*.375);
    const pen=stamp.getContext('2d')!;
    pen.imageSmoothingQuality='high';
    pen.drawImage(src,sx,sy,w,h,0,0,stamp.width,stamp.height);
    page.set(cell,stamp);
  }
  g.drawImage(stamp,x+dx*.25,y+dy*.25,w*.25,h*.25);
}

export function drawFormation(g:Pen, seed:number, c:Company,
  v:{walk:number; moving:number; brace:number; face:number; hurt?:number},
  attack:BattleState, time:number, x:number, y:number, colour:string, reduced:boolean, detail:boolean, gap=Infinity, small=false, solo=false, inspected=false){
  const src=poseSheet('companies'), key=c.type;
  if(!src)return false;
  const variation=variant(seed,c.id,37);
  const honors=solo&&c.owner===0&&c.honors?.name?c.honors:undefined;
  const members=rank(key,honors?withStandard(variation):variation);
  const horse=key==='knights', siege=key==='siege';
  const spacing=siege?61:horse?79:scale[key];
  const pace=reduced ? 0 : v.moving;
  const now=reduced ? 0 : time;
  const volley=key==='archers'?c.abT:undefined;
  const action=formationAttack(attack,volley);
  const brace=formationBrace(c,time,v.brace,reduced);
  const aim=volley?volley.x-c.x:0;
  g.save();g.translate(x,y);g.scale(Math.abs(aim)>.03?Math.sign(aim):v.face,1);
  for(let j=0;j<members.length;j++){
    const m=members[j], crew=siege && m.key!=='siege';
    const delay=j*(c.owner<0 ? .79 : .39);
    const cycle=v.walk+delay;
    const age=time-(v.hurt ?? -10)-j*.032;
    let frame=companyFrame(m.key,action,cycle,pace,brace,age,time,reduced,crew);
    if(horse && frame<16 && (c.abOn??0)>time)frame+=48;
    const engine=m.key==='siege';
    const step=pace*Math.cos(2*cycle+(horse?.35:0));
    const lift=engine ? .22*step : 0;
    const breath=reduced||engine ? 0 : (1-pace)*.34*Math.sin(now*2.7+cycle);
    // Tighten adjacent ranks into files without stretching their sprites.
    const file=siege?0:Math.min(1,Math.max(0,(.65-gap)/.42));
    const mx=m.x*spacing*(1-.56*file), my=m.y*spacing+(j-(members.length-1)/2)*file*6;

    if(detail)shadow(g,mx+1,my+1,engine?37:horse?30:16,horse?9:6,.45);
    const ground=my-lift-breath;
    if(m.banner){
      const grip=ground-m.scale*spacing*(horse?.32:.22);
      const award=honors?honors.beside?2:1:0;
      pennon(g,mx+(award&&m.key==='militia'?5:-3),grip,colour,now+delay,pace,small,award);
    }
    if(inspected){
      // Light just the selected figures against foliage, leaving the terrain untouched.
      g.save();
      g.shadowBlur=4;
      g.shadowColor='#ffdf97';
      drawPose(g,src,crew?'crew':m.key,frame,mx,ground);
      g.shadowBlur=0;
      g.globalCompositeOperation='lighter';
      g.globalAlpha*=.24;
      drawPose(g,src,crew?'crew':m.key,frame,mx,ground);
      g.restore();
    }else if(small)drawDistant(g,src,crew?'crew':m.key,frame,mx,ground);
    else drawPose(g,src,crew?'crew':m.key,frame,mx,ground);
  }
  g.restore();
  return true;
}
