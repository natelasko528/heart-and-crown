// Two private mobile relay profiles recover a live seat and replay the result.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.PORT||7813);
const out=process.env.OUT||'/tmp/logbook-'+port;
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
try{
  const [h,g]=await Promise.all([player(844,390,'Lakemarch'),player(390,844,'Ashgrove')]);
  pages.push(h,g);
  await tap(h,'[data-room=host]');
  await tap(h,'[data-room=dominion]');
  await g.$eval('#seat-code',(el,secret)=>{el.value=secret},await h.$eval('#invite',el=>el.value));
  await tap(g,'[data-room=join]');
  await readyRoom(pages);
  await tap(h,'[data-room=start]');
  await every(p=>p.waitForFunction(()=>window.__hc?.app.s?.tick>=4));
  assert.equal((await g.$$('.mh-beacon')).length,3);
  await tap(g,'.mh-dock [data-match=build]');await tap(g,'[data-match="place:farm"]');await tap(g,'[data-match=confirm]');
  const built=()=>__hc.app.s.buildings.filter(b=>b.owner===1&&b.type==='farm').length===1;
  await every(p=>p.waitForFunction(built));
  await tap(h,'.mh-dock [data-match=study]');await tap(h,'[data-match="research:masonry"]');
  await every(p=>p.waitForFunction(()=>__hc.app.s.kingdoms[0].researching==='masonry'));
  const seed=await g.evaluate(()=>__hc.app.s.seed);
  const old=await g.evaluate(()=>sessionStorage.getItem('hc_live_seat_v1'));
  assert(old);
  const tick=await h.evaluate(()=>__hc.app.s.tick);
  await shot(g,'before-refresh');
  console.log('Two profiles joined, guest placed one farm and host started research.');
  await g.reload({waitUntil:'domcontentloaded'});
  await g.waitForSelector('#recovery',{visible:true});
  await shot(g,'rejoining');
  await g.waitForFunction(()=>window.__hc?.app.s?.tick>0);
  assert.equal(await g.evaluate(()=>__hc.app.onlineSeat),1);
  assert.equal(await g.evaluate(()=>__hc.app.s.seed),seed);
  assert(await g.evaluate(key=>JSON.parse(sessionStorage.getItem('hc_live_seat_v1')).key!==JSON.parse(key).key,old));
  await every(p=>p.waitForFunction(n=>__hc.app.s.tick>n+32,{},tick));
  await every(async p=>assert(await p.evaluate(built)));
  await shot(g,'restored');
  console.log('Reload restored the same seat, seed and exactly one farm after the next digest.');
  const other=await player(390,844,'Observer');
  await other.evaluate(old=>sessionStorage.setItem('hc_live_seat_v1',old),old);
  await other.reload({waitUntil:'domcontentloaded'});
  await other.waitForFunction(()=>document.querySelector('#online h1')?.textContent==='Match closed');
  assert(await other.evaluate(()=>!__hc.app.s));
  await every(async p=>assert(await p.evaluate(()=>!__hc.app.s.over)));
  console.log('Reusing a spent ticket failed without displacing the active ruler.');
  await tap(g,'[data-match=menu]');await tap(g,'[data-match=exit]');await tap(g,'[data-match=surrender]');
  await every(p=>p.waitForSelector('.mh-history summary'));
  await h.$eval('.mh-history',el=>el.open=true);
  const entries=await h.evaluate(()=>document.querySelectorAll('.mh-history li').length);
  assert.equal(entries,await h.evaluate(()=>__hc.app.s.log.length));
  await h.evaluate(()=>{
    const issue=URL.createObjectURL.bind(URL);
    URL.createObjectURL=blob=>{if(blob.type==='application/json')window.recording=blob.text();return issue(blob)};
    HTMLAnchorElement.prototype.click=()=>{};
  });
  await tap(h,'[data-room=download]');
  const book=await h.evaluate(()=>window.recording);
  assert(book&&!/Lakemarch|Ashgrove|chat|invite|ticket|voice|signal/i.test(book));
  const timeline=await h.evaluate(()=>__hc.app.s.log);
  await shot(h,'timeline');
  await other.evaluate(()=>document.querySelector('[data-room=clear]').click());
  await other.$eval('#room-replay',(input,book)=>{
    const data=new DataTransfer();data.items.add(new File([book],'saved.json',{type:'application/json'}));
    input.files=data.files;input.dispatchEvent(new Event('change'));
  },book);
  await other.waitForSelector('.mh-watch');
  for(let i=0;i<3;i++)await tap(other,'[data-watch=speed]');
  await other.waitForFunction(()=>__hc.app.s?.over);
  assert.deepEqual(await other.evaluate(()=>__hc.app.s.log),timeline);
  await shot(other,'playback');
  assert.deepEqual(errors,[]);
  console.log('Timeline and downloaded private command replay match the actual result PASS');
}catch(e){
  console.log('Page errors',errors.slice(-2));
  for(const p of pages)console.log(await p.evaluate(()=>({
    tick:window.__hc?.app.s?.tick,title:document.querySelector('#online h1')?.textContent,
    note:document.querySelector('#room-note')?.textContent,
    recovery:document.querySelector('#recovery')?.textContent,
    link:document.querySelector('#online')?.dataset.link
  })));
  throw e;
}finally{await browser.close();await server?.close()}
