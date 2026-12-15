import assert from 'node:assert/strict';
import sharp from 'sharp';
import { ABIL, CADENCE, DT } from '../src/sim/data';
import { battleState, newGame, useAbility, type BattleState, type Company } from '../src/sim/sim';
import { companyFrame, keys, wildlife } from '../src/world/company-frames';
import { formationAttack, formationBrace } from '../src/world/flat-companies';
import { launchFraction } from '../src/world/time';
import { drawPorterPose } from '../src/world/flat-motion';
import frames from '../src/world/pose-rects.json';

const idle:BattleState={phase:'idle',progress:0,started:0,impact:0,ready:0,cohesion:100,braced:false,supported:false};
for(const key of keys){
  const hit=CADENCE[key].windup*DT;
  const contact=hit*(launchFraction(key)??1);
  const attack:BattleState={...idle,phase:'windup',impact:hit,ready:CADENCE[key].cycle*DT,
    target:{id:2,kind:'company',owner:1,x:1,y:1}};
  const frame=(t:number,reduced=false,age=1)=>companyFrame(key,attack,4,0,0,age,t,reduced,false);
  assert.equal(frame(0),24);
  assert.equal(frame(contact*.62),28);
  assert.equal(frame(contact),34);
  assert.equal(frame(contact,false,.075),34);
  assert.equal(frame(contact,true,.075),16);
  assert.equal(frame(contact-.001),33);
  assert.equal(frame(contact+.101),35);
  // Sample 1,000 possible display phases at each speed, including the
  // phases in which a short release previously fell between frames.
  for(const fps of [30,60])for(const speed of [1,2,3]){
    const interval=speed/fps;
    for(let i=0;i<1000;i++){
      const start=interval*i/1000;
      const first=start+Math.ceil((contact-start)/interval)*interval;
      assert.equal(frame(first),34,key+' missed contact at '+speed+'× and '+fps+' fps');
    }
  }
  if(key==='siege'){
    for(let t=0;t<attack.ready;t+=.005){
      const crew=companyFrame('militia',attack,4,0,0,1,t,false,true);
      assert.equal(crew,frame(t),'crew and engine diverged at '+t);
    }
    assert.ok(frame(contact+.75)>=35 && frame(contact+.75)<=39);
  }
  for(let i=0;i<16;i++)assert.equal(companyFrame(key,idle,Math.PI*i/8,1,0,1,0,false,false),i);
  assert.equal(companyFrame(key,idle,0,0,0,.072,0,false,false),43);
  assert.equal(companyFrame(key,{...idle,braced:true},0,0,1,1,0,true,false),47);
}

// Volley has a point target and its own clock. An idle company and one
// finishing a previous attack must both draw and release with the first arrow.
{
  const s=newGame({seed:59,size:'small',difficulty:1,tutorial:false});
  const c:Company={id:s.nextId++,owner:0,type:'archers',x:4,y:4,hp:100,maxHp:100,
    order:{kind:'hold',tx:4,ty:4,k:-1},path:[],repath:0,fight:0};
  const start=s.time, release=start+ABIL.archers!.dur*launchFraction('archers')!;
  assert.equal(useAbility(s,c,1,4),'');
  assert.equal(battleState(s,c).phase,'idle');
  assert.ok(c.abT);
  const snapshot=JSON.stringify(c);
  const volley=(t:number,reduced=false,attack=battleState(s,c,t))=>
    companyFrame('archers',formationAttack(attack,c.abT),0,0,0,1,t,reduced,false);
  assert.equal(volley(start),24);
  assert.equal(volley(release-.001),33);
  assert.equal(volley(release),34);
  assert.equal(volley(release+.099),34);
  assert.equal(volley(release+.101),35);
  assert.equal(volley(release,true),16);
  const previous:BattleState={...idle,phase:'recovery',impact:start-.3,started:start-.9,ready:start+.7,
    target:{id:2,kind:'company',owner:1,x:7,y:4}};
  assert.equal(volley(release,false,previous),34);
  assert.equal(formationAttack(previous,c.abT).target?.x,1);
  assert.equal(formationAttack(previous,undefined),previous);
  assert.equal(formationBrace(c,release,0,false),0,'Volley must not raise a wall');
  assert.equal(JSON.stringify(c),snapshot,'rendering a Volley changed its schedule');

  // A manual Shield Wall works without a defensive post. The attack and
  // flinch clips still take precedence, then the figures settle back in line.
  const militia:Company={...c,id:s.nextId++,type:'militia',ab:undefined,abT:undefined,abOn:undefined};
  assert.equal(useAbility(s,militia),'');
  assert.equal(battleState(s,militia).braced,false);
  const end=start+ABIL.militia!.dur;
  const wall=(t:number,reduced=false,passive=0,attack=idle,age=1)=>
    companyFrame('militia',attack,0,0,formationBrace(militia,t,passive,reduced),age,t,reduced,false);
  assert.equal(wall(start,true),47);
  assert.equal(wall(start+.02),45);
  assert.equal(wall(start+.02,false,1),47);
  assert.equal(wall(start+.2),47);
  assert.equal(wall(start+.2,false,0,idle,.072),43);
  const melee:BattleState={...previous,phase:'strike',started:start,impact:start+.4};
  assert.equal(wall(melee.impact,false,0,melee),34);
  assert.equal(wall(end-.001),47);
  assert.ok(wall(end)>=16 && wall(end)<24);
  assert.equal(wall(end,true),16);
  assert.equal(wall(end,false,1,{...idle,braced:true}),47);
  assert.equal(militia.abOn,end);
}

// Exercise both paths without a browser or network. A missing atlas must
// still paint the carrier, with a visible load only on the outbound trip.
let strokes=0,rects=0,images=0;
const noop=()=>{};
const pen={beginPath:noop,moveTo:noop,lineTo:noop,stroke:()=>strokes++,
  fillRect:()=>rects++,drawImage:()=>images++} as unknown as CanvasRenderingContext2D;
drawPorterPose(pen,undefined,0);
assert.ok(strokes>0 && rects>0);
const emptyRects=rects;
rects=0;
drawPorterPose(pen,undefined,16);
assert.ok(rects>emptyRects);
assert.equal(images,0);
drawPorterPose(pen,{} as HTMLImageElement,16);
assert.equal(images,1);
console.log('Contact held across 36,000 speed and phase samples. Volley, Shield Wall, crew timing and porter fallback passed.');

let count=0;
async function check(name:string,group:(keyof typeof frames)[]){
  const {data,info}=await sharp('public/miniatures/'+name+'.webp').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.ok(info.width<=4096 && info.height<=4096);
  for(const key of group){
    const atlas=frames[key];
    assert.equal(atlas.length,key==='knights'?64:key==='porter'?56:name==='companies'?48:16);
    for(const [i,[x,y,w,h,dx,dy]] of atlas.entries()){
      count++;
      assert.ok(x>=0 && y>=0 && x+w<=info.width && y+h<=info.height,key+' outside the sheet');
      assert.ok(Number.isInteger(dx)&&Number.isInteger(dy),key+' unstable pivot');
      let opaque=0;
      for(let a=0;a<h;a++)for(let b=0;b<w;b++){
        const alpha=data[4*((y+a)*info.width+x+b)+3];
        if(!a||!b||a===h-1||b===w-1)assert.ok(alpha<20,key+' clipped frame '+i);
        else if(alpha>160)opaque++;
      }
      assert.ok(opaque>180,key+' empty frame '+i);
    }
  }
}
await check('companies',[...keys,'crew']);
await check('village-motion',['porter',...wildlife]);
console.log('All',count,'poses fit their cells. Contact, flinch, stride, brace and reduced motion passed.');
