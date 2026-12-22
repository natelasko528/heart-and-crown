// After a build, run node scripts/minimap-room.mjs. LIVE can be a deployed origin.
// Two independent touch profiles use the relay. No invitation appears in logs or screenshots.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.PORT||7384);
const out=process.env.OUT||'/tmp/minimap-room-'+port;
mkdirSync(out,{recursive:true});
const server=process.env.LIVE?null:await preview({preview:{port,strictPort:true},logLevel:'error'});
const url=(process.env.LIVE||'http://localhost:'+port)+'/multiplayer?view=2d';
const browser=await puppeteer.launch({acceptInsecureCerts:!!process.env.LIVE,
  executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--mute-audio','--disable-gpu','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const errors=[];
const dial='#minimap .mm-dial',large='#minimap .mm-large';
const shot=(p,name)=>p.screenshot({path:out+'/'+name+'.png'});

async function player(width,height,name){
  const p=await (await browser.createBrowserContext()).newPage();
  p.setDefaultTimeout(60000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push(new URL(r.url()).pathname)});
  await p.setViewport({width,height,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await p.evaluateOnNewDocument(()=>{window.RTCPeerConnection=undefined});
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#seat-name',{visible:true});
  await p.waitForSelector('#boot',{hidden:true});
  await p.type('#seat-name',name);
  return p;
}
async function point(p,selector,u=.5,v=.5){
  const el=await p.waitForSelector(selector,{visible:true});
  const pt=await el.evaluate((b,u,v)=>{
    const r=b.getBoundingClientRect();
    const x=r.x+b.clientLeft+u*b.clientWidth,y=r.y+b.clientTop+v*b.clientHeight;
    return {x,y,hit:!b.disabled&&b.contains(document.elementFromPoint(x,y))};
  },u,v);
  assert(pt.hit,'Blocked or disabled '+selector);
  return [pt.x,pt.y];
}
async function tap(p,selector,u,v){
  await p.touchscreen.tap(...await point(p,selector,u,v));
  await wait(160);
}
const camera=p=>p.evaluate(()=>[__hc.app.cam.x,__hc.app.cam.y]);
const orders=p=>p.evaluate(()=>{
  const {s,sel}=__hc.app,g=s.generals[1];
  return {sel,leader:g.order,target:g.field,companies:s.companies.filter(c=>c.owner===1).map(c=>[c.id,c.order])};
});
try{
  const [h,g]=await Promise.all([player(844,390,'Windward'),player(390,844,'Alder')]);
  await tap(h,'[data-room=host]');
  await tap(h,'[data-room=coop]');
  await g.$eval('#seat-code',(el,invite)=>{el.value=invite},await h.$eval('#invite',el=>el.value));
  await tap(g,'[data-room=join]');
  await g.waitForFunction(()=>document.querySelector('#waiting')?.textContent.includes('Joined'));
  await h.waitForFunction(()=>document.querySelectorAll('#room-list li').length===2);
  await readyRoom([h,g]);
  await tap(h,'[data-room=start]');
  const both=(fn,...args)=>Promise.all([h,g].map(p=>p.waitForFunction(fn,{},...args)));
  await both(()=>__hc.app.s?.tick>=2);
  // Phones start with the chart folded into its button.
  for(const p of [h,g])if(await p.$('#minimap .mm-restore:not([hidden])'))await tap(p,'#minimap .mm-restore');
  await Promise.all([point(h,dial),point(g,dial)]);
  await Promise.all([shot(h,'host-landscape'),shot(g,'guest-portrait')]);
  const hostCamera=await camera(h),start=await camera(g);
  const idle=await orders(g);
  await tap(g,dial,.48,.51);
  const tapped=await camera(g);
  assert.notDeepEqual(tapped,start);
  assert.deepEqual(await orders(g),idle);
  await tap(g,'[data-match=army]');
  const selected=await orders(g);
  assert(selected.sel.length);
  const mixed=()=>g.$eval('[data-stat=squad]',el=>el.textContent.includes('General'));
  assert(await mixed());
  await shot(g,'guest-selection');
  const beforeDrag=await camera(g);
  await g.touchscreen.touchStart(...await point(g,dial,.48,.51));
  for(let i=1;i<=5;i++)await g.touchscreen.touchMove(...await point(g,dial,.48+.045*i,.51-.035*i));
  const dragging=await camera(g);
  await g.touchscreen.touchEnd();await wait(160);
  assert.notDeepEqual(dragging,tapped,'A drag should move the camera before release');
  assert.notDeepEqual(await camera(g),beforeDrag);
  assert.deepEqual(await orders(g),selected);
  assert(await mixed());
  assert.deepEqual(await camera(h),hostCamera);
  console.log('Guest tap and drag moved only the local camera and preserved army selection and orders.');

  const tile=await g.evaluate(()=>{
    const {app:{s},sim}=__hc,g=s.generals[1],c=s.companies.find(c=>c.owner===1);
    const sight=new Uint8Array(s.w*s.h);
    sim.reveal(s,sight,1);
    for(let y=1;y<s.h-1;y++)for(let x=1;x<s.w-1;x++){
      const i=y*s.w+x,d=Math.hypot(x+.5-g.x,y+.5-g.y);
      if(!sight[i]||d<3||d>5||Math.hypot(x+.5-c.x,y+.5-c.y)<3||s.terrain[i]>1)continue;
      if(sim.bAtXY(s,x,y)||s.camps?.some(p=>p.x===x&&p.y===y)||!sim.canReach(s,c,x,y))continue;
      return {x,y,u:(x+.5)/s.w,v:(y+.5)/s.h};
    }
  });
  assert(tile,'Need a visible, reachable march destination');
  await tap(g,'#minimap .mm-expand');
  await tap(g,large,tile.u,tile.v);
  assert.deepEqual(await orders(g),selected,'Picking a pin must not issue commands');
  await shot(g,'guest-expanded');
  await tap(g,'#minimap .mm-send');
  await both(({x,y})=>{
    const s=__hc.app.s,q=s.generals[1].field;
    return q?.kind==='move'&&q.x===x&&q.y===y&&s.companies.some(c=>
      c.owner===1&&c.order.kind==='move'&&c.order.tx===x&&c.order.ty===y);
  },tile);
  await g.waitForSelector(large,{hidden:true});
  await point(g,dial);
  await shot(g,'guest-marching');
  assert.deepEqual(errors,[]);
  console.log('Both clients confirmed the selected general and company moved to the chosen tile. Expanded map closed.');
}finally{await browser.close();await server?.close()}
