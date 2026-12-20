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
  if(process.env.RELOAD_HEADER==='1'){
    // Stall only the host's first compressed checkpoint, after acceptance.
    // No seat keys, command bodies or relay packets are read by this hook.
    await h.evaluate(()=>{
      const compress=window.CompressionStream,read=Response.prototype.arrayBuffer;
      window.CompressionStream=class extends compress {
        constructor(format){
          super(format);
          window.CompressionStream=compress;
          Response.prototype.arrayBuffer=async function(){
            Response.prototype.arrayBuffer=read;
            await new Promise(resolve=>window.releaseCheckpoint=resolve);
            return read.call(this);
          };
        }
      };
    });
  }
  if(process.env.RELOAD_TRANSFER==='1'){
    // Stop immediately after the checkpoint header is stored, before the
    // first recovery body can arrive. Persist only a test flag.
    await g.evaluateOnNewDocument(()=>{
      if(sessionStorage.getItem('interrupted'))return;
      let writes=0;
      const save=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        save.call(this,key,value);
        if(this===sessionStorage&&key==='hc_live_seat_v1'&&document.getElementById('recovery')&&!window.__hc?.app.s&&++writes===2){
          save.call(this,'interrupted','1');
          Storage.prototype.setItem=save;
          queueMicrotask(()=>location.reload());
        }
      };
    });
  }
  await g.reload({waitUntil:'domcontentloaded'});
  await g.waitForSelector('#recovery',{visible:true});
  if(process.env.RELOAD_HEADER==='1'){
    await h.waitForFunction(()=>typeof window.releaseCheckpoint==='function');
    await g.reload({waitUntil:'domcontentloaded'});
    await g.waitForSelector('#recovery',{visible:true});
    await h.evaluate(()=>window.releaseCheckpoint());
    console.log('Guest reloaded after host acceptance and before the checkpoint header.');
  }
  if(process.env.RELOAD_WAIT==='1'){
    await g.reload({waitUntil:'domcontentloaded'});
    await g.waitForSelector('#recovery',{visible:true});
    console.log('Guest reloaded again while waiting for the host to pause.');
  }
  await shot(g,'rejoining');
  await g.waitForFunction(()=>window.__hc?.app.s?.tick>0);
  if(process.env.RELOAD_TRANSFER==='1'){
    assert.equal(await g.evaluate(()=>sessionStorage.getItem('interrupted')),'1');
    console.log('Second reload during transfer restored the guest with the replacement ticket.');
  }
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
  // Stress only the local guest's results list. The host's live log and
  // exported replay remain authoritative and unmodified for the next check.
  if(!process.env.LIVE)await g.evaluate(()=>{
    const {log,time}=__hc.app.s;
    for(let i=1;i<=55;i++)log.push({t:time,text:'Milestone '+i,kind:'note'});
  });
  await tap(g,'[data-match=menu]');await tap(g,'[data-match=exit]');await tap(g,'[data-match=surrender]');
  await every(p=>p.waitForSelector('.mh-history summary'));
  await h.tap('.mh-history summary');
  await h.waitForSelector('.mh-history[open]',{visible:true});
  if(!process.env.LIVE){
    await g.tap('.mh-history summary');
    await g.waitForSelector('[data-history=older]',{visible:true});
    const items=()=>g.$$eval('.mh-history li',rows=>rows.map(r=>r.querySelector('span').innerText));
    const last=await items();
    assert.equal(last.length,24);
    assert(last.includes('Milestone 55'));
    await tap(g,'[data-history=older]');
    const middle=await items();
    await tap(g,'[data-history=older]');
    assert(await g.$eval('[data-history=older]',el=>el.disabled));
    assert.deepEqual([...(await items()),...middle,...last],await g.evaluate(()=>__hc.app.s.log.map(e=>e.text)));
    await tap(g,'[data-history=newer]');await tap(g,'[data-history=newer]');
    assert.deepEqual(await items(),last);
    await shot(g,'paged-history');
    console.log('Guest history fixture preserved all entries across three reversible pages.');
  }
  const visible=await h.evaluate(()=>{
    const viewport=document.querySelector('.mh-result .mh-scroll').getBoundingClientRect();
    return [...document.querySelectorAll('.mh-history li')].filter(li=>{
      const r=li.getBoundingClientRect();return r.top>=viewport.top-1&&r.bottom<=viewport.bottom+1;
    }).length;
  });
  assert(visible>=3,'At least three events should fit on the landscape results screen. Found '+visible);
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
