// After a build, run node scripts/online-general-play.mjs. LIVE can be a deployed origin.
// Two independent touch profiles use the relay. No invitation appears in logs or screenshots.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.PORT||7727);
const out=process.env.OUT||'/tmp/room-general-'+port;
mkdirSync(out,{recursive:true});
const server=process.env.LIVE?null:await preview({build:{outDir:process.env.DIST||'dist'},preview:{port,strictPort:true},logLevel:'error'});
const url=(process.env.LIVE||'http://localhost:'+port)+'/multiplayer?view=2d';
const browser=await puppeteer.launch({acceptInsecureCerts:!!process.env.LIVE,
  executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--mute-audio','--disable-gpu','--disk-cache-size=4000000','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const errors=[];
const large='#minimap .mm-large';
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

// Touch the visible body after bringing the camera to the fight. No player,
// terrain, diplomacy, tick or network state is changed by the test harness.
async function touchLeader(page,owner){
  await page.evaluate(owner=>{
    const g=__hc.app.s.generals[owner];
    __hc.center(g.x-.5,g.y-.5,.48);
  },owner);
  await wait(300);
  const coords=await page.evaluate(owner=>{
    const {app:{s},project}=__hc, g=s.generals[owner];
    const [x,y]=project(g.x,g.y);
    if(!document.elementFromPoint(x,y-12)?.matches('.mh-map'))throw Error('Covered battlefield');
    return [x,y-12];
  },owner);
  await page.touchscreen.tap(...coords);
  await wait(180);
}
try{
  const [h,g]=await Promise.all([player(844,390,'Windward'),player(390,844,'Alder')]);
  await tap(h,'[data-room=host]');
  await g.$eval('#seat-code',(el,invite)=>{el.value=invite},await h.$eval('#invite',el=>el.value));
  await tap(g,'[data-room=join]');
  await g.waitForFunction(()=>document.querySelector('#waiting')?.textContent.includes('Joined'));
  await h.waitForFunction(()=>document.querySelectorAll('#room-list li').length===2);
  await readyRoom([h,g]);
  await tap(h,'[data-room=start]');
  const both=(fn,...args)=>Promise.all([h,g].map(p=>p.waitForFunction(fn,{timeout:90000},...args)));
  await both(()=>__hc.app.s?.tick>=2);
  // Guest advances to the outer edge of the host's starting line of sight.
  const tile=await g.evaluate(()=>{
    const {app:{s},sim}=__hc,target=s.generals[0],leader=s.generals[1];
    const troop=s.companies.find(c=>c.owner===1),host=s.companies.find(c=>c.owner===0);
    const options=[];
    for(let y=1;y<s.h-1;y++)for(let x=1;x<s.w-1;x++){
      const dx=x-Math.floor(target.x),dy=y-Math.floor(target.y),range=Math.hypot(dx,dy);
      if(range<3||range>3.85||s.terrain[y*s.w+x]>2||sim.bAtXY(s,x,y)||
         Math.hypot(host.x-x-.5,host.y-y-.5)<3||!sim.canReach(s,troop,x,y))continue;
      options.push({x,y,u:(x+.5)/s.w,v:(y+.5)/s.h,distance:Math.hypot(leader.x-x-.5,leader.y-y-.5)});
    }
    return options.sort((a,b)=>a.distance-b.distance)[0];
  });
  assert(tile,'Need a reachable approach');
  if(await g.$('.mm-restore:not([hidden])'))await tap(g,'.mm-restore');await tap(g,'.mm-expand');await tap(g,large,tile.u,tile.v);await tap(g,'.mm-general');
  await both(()=>__hc.app.s.generals[1].field?.kind==='move');
  console.log('Guest marching via battle map');
  await both(({x,y})=>Math.hypot(__hc.app.s.generals[1].x-x-.5,__hc.app.s.generals[1].y-y-.5)<.32,tile);
  await wait(400);
  await touchLeader(h,1);
  await h.waitForSelector('.mh-rival',{visible:true,timeout:3500});
  assert(await h.$eval('.mh-rival',el=>el.textContent.includes('Alder')&&el.textContent.includes('HP')));
  await shot(h,'host-inspect');
  await tap(g,'[data-match=close]');
  await touchLeader(g,0);
  await g.waitForSelector('.mh-rival',{visible:true,timeout:3500});
  await shot(g,'guest-inspect');
  await tap(g,'.mh-rival [data-match=close]');
  await tap(g,'[data-match=army]');
  await touchLeader(g,0);
  const accepted=(seat,enemy)=>{
    const s=__hc.app.s,t=s.generals[seat].field?.target;
    return t?.type==='general'&&t.id===enemy&&s.companies.some(c=>c.owner===seat&&c.order.tt==='general'&&c.order.id===enemy);
  };
  await both(accepted,1,0);
  console.log('Both clients confirmed guest direct focus on seat zero');
  await tap(h,'[data-match=focus-army]');
  await both(accepted,0,1);
  await both(()=>document.querySelector('[data-stat=cue]')?.textContent.includes('Target'));
  await shot(h,'host-focus');await shot(g,'guest-focus');
  console.log('Both clients confirmed host inspection button attack on guest');
  await both(()=>__hc.app.s.generals.some(g=>g.hp<g.maxHp));
  assert.deepEqual(errors,[]);
  console.log('Combat damage visible on both peers');
}catch(e){
  for(const b of browser.browserContexts())for(const p of await b.pages()){
    if(await p.$('.mh-map')){
      const state=await p.evaluate(()=>{const {s,onlineSeat}=__hc.app;
        return {onlineSeat,tick:s.tick,positions:s.generals.map(g=>[g.x,g.y,g.hp,g.field?.kind]),
          action:document.querySelector('.mh-orders')?.textContent?.trim().slice(0,100),
          notice:document.querySelector('.mh-toast')?.textContent?.slice(0,100)};});
      console.log(state);await shot(p,'failure-'+state.onlineSeat);
    }
  }
  throw e;
}finally{await browser.close();await server?.close()}
