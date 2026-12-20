// Four independent mobile profiles, forced through the relay. No invite is captured.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.PORT||7813);
const out=process.env.OUT||'/tmp/war-council-'+port;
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
const pages=[];
const every=fn=>Promise.all(pages.map(fn));
async function tap(page,selector){
  const el=await page.waitForSelector(selector+':enabled',{visible:true});
  await el.evaluate(b=>b.scrollIntoView({block:'center',behavior:'instant'}));
  await el.tap();
  await wait(165);
}
const voted=(n)=>every(p=>p.waitForFunction(n=>document.querySelector('[data-room=rematch]')?.textContent.includes(n+'/4'),{},n));
try{
  pages.push(...await Promise.all([player(844,390,'Windward'),player(390,844,'Alder'),player(320,568,'Bay'),player(568,320,'Hawk')]));
  const [h,a,b,c]=pages;
  await tap(h,'[data-room=host]');
  await tap(h,'[data-room=teams]');
  for(const [i,p] of pages.entries()){
    if(!i)continue;
    const invite=await h.waitForSelector('#invite');
    await p.$eval('#seat-code',(el,v)=>{el.value=v},await invite.evaluate(el=>el.value));
    await tap(p,'[data-room=join]');
    await p.waitForSelector('[data-room=ready]:enabled');
    await h.waitForFunction(n=>document.querySelectorAll('#room-list li').length===n,{},i+1);
    assert(await h.$eval('[data-room=start]',b=>b.disabled));
  }
  console.log('All four seats joined');
  await readyRoom(pages);
  await h.select('#duration','30');
  // A guest can still be looking at a pre-confirmation roster. Wait until
  // every client displays the new rules before asking it to consent again.
  await Promise.all(pages.slice(1).map(p=>p.waitForFunction(()=>
    document.querySelector('#room-plan')?.textContent.includes('30 min'))));
  await every(p=>p.waitForFunction(()=>document.querySelectorAll('#room-list li').length===4&&
    document.querySelectorAll('#room-list li small').length===4&&
    !Array.from(document.querySelectorAll('#room-list li small')).some(el=>el.textContent.startsWith('Ready'))));
  assert(await h.$eval('[data-room=start]',b=>b.disabled));
  await readyRoom(pages);
  await tap(a,'[data-vote=straits]');
  await h.waitForFunction(()=>document.querySelector('#room-tally').textContent.includes('Straits 1'));
  await tap(b,'[data-vote=straits]');
  await every(p=>p.waitForFunction(()=>document.querySelector('#room-tally').textContent.startsWith('Straits')));
  assert(await h.$eval('[data-room=start]',b=>b.disabled));
  await tap(c,'[data-vote=classic]');
  await every(p=>p.waitForFunction(()=>document.querySelector('#room-tally').textContent.includes('Valley selected · Valley 2 / Straits 2')));
  await readyRoom(pages);
  await every(p=>p.waitForFunction(()=>Array.from(document.querySelectorAll('#room-list li small')).filter(b=>b.textContent.startsWith('Ready')).length===3));
  await every((p)=>p.evaluate(()=>{if(document.querySelector('.lodging').scrollWidth>innerWidth)throw Error('Lobby overflow')}));
  await every(p=>shot(p,'council-'+pages.indexOf(p)));
  console.log('Consent expired on rule changes and map changes. Tied vote resolved for the host.');
  await tap(h,'[data-room=start]');
  await every(p=>p.waitForFunction(()=>window.__hc?.app.s?.tick>=2));
  const seed=await h.evaluate(()=>__hc.app.s.seed);
  await every(async p=>{
    const {war,seat,teams,limit,layout}=await p.evaluate(()=>{
      const {s,onlineSeat:seat}=__hc.app;
      return {war:s.war[seat],seat,teams:s.teams,limit:s.limit,layout:s.layout};
    });
    assert.equal(seat,pages.indexOf(p));
    assert(teams&&limit===1800&&layout==='classic');
    assert.deepEqual(war,seat<2?[0,0,1,1]:[1,1,0,0]);
  });
  await tap(a,'.mh-dock [data-match=scores]');
  assert(await a.$('[data-match="treaty:0"]'));
  assert(!await a.$('[data-match="treaty:2"]'));
  await tap(a,'.mh-heading [data-match=close]');
  for(const p of [b,c]){
    await tap(p,'[data-match=menu]');
    await tap(p,'[data-match=exit]');
    await tap(p,'[data-match=surrender]');
    await p.waitForFunction(()=>!__hc.app.s.kingdoms[__hc.app.onlineSeat].alive);
  }
  await voted(0);
  for(const [i,p] of pages.entries()){
    assert.equal(await p.$eval('.mh-result .mh-heading b',b=>b.textContent),i<2?'Team victory':'Team defeat');
    await shot(p,'result-'+i);
  }
  await tap(h,'[data-room=rematch]');await voted(1);
  await tap(h,'[data-room=rematch]');await voted(0);
  for(const [i,p] of pages.entries()){
    await tap(p,'[data-room=rematch]');
    if(i<3)await voted(i+1);
  }
  await every(p=>p.waitForFunction(old=>__hc.app.s.seed!==old&&__hc.app.s.tick>=2,{},seed));
  const seeds=await every(p=>p.evaluate(()=>__hc.app.s.seed));
  assert.equal(new Set(seeds).size,1);
  await every(async p=>assert(await p.evaluate(()=>__hc.app.s.teams&&__hc.app.s.kingdoms.every(k=>k.alive))));
  await shot(a,'rematch');
  // A second chat listener left over from round one can send or show a
  // message twice. Use a guest sender so the host relay is exercised too.
  await every(p=>tap(p,'.mh-top .mc-open'));
  const body='New reign, same allies.';
  await a.type('.mc-text input',body);
  await tap(a,'.mc-text [type=submit]');
  await every(p=>p.waitForFunction(value=>Array.from(document.querySelectorAll('.mc-log span'))
    .some(n=>n.textContent===value),{},body));
  const tick=await h.evaluate(()=>__hc.app.s.tick);
  await every(p=>p.waitForFunction(n=>__hc.app.s.tick>=n+6,{},tick));
  await every(async p=>{
    const cards=await p.$$eval('.mc-log span',nodes=>nodes.map(n=>n.textContent));
    assert.equal(cards.filter(text=>text===body).length,1,'Exactly one copy at each seat after rematch');
    assert.equal(await p.$$eval('.mh-top .mc-open',nodes=>nodes.length),1);
  });
  console.log('One post-rematch guest message arrived exactly once on each seat.');
  await shot(h,'rematch-chat');
  assert.deepEqual(errors,[]);
  console.log('Four touch profiles confirmed teams, shared victory, reversible votes and a synchronized rematch PASS');
}catch(e){
  console.error('Page errors',errors.slice(0,6));
  await every(async p=>console.error(await p.evaluate(()=>({
    seat:window.__hc?.app.onlineSeat,tick:window.__hc?.app.s?.tick,
    status:document.querySelector('#waiting')?.textContent,
    room:document.querySelector('#room-tally')?.textContent,
    result:document.querySelector('.mh-result .mh-heading')?.textContent,
    header:document.querySelector('#online h1')?.textContent,
    note:document.querySelector('#room-note')?.textContent,
    buttons:Array.from(document.querySelectorAll('#online [data-room]')).map(b=>[b.dataset.room,b.disabled])
  }))));
  throw e;
}finally{await browser.close();await server?.close()}
