// After a build, run node scripts/pocket-room.mjs. LIVE can be a deployed origin.
// Two independent touch profiles use the relay. No invitation appears in logs or screenshots.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.PORT||7384);
const out=process.env.OUT||'/tmp/pocket-room-'+port;
mkdirSync(out,{recursive:true});
const server=process.env.LIVE?null:await preview({build:{outDir:process.env.DIST},preview:{port,strictPort:true},logLevel:'error'});
const url=(process.env.LIVE||'http://localhost:'+port)+'/multiplayer?view=2d';
const browser=await puppeteer.launch({acceptInsecureCerts:!!process.env.LIVE,
  executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--mute-audio','--disable-gpu','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const errors=[];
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
  async function inspect(which){
    await wait(330);
    const details=await g.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const bad=[];
      const els=document.querySelectorAll('.mh-top button,.mh-bottom button,.mh-quest-button,#minimap button');
      for(const b of els){
        const r=b.getBoundingClientRect();
        if(!r.width||!r.height||getComputedStyle(b).visibility==='hidden')continue;
        const blocked=[[.5,.5],[.2,.2],[.8,.8]].some(([x,y])=>!b.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height*y)));
        if(blocked||r.width<43.99||r.height<43.99||r.right>innerWidth+.1||r.bottom>innerHeight+.1||r.left<0||r.top<0)bad.push([b.dataset.match||b.className,r.width,r.height,r.left,r.top,blocked]);
      }
      return [innerWidth,rect('.mh-top').height,rect('.mh-bottom').height,rect('#minimap').top,bad];
    });
    console.log(which,...details);
    assert.deepEqual(details.at(-1),[],which+" controls "+details[0]);
    await shot(g,which+details[0]);
  }
  for(const [width,height] of [[390,844],[320,568],[568,320],[844,390],[360,740]]){
    await g.setViewport({...g.viewport(),width,height});await wait(310);
    await inspect('idle');
    if(height<360){
      await tap(g,'.mm-restore');
      await g.waitForSelector('.mm-dial',{visible:true});
      await tap(g,'.mm-fold');
      await g.waitForSelector('.mm-restore',{visible:true});
    }
    await tap(g,'[data-match=army]');await inspect('army');await tap(g,'[data-match=ledger]');
    await tap(g,'.mh-heading [data-match=close]');assert(await g.$eval('[data-match=fold]',e=>e.ariaExpanded==='true'));
    await tap(g,'[data-match=fold]');await inspect('folded');
    await tap(g,'.mh-orders [data-match=close]');await tap(g,'[data-match=general]');await inspect('general');
    await tap(g,'[data-match=fold]');await tap(g,'[data-match=fold]');await tap(g,'.mh-orders [data-match=close]');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close()}
