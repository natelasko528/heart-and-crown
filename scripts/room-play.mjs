// Two fresh touch profiles. Use a different PORT for each simultaneous run.
import {readyRoom} from './ready-room.mjs';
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
 await shot(g,'guest');await readyRoom([h,g]);
  await tap(h,'@start');
 const all=fn=>Promise.all([h,g].map(p=>p.waitForFunction(fn)));
 await all(()=>__hc.app.s?.tick>=1);
 console.log('Joined',coop?'co-op':'versus',await g.evaluate(()=>__hc.app.s.kingdoms.length),'realms');
 if(process.env.ARMY){
   await tap(g,'army');
   const mixed=()=>g.$eval('[data-stat="squad"]',label=>label.textContent.includes('General'));
   assert(await mixed());
   await tap(g,'group');await tap(g,'none');await tap(g,'all');
   const included=()=>g.$eval('[data-match="with-general"]',b=>b.getAttribute('aria-pressed'));
   assert.equal(await included(),'true');
   await tap(g,'with-general');assert.equal(await included(),'false');
   await tap(g,'lead');assert.equal(await mixed(),false);
   await tap(g,'group');await tap(g,'all');await shot(g,'mixed-group');
   await tap(g,'lead');assert(await mixed());await shot(g,'mixed-field');
   const target=await g.evaluate(()=>{
     const {app:{s},project,sim}=__hc,g=s.generals[1],c=s.companies.find(c=>c.owner===1);
     for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){
       const [u,v]=project(x+.5,y+.5),d=Math.hypot(g.x-x-.5,g.y-y-.5);
       if(u<30||u>360||v<185||v>605||s.terrain[y*s.w+x]>1||d<2.8||d>5||sim.bAtXY(s,x,y)||!sim.canReach(s,c,x,y))continue;
       return [u,v];
     }
   });
   assert(target);
   await g.touchscreen.tap(...target);
   await all(()=>__hc.app.s.generals[1].field?.kind==='move'&&
     __hc.app.s.companies.some(c=>c.owner===1&&c.order.kind==='move'));
   await tap(g,'hold');
   await all(()=>!__hc.app.s.generals[1].field&&__hc.app.s.generals[1].order==='hold'&&
     __hc.app.s.companies.some(c=>c.owner===1&&c.order.kind==='hold'));
   console.log('Guest Army, Group All, manual toggles, synchronized march and hold passed');
   await g.waitForSelector('.mh-dock [data-match="recruit"]',{visible:true,timeout:10000});
 }
 await tap(g,'recruit');await tap(g,'train:militia');await tap(g,close);
 if(!process.env.FOCUS){
   await g.waitForSelector('.mh-dock [data-match="recruit"]',{visible:true});await tap(g,'quests');await g.waitForSelector('.mh-quests',{visible:true,timeout:4200});await shot(g,'quest');await tap(g,'quest-task');await g.waitForSelector('.mh-build,.mh-recruit,.mh-study');await tap(g,close);
   if(visual){await tap(h,'quests');await shot(h,'quest-land');await tap(h,close)}
   await tap(g,'ledger');await shot(g,'economy');await tap(g,'exchange');await shot(g,'market');await tap(g,close);
   await g.waitForSelector('.mh-ledger');await tap(g,close);
   await tap(g,'fleet');await shot(g,'fleet');await tap(g,close);
 }
 await tap(h,realms);await tap(g,realms);
 await shot(h,'land');await shot(g,'portrait');
 if(!coop)assert.match(await g.$eval('[data-stat="status0"]',el=>el.textContent),/^At war/);
 if(coop&&process.env.FOCUS){
   await size(g,320,568);await wait(320);await shot(g,'realms-small');
   assert(await g.$eval('.mh-scores .mh-scroll',el=>el.scrollHeight<=el.clientHeight+2),'Small co-op standings fit');
   await size(g,390,844);await wait(250);
   await size(h,1320,820);await h.click('[data-match="prestige"]');
   await h.waitForSelector('.mh-rules',{visible:true});
   await h.click('[data-match="prestige"]');await h.waitForSelector('.mh-rules',{hidden:true});
   await size(h,844,390);
 }
 await tap(g,'prestige');await g.waitForSelector('.mh-rules',{visible:true});await shot(g,'rules');await tap(g,'prestige');
 if(visual){await size(h,1320,820);await shot(h,'desktop');await size(h,844,390)}
 if(process.env.FOCUS){
   await tap(g,close);await tap(h,close);
 }else{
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
   if(!coop){
     assert.match(await g.$eval('[data-stat="status0"]',el=>el.textContent),/^Ally for [0-9]+:[0-9]{2}/);
     await shot(g,'truce');
   }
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
 }
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).length>=2);
 await shot(g,'field');
 await tap(g,'squads');
 assert.equal(await g.$$eval('.mh-roster [aria-pressed=true]',xs=>xs.length),2);
 await tap(g,close);assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[]);
 await g.keyboard.press('g');await g.waitForSelector('.mh-group',{visible:true});
 await tap(g,close);assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[]);
 console.log('Direct map Squads button and G opened the roster and canceled without changing selection');
 await tap(g,'army');await tap(g,'quests');await shot(g,'quest-orders');
 assert(await g.$eval('[data-match="quest-task"]',el=>!!el.textContent&&el.offsetWidth>0));
 await tap(g,close);
 assert.equal(await g.$eval('[data-match="group"]',b=>b.textContent),'Group');
 await tap(g,'group');
 await tap(g,'none');assert(await g.$eval('[data-match="lead"]',b=>b.disabled));
 assert.equal(await g.$eval(close,el=>el.textContent),'Cancel');
 await tap(g,close);assert.equal(await g.evaluate(()=>__hc.app.sel.length),2);
 await tap(g,'group');await tap(g,'none');
 await tap(g,'all');await shot(g,'whole');await tap(g,'.mh-roster button');await shot(g,'group');
 assert.equal(await g.$$eval('.mh-roster [aria-pressed=true]',xs=>xs.length),1);
 const slot=action=>'.mh-squads [data-squad="'+action+'"]';
 const saved=()=>g.$eval('[data-squad="pick:1"] small',el=>el.textContent);
 const expected=await g.$eval('.mh-roster [aria-pressed=true]',el=>Number(el.dataset.match.split(':')[1]));
 await tap(g,slot('pick:1'));assert.equal(await saved(),'Select 1');
 await tap(g,slot('edit'));
 const input='.mh-squads input';
 await tap(g,input);
 await g.keyboard.press('Home');await g.keyboard.down('Shift');await g.keyboard.press('End');await g.keyboard.up('Shift');
 await g.keyboard.type('River 1',{delay:65});
 await wait(310);
 assert.equal(await g.$eval(input,el=>document.activeElement===el && el.value),'River 1');
 await g.keyboard.press('Enter');
 assert.match(await g.$eval(slot('pick:1'),el=>el.textContent),/River 1/);
 await tap(g,'all');await tap(g,slot('save:1'));await shot(g,'replace');
 await tap(g,slot('cancel'));assert.equal(await saved(),'Select 1');
 await tap(g,slot('save:1'));await tap(g,slot('confirm:1'));assert.equal(await saved(),'Select 2');
 await tap(g,slot('undo'));assert.equal(await saved(),'Select 1');
 assert.equal(await g.$eval(slot('undo'),b=>b.textContent),'Change undone');
 await shot(g,'squad-edit');await tap(g,slot('edit'));await shot(g,'squads');
 if(visual){
  await size(g,320,568);await shot(g,'squads-small');
  await size(g,844,390);await shot(g,'group-land');
  await size(g,1320,820);await shot(g,'group-desktop');await size(g,390,844);
 }
 await tap(g,slot('pick:1'));assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
 assert.equal(await g.$eval('[data-stat="squad"]',el=>el.textContent),'River 1');
 await shot(g,'recalled');
 await g.keyboard.down('Shift');await g.keyboard.press('2');await g.keyboard.up('Shift');
 await tap(g,'.mh-orders [data-match="close"]');
 await g.keyboard.press('2');await g.keyboard.press('2');
 assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
 await tap(g,'group');
 console.log('Named squad saved, edited, restored and recalled by tap and key');
 await tap(g,'lead:guard');await shot(g,'guard');
 await g.touchscreen.tap(195,388);
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='guard');
 await tap(g,'group');await tap(g,'lead:patrol');
 await g.touchscreen.tap(195,388);await g.waitForSelector('.mh-post',{visible:true});await shot(g,'patrol');
 if(coop&&process.env.FOCUS){
   await tap(g,'signal');await tap(g,'.mh-orders [data-match="close"]');
   await tap(g,'signal');await shot(g,'signal-field');await g.touchscreen.tap(195,388);
   await all(()=>__hc.app.s.signals?.[1]?.call==='defend');
   assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
   assert(await g.$eval('.mh-post',el=>!el.hidden));
   await shot(g,'signal-resume');
   await tap(g,'chart');
   await g.waitForSelector('.mh-chart canvas',{visible:true});
   assert.match(await g.$eval('.mh-chart-list button',b=>b.textContent),/Guarding|Bracing|Braced/);
   await tap(g,'view-unit:'+expected);
   assert(await g.$eval('.mh-post',el=>!el.hidden));
   assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
   console.log('Shared a field signal with the ally, squad and patrol start retained');
 }
 await g.touchscreen.tap(252,388);
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='patrol');
 if(process.env.FOCUS){
   await tap(g,'chart');
   assert.match(await g.$eval('.mh-chart-list button',b=>b.textContent),/Patrolling/);
   await tap(g,close);
 }
 const route=await g.evaluate(id=>{
   const p=__hc.app.s.companies.find(c=>c.id===id).order;
   return [[p.tx,p.ty],[p.px,p.py]];
 },expected);
 await tap(g,'group');await tap(g,'lead');assert.equal(await g.evaluate(()=>__hc.app.sel.length),1);
 await tap(g,'hold');
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='hold');
 await tap(g,'army');await tap(g,'guard');
 assert(await g.$eval('[data-match="guard"]',b=>b.getAttribute('aria-pressed')==='true'));
 assert.match(await g.$eval('[data-stat="squad"]',el=>el.textContent),/Spearmen/);
 await shot(g,'guard-both');
 await g.touchscreen.tap(195,388);
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1&&c.order.kind==='guard'&&c.stance===1).length===2);
 await tap(g,'hold');
 await all(()=>__hc.app.s.companies.filter(c=>c.owner===1&&c.order.kind==='hold').length===2);
 console.log('Group cleared, restored and ordered');
 if(process.env.FOCUS){
  await tap(g,'army');
  const both=await g.evaluate(()=>__hc.app.sel);
  await g.keyboard.down('Shift');await g.keyboard.press('3');await g.keyboard.up('Shift');
  await tap(g,'slot:1');
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  await tap(g,'slot:3');
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),both);
  await tap(g,'guard');
  const seen=[];
  for(let i=0;i<2;i++){
   await tap(g,'locate');
   const info=await g.evaluate(()=>({
    label:document.querySelector('.mh-toast').textContent,
    guard:document.querySelector('[data-match=guard]').getAttribute('aria-pressed'),
    ids:__hc.app.sel,
    held:__hc.app.s.companies.filter(c=>c.owner===1).every(c=>c.order.kind==='hold')
   }));
   assert.deepEqual(info.ids,both);assert.equal(info.guard,'true');assert(info.held);
   seen.push(Number(info.label.match(/#(\d+)/)?.[1]));
  }
  assert.deepEqual(new Set(seen),new Set(both));
  console.log('Switched squads and found each company. Guard mode, group and existing orders retained');
  if(visual)for(const [w,h] of [[320,568],[844,390],[390,844]]){
   await size(g,w,h);await wait(260);
   await tap(g,'slot:3');await tap(g,'guard');
   await shot(g,'field-'+w);
   if(w===320){
     const initial=await g.$eval('.mh-fieldslots',b=>b.getBoundingClientRect().top);
     await tap(g,'fold');await shot(g,'compact');
     assert((await g.$eval('.mh-fieldslots',b=>b.getBoundingClientRect().top))>=initial+90);
     assert.deepEqual(await g.evaluate(()=>__hc.app.sel),both);
     await tap(g,'fold');
     assert.equal(await g.$eval('[data-match=guard]',b=>b.getAttribute('aria-pressed')),'true');
   }
   await tap(g,'chart');await shot(g,'chart-'+w);
   const target=await g.$eval('.mh-chart-list button',b=>b.dataset.match);
   assert.equal(await g.$$eval('.mh-chart-list button',bs=>bs.length),2);
   await tap(g,target);
   assert.deepEqual(await g.evaluate(()=>__hc.app.sel),both);
   assert.equal(await g.$eval('[data-match=guard]',b=>b.getAttribute('aria-pressed')),'true');
   await tap(g,'slot:3');await tap(g,'guard');
   const geometry=await g.evaluate(()=>{
    const rect=sel=>document.querySelector(sel).getBoundingClientRect();
    const occupied=Array.from(document.querySelectorAll('.mh-fieldslots button:not([hidden]), .mh-orders .mh-dock button'),b=>b.getBoundingClientRect());
    const top=rect('[data-match=quests]').bottom,end=rect('.mh-fieldslots').top;
    return {targets:occupied.every(r=>r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth),
      cue:rect('[data-stat=cue]').height,
      framed:__hc.app.s.companies.filter(c=>c.owner===1).every(c=>{
       const [x,y]=__hc.project(c.x,c.y);
       return x>0&&x<innerWidth&&y>top&&y<end;
      })};
   });
   console.log(w+'px HUD',geometry);
   assert(geometry.targets && geometry.cue<23 && geometry.framed,w+'px '+JSON.stringify(geometry));
  }
  await tap(g,'.mh-orders [data-match="close"]');
 }
 if(process.env.FOCUS){
  await size(g,1320,820);await wait(450);
  const marker=await g.evaluate(()=>{
    const {s}=__hc.app, hero=s.generals[1];
    const distance=c=>Math.hypot(hero.x-c.x,hero.y-c.y);
    const c=s.companies.filter(c=>c.owner===1).sort((a,b)=>distance(b)-distance(a))[0];
    return {id:c.id,xy:__hc.project(c.x,c.y)};
  });
  await g.mouse.click(...marker.xy);
  await g.waitForFunction(id=>__hc.app.sel.length===1&&__hc.app.sel[0]===id,{timeout:5000},marker.id);
  await g.click('[data-match="group"]');
  await g.waitForSelector('.mh-group',{visible:true});
  await g.click(slot('pick:1'));
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  await g.click('[data-match="guard"]');
  await g.click('.mh-top [data-match="scores"]');
  await g.click('[data-match="jump:'+(coop?2:0)+'"]');
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  assert(await g.$eval('[data-match="guard"]',b=>b.getAttribute('aria-pressed')==='true'));
  assert(await g.evaluate(()=>__hc.app.s.companies.filter(c=>c.owner===1).every(c=>c.order.kind==='hold')));
  console.log('Finding a hostile keep preserved selection, Guard mode and standing orders');
  await g.waitForFunction(()=>document.querySelector('[data-match=locate] small')?.textContent==='1 offscreen',{timeout:6000});
  await shot(g,'distant');
  await tap(g,'locate');
  await g.waitForFunction(()=>!document.querySelector('[data-match=locate] small')?.textContent);
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  assert(await g.$eval('[data-match="guard"]',b=>b.getAttribute('aria-pressed')==='true'));
  console.log('Offscreen warning and camera return left Guard targeting active');
  await g.keyboard.press('m');
  await g.waitForSelector('.mh-chart',{visible:true});await shot(g,'chart-desktop');
  const camera=await g.evaluate(()=>[__hc.app.cam.x,__hc.app.cam.y]);
  await tap(g,'.mh-chart canvas');
  assert.notDeepEqual(await g.evaluate(()=>[__hc.app.cam.x,__hc.app.cam.y]),camera);
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  assert(await g.evaluate(()=>__hc.app.s.companies.filter(c=>c.owner===1).every(c=>c.order.kind==='hold')));
  console.log('Map and unit jump kept selection, standing orders and patrol waypoint');
  await tap(g,'.mh-orders [data-match="close"]');
  await size(g,390,844);
  console.log('Desktop-sized field pick and mouse squad selection passed');
  await tap(g,'menu');await shot(g,'field-help');await tap(g,'.mh-menu [data-match="chart"]');
  await g.waitForSelector('.mh-chart canvas',{visible:true});
  assert.equal(await g.$$eval('.mh-chart-list button',rows=>rows.length),2);
  await tap(g,close);assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[]);
  console.log('Menu opens the field map without selecting troops');
 }
 await tap(h,'general');await shot(h,'general');await tap(h,'rally');
 await all(()=>__hc.app.s.generals[0].rallyUntil>0);
 if(process.env.INTERRUPT){
  // Jump intentionally left the camera on the rival keep. Tap the squad
  // to return to its actual position before placing an on-land patrol.
  await tap(g,'squads');await tap(g,slot('pick:1'));
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  await tap(g,'patrol');
  const [start,end]=await g.evaluate(points=>points.map(([x,y])=>__hc.project(x+.5,y+.5)),route);
  await g.touchscreen.tap(...start);await g.waitForSelector('.mh-post',{visible:true});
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
  await g.touchscreen.tap(...end);
  const retry='.mh-orders [data-match="retry"]';
  await g.waitForSelector(retry,{visible:true,timeout:6000});
  assert(await g.$eval('.mh-post',el=>!el.hidden));
  await tap(h,'.mh-orders [data-match="close"]');
  await tap(h,'army');await tap(h,'recall');
  assert(await h.evaluate(()=>__hc.app.s.companies.find(c=>c.owner===0).order.kind!=='recall'));
  await wait(500);
  assert.equal(await h.evaluate(()=>__hc.app.s.tick),stopped);
  await g.evaluate(()=>window.restoreRoom());
  await Promise.all([g,h].map(p=>p.waitForFunction(t=>__hc.app.s.tick>t+8,{},stopped)));
  await tap(g,retry);
  await all(()=>__hc.app.s.companies.filter(c=>c.owner===1).at(-1).order.kind==='patrol');
  await g.waitForSelector('.mh-post',{hidden:true});
  await tap(g,'hold');
  await g.keyboard.press('1');
  assert.deepEqual(await g.evaluate(()=>__hc.app.sel),[expected]);
  console.log('Relay interruption paused and recovered, patrol retried, squad retained');
 }
 assert.deepEqual(errors,[]);
 console.log('Orders and rally synced. No page errors.',out);
}finally{await browser.close();await server.close()}
