// Exercise the public invitation and map controls in independent browser profiles.
// ARMORY=only RELAY=1 PLAYERS=4 COOP=1 node scripts/online-e2e.mjs
// ARMORY=only ARMORY_RELOAD=1 RELAY=1 node scripts/online-e2e.mjs
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port=+(process.env.PORT||6938),out=process.env.OUT||'/tmp/skirmish';
const server=process.env.LIVE?null:await preview({build:{outDir:process.env.DIST||'dist'},preview:{port,strictPort:true},logLevel:'error'});
const url=(process.env.LIVE||'http://localhost:'+port+'/')+'?view='+(process.env.VIEW||'2d');
fs.mkdirSync(out,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--mute-audio','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
    ...(process.env.ARMORY?['--disable-accelerated-2d-canvas']:[]),
    ...(process.env.VIEW==='3d'||process.env.ARMORY?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:['--disable-gpu'])]});
const pages=[],errors=[];
const room=x=>'[data-room="'+x+'"]',act=x=>'[data-match="'+x+'"]';
async function shot(p,file){await p.screenshot({path:out+'/'+file+'.png'})}
async function tap(p,sel){
  await p.waitForSelector(sel,{visible:true,timeout:18000});
  const point=await p.$eval(sel,el=>{
    el.scrollIntoView({block:'center',behavior:'instant'});
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
  });
  assert(point.hit,'covered '+sel);
  await p.touchscreen.tap(point.x,point.y);await wait(180);
}
async function player(name,invite){
  const profile=await browser.createBrowserContext(),p=await profile.newPage();
  const i=pages.push(p)-1;
  p.setDefaultTimeout(35000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
  if(process.env.RELAY)await p.evaluateOnNewDocument(()=>{window.RTCPeerConnection=undefined});
  const [width,height]=i===0?[844,390]:i===1?[390,844]:[768,850];
  await p.setViewport({width,height,deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const start=new URL(url);
  if(invite){
    start.pathname='/multiplayer';
    start.hash='join='+invite;
  }
  await p.goto(start.href,{waitUntil:'load',timeout:90000});
  if(!invite)await p.waitForSelector('#multiplayer');
  console.log(name,await p.$eval('script[type="module"]',e=>e.src));
  // Keep a real preexisting campaign for both host and guest throughout play.
  if(i<=1)await p.evaluate(()=>{
    const solo=__hc.newGame({seed:7331,difficulty:1,layout:'classic',pace:'standard',size:'small',tutorial:false});
    sessionStorage.setItem('before',JSON.stringify(solo));
    localStorage.setItem('hc_save_v1_2',JSON.stringify(solo));
    window.dispatchEvent(new StorageEvent('storage',{key:'hc_save_v1_2'}));
  });
  if(!invite){
    await p.waitForSelector('[data-s="continue"]');
    await p.waitForSelector('#boot',{hidden:true});
    assert(await p.$eval('#multiplayer',el=>{
      const r=el.getBoundingClientRect();
      return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),'Multiplayer visible without scrolling with a saved realm');
    await shot(p,'title');
    await tap(p,'#multiplayer');
    await tap(p,room('exit'));
    await tap(p,'[data-s="new"]');
    await shot(p,'new-realm');
    await tap(p,'#multiplayer-setup');
  }
  await p.waitForSelector('#seat-name',{visible:true});
  await p.type('#seat-name',name);
  await shot(p,'lobby-'+i);
  await tap(p,room(i?'join':'host'));
  return p;
}
async function state(p){
  return p.evaluate(()=>{const s=__hc.app.s;
    return {link:document.querySelector('#online')?.dataset.link,seat:__hc.app.onlineSeat,tick:s?.tick,
      buildings:s?.buildings.map(b=>[b.type,b.owner]),tech:s?.kingdoms.map(k=>k.researching),
      orders:s?.companies.map(c=>[c.owner,c.order.kind]),winner:s?.over?.winner,
      saves:Object.keys(localStorage).filter(k=>k.startsWith('hc_save'))}});
}
async function skirmish(){
  const h=await player('Host');
  const count=Number(process.env.PLAYERS||2);
  const coop=!!process.env.COOP;
  if(coop){
    await tap(h,room('coop'));
    assert.equal(await h.$eval('#duration',el=>el.value),'30');
    await h.select('#duration','15');
    await tap(h,room('versus'));await tap(h,room('coop'));
    assert.equal(await h.$eval('#duration',el=>el.value),'15');
    await h.select('#duration','30');
    await h.select('#map-type','straits');
    await h.select('#difficulty','2');
  }
  for(let i=1;i<count;i++){
    await h.waitForSelector('#invite',{visible:true});
    const code=await h.$eval('#invite',el=>el.value.replace(/-/g,''));
    const g=await player('Guest '+i,code);
    await g.waitForFunction(()=>document.querySelector('#waiting')?.textContent.includes('Joined'));
    await h.waitForFunction(n=>document.querySelectorAll('#room-list li').length===n,{},i+1);
    console.log('Joined seat',i);
  }
  if(coop)for(const g of pages.slice(1)){
    await g.waitForFunction(n=>document.querySelector('#seat-count').textContent.includes(n+' AI kingdoms') &&
      document.querySelector('#room-plan').textContent.includes('Straits · 30 min'),{},count);
  }
  await shot(h,'ready');await readyRoom(pages);
  await tap(h,room('start'));
  await Promise.all(pages.map(p=>p.waitForFunction(()=>window.__hc.app.s?.tick>=3)));
  for(const [i,p] of pages.entries()){assert.equal((await state(p)).seat,i);await shot(p,'seat-'+i)}
  const g=pages[1];
  if(process.env.ARMORY){
    // Start on the strategy map. Only the guest changes perspective.
    const all=(fn,...args)=>Promise.all(pages.map(p=>p.waitForFunction(fn,{},...args)));
    console.log('Requesting first-person control from guest.');
    await tap(g,act('general'));await tap(g,act('hero'));
    await g.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
    console.log('Guest entered the field.');
    await tap(g,'#arm-open');
    await tap(g,'[data-hero="inspect:crossbow"]');
    await tap(g,'[data-hero="upgrade:crossbow"]');
    await all(()=>__hc.app.s.generals[1].armory?.levels.crossbow===1);
    console.log('All peers received crossbow upgrade.');
    await shot(g,'guest-upgrade');
    await tap(g,'[data-hero="equip:crossbow"]');
    await all(()=>__hc.app.s.generals[1].armory?.equipped==='crossbow');
    if(await g.$('#hero-layer.kitting'))await tap(g,'[data-hero="close-kit"]');
    await all(()=>__hc.app.s.time>=__hc.app.s.generals[1].strikeAt);
    const deadline=()=>h.evaluate(()=>__hc.app.s.generals[1].strikeAt);
    const equipped=await deadline();
    const attack=await g.waitForSelector('[data-hero="strike"]',{visible:true});
    const {x,y}=await attack.clickablePoint();
    await g.touchscreen.touchStart(x,y);
    await all(t=>__hc.app.s.generals[1].strikeAt>t && __hc.app.s.time>=__hc.app.s.generals[1].strikeAt,equipped);
    await g.waitForFunction(()=>document.querySelector('#hero-strike')?.textContent==='Release');
    const loaded=await deadline();
    await shot(g,'guest-loaded');
    await g.touchscreen.touchEnd();
    await all(t=>__hc.app.s.generals[1].strikeAt>t,loaded);
    const fired=await deadline();
    await all(t=>__hc.app.s.time>=t,fired);
    if(process.env.ARMORY_RELOAD){
      await tap(g,'[data-hero="guard"]');
      await all(()=>__hc.app.s.generals[1].guards.length>0);
      await g.reload({waitUntil:'domcontentloaded'});
      await g.waitForSelector('#recovery',{visible:true});
      await g.waitForFunction(()=>window.__hc?.app.onlineSeat===1 && __hc.app.s?.tick>0);
      await all(()=>!__hc.app.s.generals[1].guards.length);
    }else{
      await tap(g,'#hero-map');
      await g.waitForSelector('#hero-layer.field',{hidden:true});
      if(await g.$('.mh-orders '+act('close')))await tap(g,'.mh-orders '+act('close'));
    }
    await all(t=>__hc.app.s.time>=t+5,fired); // cross a checksum boundary
    for(const p of pages){
      const ranks=await p.evaluate(()=>__hc.app.s.generals.map(g=>g.armory?.levels.crossbow??0));
      assert.equal(ranks[1],1);
      assert.equal(ranks.filter(Boolean).length,1);
    }
    console.log('Guest upgrade, equipment, touch load and fire, map return and checksum passed across',count,'seats.');
    if(process.env.ARMORY==='only'){
      assert.deepEqual(errors,[]);
      return;
    }
  }
  await tap(g,act('ledger'));
  await g.waitForFunction(()=>document.querySelector('[data-stat="loyalty"]')?.textContent.includes('Loyalty') &&
    !!document.querySelector('[data-stat="ratefood"]')?.textContent);
  assert(await g.$eval('.mh-ledger',panel=>{
    const list=panel.querySelector('.mh-balances');
    return list.getBoundingClientRect().top >= panel.querySelector('.mh-heading').getBoundingClientRect().bottom &&
      list.scrollWidth<=list.clientWidth;
  }),'Economy rows fit below the panel title');
  await shot(g,'economy');
  await tap(g,'.mh-heading '+act('close'));
  await tap(g,act('build'));await tap(g,act('place:farm'));await shot(g,'placement');await tap(g,act('confirm'));
  await tap(h,act('study'));await tap(h,act('research:masonry'));
  await Promise.all(pages.map(p=>p.waitForFunction(()=>{const s=__hc.app.s;return s?.buildings.some(b=>b.owner===1&&b.type==='farm')&&s.kingdoms[0].researching==='masonry'})));
  await tap(g,act('army'));await tap(g,act('hold'));
  await tap(h,act('recruit'));await tap(h,act('train:militia'));
  await tap(h,'.mh-heading '+act('close'));
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__hc.app.s?.kingdoms[0].training.length===1)));
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__hc.app.s?.tick>52)));
  for(const p of pages){
    const snapshot=await state(p);console.log(snapshot);
    assert.equal(snapshot.buildings.filter(([b,k])=>b==='farm'&&k===1).length,1);
    assert.equal(snapshot.tech[1],null);
    if(process.env.RELAY)assert(snapshot.link.includes('Relay'));
    if(process.env.DIRECT)assert(snapshot.link.includes('Direct'));
    assert.deepEqual(snapshot.saves,p===g||p===h?['hc_save_v1_2']:[]);
  }
  {
    const all=fn=>Promise.all(pages.map(p=>p.waitForFunction(fn)));
    if(coop){
      await all(()=>{const s=__hc.app.s;return s.coop && s.limit===1800 && s.difficulty===2 &&
        s.kingdoms.filter(k=>!k.human && k.ai.next>10).length===s.kingdoms.length/2});
    }
    await tap(h,'.mh-dock '+act('scores'));
    await tap(g,'.mh-dock '+act('scores'));
    await shot(g,'realms');
    await tap(h,act('treaty:1'));
    await tap(g,act('treaty:0'));
    if(!coop){
      await tap(h,act('ally'));
      await tap(g,act('decline:1'));
      await h.waitForSelector(act('ally'));
      await tap(h,act('ally'));
      await tap(g,act('accept:2'));
    }
    await all(()=>__hc.app.s.war[0][1]===0);
    await h.waitForSelector('[data-cargo=give]');
    await h.select('[data-cargo=give]','timber');
    await h.select('[data-cargo=want]','food');
    await tap(h,act('trade'));
    await g.waitForSelector('[data-match^="accept:"]');
    await shot(g,'proposal');
    await tap(g,'[data-match^="accept:"]');
    await all(()=>!!__hc.app.s.treaties?.pairs[0]?.route);
    await g.waitForSelector('[data-match^="cancel:"]',{visible:true});
    await tap(g,act('gift'));
    await all(()=>__hc.app.s.treaties.pairs[0].receipt.includes('gold'));
    await tap(h,act('trace'));
    await shot(h,'caravan');
    await tap(h,'.mh-dock '+act('scores'));
    await tap(h,act('ping:0'));
    if(coop)await all(()=>!!__hc.app.s.signals?.[0]);
    else{
      await Promise.all([h,g].map(p=>p.waitForFunction(()=>!!__hc.app.s.signals?.[0])));
      const sent=await h.evaluate(()=>__hc.app.s.signals[0].tick);
      for(const p of pages.slice(2)){
        await p.waitForFunction(t=>__hc.app.s.tick>=t+5,{},sent);
        assert.equal(await p.evaluate(()=>__hc.app.s.signals?.[0]),undefined,'Rival received private signal');
      }
      if(count>2)console.log('Allied signal verified absent from rival guests');
    }
    await tap(h,'.mh-heading '+act('close'));
    await tap(h,act('general'));await tap(h,act('rally'));
    await all(()=>__hc.app.s.generals[0].rallyUntil>0);
    await tap(h,'.mh-orders '+act('close'));
    await all(()=>__hc.app.s.treaties.pairs[0].route?.delivered>0);
    await shot(g,'delivered');
    await tap(g,'[data-match^="cancel:"]');
    await all(()=>!__hc.app.s.treaties.pairs[0].route);
    await g.waitForSelector("[data-cargo=give]",{visible:true});
    await tap(g,'.mh-partner '+act('scores'));
    await tap(g,'.mh-heading '+act('close'));
    console.log('Synchronized diplomacy, delivery, cancellation, signals, rally and aid passed.');
  }
  for(const p of (coop?pages:pages.slice(1)).slice().reverse()){
    await tap(p,act('menu'));
    const next=await p.waitForSelector(act('exit'),{visible:true});
    await next.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    const {x,y}=await next.clickablePoint();
    await p.touchscreen.tap(x,y);
    await p.touchscreen.tap(x,y);
    if(!await p.$(act('surrender'))){
      assert(await p.$eval('.mh',()=>__hc.app.s.kingdoms[__hc.app.onlineSeat].alive));
      if(!await p.$(act('exit')))await tap(p,act('menu'));
      await tap(p,act('exit'));
    }
    await p.waitForSelector('[data-match="surrender"]:enabled');
    await tap(p,act('surrender'));
  }
  await Promise.all(pages.map(p=>p.waitForFunction(coop=>{
    const s=__hc.app.s;
    return s?.over && (coop?!s.kingdoms[s.over.winner].human:s.over.winner===0);
  },{},coop)));
  assert.equal(new Set((await Promise.all(pages.map(state))).map(s=>s.winner)).size,1);
  await shot(h,'winner');await shot(g,'defeat');
  for(const p of pages)assert.deepEqual((await state(p)).saves,p===g||p===h?['hc_save_v1_2']:[]);
  for(const p of [g,h])assert(await p.evaluate(()=>sessionStorage.getItem('before')===localStorage.getItem('hc_save_v1_2')));
  assert.deepEqual(errors,[]);
  console.log('Private skirmish passed, matching winner across',pages.length,'profiles, no solo writes or page errors');
}
try{
  await skirmish();
}catch(e){
  console.log(errors.slice(0,6));
  for(const [i,p] of pages.entries()){
    console.log(i,await state(p),await p.evaluate(()=>document.querySelector('#online')?.innerText.replace(/[A-Z2-9-]{20,}/g,'[invite]').slice(0,390)));
    await shot(p,'failed-'+i);
  }
  throw e;
}finally{
  await browser.close();await server?.close();
}
