// Two independent local co-op profiles. Chromium synthesizes the mic audio.
// Optional FIREFOX=1 uses Playwright. Set NO_ICE=1 to verify mic controls
// and a failed peer route on CI hosts where Chromium has no usable ICE.
import {readyRoom} from './ready-room.mjs';
import puppeteer from 'puppeteer-core';
import {createRequire} from 'node:module';
import {preview} from 'vite';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import fs from 'node:fs';

const port=Number(process.env.PORT||7962),out=process.env.OUT;
if(out)fs.mkdirSync(out,{recursive:true});
const server=await preview({preview:{port,host:'127.0.0.1',strictPort:true},logLevel:'error'});
const firefox=!!process.env.FIREFOX;
const browser=await (async()=>{
  if(firefox){
    const {firefox:engine}=createRequire(import.meta.url)('playwright');
    return engine.launch({executablePath:process.env.FIREFOX_PATH,headless:true,firefoxUserPrefs:{
      'media.navigator.streams.fake':true,'media.navigator.permission.disabled':true,
      'media.peerconnection.ice.loopback':true,'media.autoplay.default':0,'media.volume_scale':'0.0'
    }});
  }
  return puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:[
  '--no-sandbox','--disable-gpu','--mute-audio','--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding','--autoplay-policy=no-user-gesture-required']});
})().catch(e=>{server.close();throw e});
const size=(p,width,height)=>firefox?p.setViewportSize({width,height}):p.setViewport({width,height,deviceScaleFactor:1,isMobile:true,hasTouch:true});
const errors=[];
async function player(name,w,h){
  const p=await (await (firefox?browser.newContext({hasTouch:true}):browser.createBrowserContext())).newPage();
  p.setDefaultTimeout(60000);
  p.on('pageerror',e=>errors.push(e.stack||e.message));
  const install=({localOnly,noIce})=>{
    window.connections=[];
    const RTC=RTCPeerConnection;
    window.RTCPeerConnection=class extends RTC {
      constructor(config){
        super(localOnly||noIce?{iceServers:[],iceTransportPolicy:noIce?'relay':'all'}:config);
        connections.push(this);
      }
    };
    const audio=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.mics=[];
    window.deny=true;
    navigator.mediaDevices.getUserMedia=async constraints=>{
      if(window.deny)throw new DOMException('','NotAllowedError');
      const stream=await audio(constraints);
      window.mics.push(...stream.getAudioTracks());
      return stream;
    };
  };
  const options={localOnly:!!process.env.LOCAL_ICE,noIce:!!process.env.NO_ICE};
  if(firefox)await p.addInitScript(install,options);else await p.evaluateOnNewDocument(install,options);
  await size(p,w,h);
  await p.goto('http://127.0.0.1:'+port+'/multiplayer?view=2d',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#boot',firefox?{state:'hidden'}:{hidden:true});
  await p.waitForSelector('#seat-name');
  await p.type('#seat-name',name);
  return p;
}
async function tap(page,sel){
  const button=await page.waitForSelector(sel,firefox?{state:'visible'}:{visible:true});
  const {x,y,hit}=await button.evaluate(el=>{
    el.scrollIntoView({block:'nearest',behavior:'instant'});
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    return {x,y,hit:!el.disabled&&el.contains(document.elementFromPoint(x,y))&&r.height>=43.9&&r.width>=43.9};
  });
  assert(hit,'unreachable '+sel);
  await page.touchscreen.tap(x,y);await wait(120);
}
async function shot(p,name){if(out)await p.screenshot({path:out+'/'+name+'.png'})}
const open='.mh-top .mc-open',close='.mc-close',toggle='.mc-mic',text='.mc-text input';
const voice='[data-channel=voice]',allies='[data-channel=allies]',room='[data-channel=room]';
try{
  const [h,g]=await Promise.all([player('Windward',844,390),player('Alder',320,568)]);
  await tap(h,'[data-room=host]');await tap(h,'[data-room=coop]');
  const key=await h.$eval('#invite',el=>el.value);
  await g.$eval('#seat-code',(el,code)=>{el.value=code},key);
  await tap(g,'[data-room=join]');
  await g.waitForFunction(()=>document.querySelector('#waiting')?.textContent.includes('Joined'));
  await readyRoom([h,g]);
  await tap(h,'[data-room=start]');
  const both=fn=>Promise.all([h,g].map(p=>p.waitForFunction(fn)));
  await both(()=>__hc.app.s?.tick>=1);
  console.log('Two human seats joined.');
  await shot(g,'closed');
  await tap(h,open);await tap(h,text);
  await h.keyboard.type('Guard the ford. <b>West</b>');
  await h.keyboard.press('Enter');
  await g.waitForSelector('.mc-open span:not([hidden])');
  await shot(g,'unread');await tap(g,open);
  assert.equal(await g.$eval('.mc-log span',el=>el.textContent),'Guard the ford. <b>West</b>');
  assert.equal(await g.$$eval('.mc-log span b',nodes=>nodes.length),0);
  await tap(g,allies);await tap(g,text);await g.keyboard.type('Marching now. Group 1 on guard.');
  assert.equal(await g.$('.mh-group,.mh-chart'),null);
  await tap(g,'.mc-text [type=submit]');
  await h.waitForSelector('[data-channel=allies] span:not([hidden])');
  await tap(h,allies);
  await both(()=>document.querySelector('.mc-log')?.textContent.includes('Marching now.'));
  await shot(g,'allies');await shot(h,'landscape');
  await g.keyboard.type('private draft');await tap(g,room);
  assert.equal(await g.$eval(text,i=>i.value),'');
  await tap(g,allies);assert.equal(await g.$eval(text,i=>i.value),'private draft');
  await g.keyboard.press('Escape');await g.waitForSelector('.mh-communications',firefox?{state:'hidden'}:{hidden:true});
  await g.evaluate(()=>document.activeElement.blur());
  await g.keyboard.press('Enter');
  await g.waitForSelector('.mh-communications[open]');
  assert.equal(await g.evaluate(()=>document.activeElement.tagName),'INPUT');
  console.log('Room and allies text, safe markup, drafts, unread badges and keyboard separation passed.');
  await tap(g,voice);await tap(h,voice);
  assert.equal(await g.evaluate(()=>mics.length),0);
  await shot(g,'voice');
  await tap(g,'[data-call=join]');
  await g.waitForFunction(()=>document.querySelector('.mc-health').textContent.includes('Allow microphone'));
  assert.equal(await g.evaluate(()=>mics.length),0);
  await shot(g,'denied');
  await Promise.all([h,g].map(p=>p.evaluate(()=>{window.deny=false})));
  console.log('No automatic mic prompt. Permission denial reported, retry available.');
  await tap(g,'[data-call=join]');
  await h.waitForFunction(()=>document.querySelector('.mc-list')?.textContent.includes('Alder'));
  await tap(h,'[data-call=join]');
  await both(()=>mics.length===1&&!mics[0].enabled);
  await both(()=>['Connected','Unable to connect'].includes(document.querySelector('.mc-list small')?.textContent));
  const states=await Promise.all([h,g].map(p=>p.$eval('.mc-list small',el=>el.textContent)));
  const linked=states.every(state=>state==='Connected');
  if(!linked)await shot(h,'no-route');
  console.log('Both joined muted.',states);
  await tap(g,'[data-call=mic]');
  assert(await g.evaluate(()=>mics[0].enabled));
  if(linked){
    await h.waitForFunction(async()=>{
      const pc=connections.find(c=>c.connectionState==='connected'&&c.getSenders().length);
      if(!pc)return false;
      const stats=await pc.getStats();
      return Array.from(stats.values()).some(r=>r.type==='inbound-rtp'&&r.packetsReceived>0&&r.totalAudioEnergy>0);
    });
    console.log('Remote RTP carried nonzero synthetic speech.');
  }
  await tap(h,'.mc-list button');
  if(linked)assert(await h.evaluate(()=>Array.from(document.querySelectorAll('audio')).some(a=>a.muted)));
  await shot(g,linked?'connected':'unavailable');await shot(h,'listening');
  // Room-wide speech remains explicitly marked even in allied text.
  await tap(g,allies);await tap(g,text);await g.keyboard.type('v');
  assert(await g.evaluate(()=>mics[0].enabled));
  await shot(g,'live-ally');
  await tap(g,'.mc-privacy');
  assert.equal(await g.evaluate(()=>mics[0].enabled),false);
  await tap(g,voice);await tap(g,'[data-call=mic]');
  await tap(g,close);await tap(h,close);
  // Synthetic visibility events are deterministic in headless browsers.
  await g.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await g.evaluate(()=>mics[0].enabled),false);
  console.log('Mic muted on background event and remained muted on return.');
  await tap(g,toggle);
  assert.equal(await g.evaluate(()=>mics[0].enabled),true);
  for(const [w,v] of [[320,568],[390,844],[568,320],[610,768],[844,390],[1280,830]]){
    await size(g,w,v);await wait(250);
    await shot(g,'live-'+w);
    const issues=await g.$$eval('.mh-top button',bs=>bs.filter(b=>{
      const r=b.getBoundingClientRect();
      return r.left<0||r.right>innerWidth||r.height<34||!b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    }).map(b=>b.outerHTML.slice(0,65)));
    assert.deepEqual(issues,[],w+'px '+JSON.stringify(issues));
  }
  await g.keyboard.press('v');assert.equal(await g.evaluate(()=>mics[0].enabled),false);
  await g.keyboard.press('v');assert.equal(await g.evaluate(()=>mics[0].enabled),true);
  await tap(g,toggle);assert.equal(await g.evaluate(()=>mics[0].enabled),false);
  await tap(g,open);await tap(g,'[data-call=leave]');
  await h.waitForFunction(()=>!document.querySelector('.mc-list small'));
  assert.equal(await g.evaluate(()=>mics[0].readyState),'ended');
  await tap(h,open);await tap(h,'[data-call=leave]');
  assert.equal(await h.evaluate(()=>mics[0].readyState),'ended');
  assert.deepEqual(errors,[]);
  console.log('Mute controls, toolbar sizing and microphone teardown passed.');
  assert.deepEqual(states,Array(2).fill(process.env.NO_ICE?'Unable to connect':'Connected'));
}finally{await browser.close();await server.close()}
