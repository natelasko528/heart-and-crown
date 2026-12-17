// Two fresh touch profiles. Use a different PORT for each simultaneous run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const visual=process.argv[2]==='visual',coop=!!process.env.COOP;
const port=+(process.env.PORT||(visual?7192:7193));
const out=process.env.OUT||'/tmp/play-'+port;
fs.mkdirSync(out,{recursive:true});
const server=await preview({preview:{port,strictPort:true},logLevel:'error'});
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--mute-audio','--disable-gpu','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const errors=[];
const size=(p,width,height)=>p.setViewport({width,height,isMobile:true,hasTouch:true,deviceScaleFactor:1});
const shot=async(p,name)=>{if(visual){await wait(80);await p.screenshot({path:out+'/'+name+'.png'})}};
async function player(w,h){
 const page=await (await browser.createBrowserContext()).newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)errors.push(new URL(r.url()).pathname)});
 await size(page,w,h);
 await page.evaluateOnNewDocument(()=>{window.RTCPeerConnection=undefined});
 await page.goto('http://localhost:'+port+'/multiplayer?view=2d',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#seat-name',{visible:true});
 await page.waitForSelector('#boot',{hidden:true});
 return page;
}
async function tap(p,key){
 const sel=key.startsWith('.')?key:key.startsWith('@')?'[data-room="'+key.slice(1)+'"]':'[data-match="'+key+'"]';
 const el=await p.waitForSelector(sel,{visible:true,timeout:25000});
 const pt=await el.evaluate(b=>{
   b.scrollIntoView({block:'center',behavior:'instant'});
   const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
   return {x,y,hit:!b.disabled&&b.contains(document.elementFromPoint(x,y))};
 });
 assert(pt.hit,'covered or disabled '+sel);
 await p.touchscreen.tap(pt.x,pt.y);await wait(145);
}
const close='.mh-heading [data-match="close"]',realms='.mh-dock [data-match="scores"]';
try{
 const [h,g]=await Promise.all([player(844,390),player(390,844)]);
 await shot(g,'entry');await h.type('#seat-name','Windward');
 await tap(h,'@host');
 if(coop)await tap(h,'@coop');
 const code=await h.$eval('#invite',el=>el.value);
 await g.type('#seat-name','Alder');
 await g.$eval('#seat-code',(el,code)=>{el.value=code},code);
 await tap(g,'@join');
 await g.waitForFunction(()=>document.querySelector('#waiting')?.textContent.includes('Joined'));
 await shot(g,'guest');await tap(h,'@start');
 const all=fn=>Promise.all([h,g].map(p=>p.waitForFunction(fn)));
 await all(()=>__hc.app.s?.tick>=1);
 console.log('Joined',coop?'co-op':'versus',await g.evaluate(()=>__hc.app.s.kingdoms.length),'realms');
 await tap(g,'recruit');await tap(g,'train:militia');await tap(g,close);
 await g.waitForSelector('.mh-dock [data-match="recruit"]',{visible:true});await tap(g,'quests');await g.waitForSelector('.mh-quests',{visible:true,timeout:4200});await shot(g,'quest');await tap(g,'quest-task');await g.waitForSelector('.mh-build,.mh-recruit,.mh-study');await tap(g,close);
 if(visual){await tap(h,'quests');await shot(h,'quest-land');await tap(h,close)}
 await tap(g,'ledger');await shot(g,'economy');await tap(g,'exchange');await shot(g,'market');await tap(g,close);
 await g.waitForSelector('.mh-ledger');await tap(g,close);
 await tap(g,'fleet');await shot(g,'fleet');await tap(g,close);
 await tap(h,realms);await tap(g,realms);
 await shot(h,'land');await shot(g,'portrait');
 await tap(g,'prestige');await g.waitForSelector('.mh-rules',{visible:true});await shot(g,'rules');await tap(g,'prestige');
 if(visual){await size(h,1320,820);await shot(h,'desktop');await size(h,844,390)}
 await tap(h,'treaty:1');await tap(g,'treaty:0');
 if(!coop){
   await tap(h,'ally');await g.waitForSelector('[data-match=\"decline:1\"]');await shot(g,'alliance');await tap(g,'decline:1');await tap(h,'ally');await tap(g,'accept:2');
 }
 await all(()=>!__hc.app.s.war[0][1]);
 await h.waitForSelector('[data-cargo=give]');await shot(g,'terms');
 await tap(h,'trade');await g.waitForSelector('[data-match^="accept:"]');
 await shot(g,'offer');await g.tap('[data-match^="accept:"]');
 await all(()=>!!__hc.app.s.treaties?.pairs[0]?.route);
 console.log('Consent and route confirmed');
 await Promise.all([h,g].map(p=>p.waitForSelector('[data-match^="cancel:"]',{visible:true})));
 await shot(h,'route');await shot(g,'deal');
 await tap(g,'gift');
 await all(()=>__hc.app.s.treaties.pairs[0].receipt.includes('gold'));
 await tap(h,'trace');await h.waitForSelector('.mh-tracking',{visible:true});await shot(h,'road');await wait(330);await shot(h,'tracking');await tap(h,'unfollow');await h.waitForSelector('.mh-tracking',{hidden:true});
 await g.tap('[data-match^="cancel:"]');
 await all(()=>!__hc.app.s.treaties.pairs[0].route);
  await g.waitForSelector("[data-cargo=give]",{visible:true});
 await tap(g,'.mh-partner [data-match="scores"]');
 await tap(g,'ping:0');await all(()=>!!__hc.app.s.signals?.[1]);
 await tap(g,close);
 await tap(h,realms);await h.waitForSelector('.mh-call',{visible:true});await shot(h,'call');
 await tap(h,'follow-call:1');await tap(h,realms);await tap(h,'mark:defend');
 await shot(h,'signal');await h.touchscreen.tap(450,201);
 await all(()=>!!__hc.app.s.signals?.[0]);
 await tap(g,realms);await g.waitForSelector('.mh-call',{visible:true});await shot(g,'response');
 await tap(g,'follow-call:0');console.log('Map signals delivered and followed');
 await g.waitForSelector('.mh-pin',{visible:true});await shot(g,'pin');
 assert(await g.$eval('.mh-pin',e=>{
  const r=e.getBoundingClientRect();
  return Math.abs(r.x+r.width/2-innerWidth/2)<130&&Math.abs(r.bottom-innerHeight/2)<150;
 }),'Signal near camera center');
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).length>=2);
 await tap(g,'army');await tap(g,'quests');await shot(g,'quest-orders');
 assert(await g.$eval('[data-match="quest-task"]',el=>!!el.textContent&&el.offsetWidth>0));
 await tap(g,close);
 assert.equal(await g.$eval('[data-match="group"]',b=>b.textContent),'Group');
 await tap(g,'group');
 await tap(g,'none');assert(await g.$eval('[data-match="lead"]',b=>b.disabled));
 await tap(g,'all');await shot(g,'whole');await tap(g,'.mh-roster button');await shot(g,'group');
 assert.equal(await g.$$eval('.mh-roster [aria-pressed=true]',xs=>xs.length),1);
 if(visual){
  await size(g,844,390);await shot(g,'group-land');
  await size(g,1320,820);await shot(g,'group-desktop');await size(g,390,844);
 }
 await tap(g,'lead:guard');await shot(g,'guard');
 await g.touchscreen.tap(195,388);
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='guard');
 await tap(g,'group');await tap(g,'lead:patrol');
 await g.touchscreen.tap(195,388);await g.waitForSelector('.mh-post',{visible:true});await shot(g,'patrol');await g.touchscreen.tap(252,388);
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='patrol');
 await tap(g,'group');await tap(g,'lead');assert.equal(await g.evaluate(()=>__hc.app.sel.length),1);
 await tap(g,'hold');
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='hold');
 await tap(g,'army');await tap(g,'group');await tap(g,'lead:guard');await shot(g,'guard-both');
 await g.touchscreen.tap(195,388);
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1&&c.order.kind==='guard').length===2);
 await tap(g,'hold');
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1&&c.order.kind==='hold').length===2);
 console.log('Group cleared, restored and ordered');
 await tap(h,'general');await shot(h,'general');await tap(h,'rally');
 await all(()=>__hc.app.s.generals[0].rallyUntil>0);
 if(process.env.INTERRUPT){
  // Drop only room traffic in the guest. The UI, assets and host stay live.
  await g.evaluate(()=>{
   const fetch=window.fetch;
   window.fetch=(resource,options)=>String(resource).includes('/api/room')?
    Promise.reject(new TypeError('Offline')):fetch(resource,options);
   window.restoreRoom=()=>window.fetch=fetch;
  });
  await all(()=>document.querySelector('.mh-toast')?.textContent.includes('Reconnecting'));
  const stopped=await h.evaluate(()=>__hc.app.s.tick);
  await shot(g,'offline');
  await tap(h,'.mh-orders [data-match="close"]');
  await tap(h,'army');await tap(h,'recall');
  assert(await h.evaluate(()=>__hc.app.s.companies.find(c=>c.owner===0).order.kind!=='recall'));
  await wait(500);
  assert.equal(await h.evaluate(()=>__hc.app.s.tick),stopped);
  await g.evaluate(()=>window.restoreRoom());
  await Promise.all([g,h].map(p=>p.waitForFunction(t=>__hc.app.s.tick>t+8,{},stopped)));
  console.log('Relay interruption paused and recovered');
 }
 assert.deepEqual(errors,[]);
 console.log('Aid, cancellation, ping and rally synced. No page errors.',out);
}finally{await browser.close();await server.close()}
