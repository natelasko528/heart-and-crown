// Run after npm run build. Four independent browser profiles join over the
// encrypted room relay. Only the two middle seats negotiate an alliance.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const port=Number(process.env.PORT||7837);
const out=process.env.OUT||'/tmp/room-chat-'+port;
mkdirSync(out,{recursive:true});
const server=process.env.LIVE?null:await preview({preview:{port,strictPort:true},logLevel:'error'});
const browser=await puppeteer.launch({acceptInsecureCerts:!!process.env.LIVE,executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-gpu','--mute-audio','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const errors=[],pages=[];
const tap=async(p,selector)=>{
  const item=await p.waitForSelector(selector,{visible:true});
  await item.evaluate(b=>b.scrollIntoView({block:'center',behavior:'instant'}));
  await item.tap();await wait(150);
};
const shot=(p,file)=>p.screenshot({path:out+'/'+file+'.png'});
const text=p=>p.$$eval('.mc-log span',nodes=>nodes.map(n=>n.textContent));
const send=async(p,body)=>{
  await p.type('.mc-text input',body);await tap(p,'.mc-text [type=submit]');
};
const received=(p,body)=>p.waitForFunction(value=>Array.from(document.querySelectorAll('.mc-log span')).some(n=>n.textContent===value),{},body);
const confirmed=(p,body)=>p.waitForFunction(value=>Array.from(document.querySelectorAll('.mc-log .mc-self')).some(row=>
  row.querySelector('span')?.textContent===value&&row.querySelector('b')?.textContent==='You · Delivered'),{},body);
const open='.mh-top .mc-open',close='.mc-close',allies='[data-channel=allies]';
async function player(seat){
  const p=await (await browser.createBrowserContext()).newPage();
  p.setDefaultTimeout(65000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
  if(!process.env.DIRECT)await p.evaluateOnNewDocument(()=>{window.RTCPeerConnection=undefined});
  const [width,height]=[[844,390],[390,844],[768,850],[320,568]][seat];
  await p.setViewport({width,height,hasTouch:true,isMobile:true,deviceScaleFactor:1});
  await p.goto((process.env.LIVE||'http://localhost:'+port)+'/multiplayer?view=2d',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#seat-name',{visible:true});
  await p.waitForSelector('#boot',{hidden:true});
  await p.type('#seat-name',['Ember','Alder','Rowan','Ivory'][seat]);
  if(seat){
    const invite=await pages[0].waitForSelector('#invite',{visible:true});
    await p.$eval('#seat-code',(el,code)=>{el.value=code},await invite.evaluate(el=>el.value));
    await tap(p,'[data-room=join]');
    await p.waitForFunction(()=>document.querySelector('#waiting')?.textContent.includes('Joined'));
    await pages[0].waitForFunction(n=>document.querySelectorAll('#room-list li').length===n,{},seat+1);
  }else await tap(p,'[data-room=host]');
  pages.push(p);
  console.log('Joined seat',seat);
}
try{
  for(let i=0;i<4;i++)await player(i);
  const [host,a,b,rival]=pages;
  await readyRoom(pages);
  await tap(host,'[data-room=start]');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__hc.app.s?.tick>=3)));
  const room='Meet at <bridge> & ford';
  await tap(a,open);await send(a,room);
  await Promise.all([b,host,rival].map(async p=>{
    await p.waitForSelector('.mh-top .mc-open span:not([hidden])',{visible:true});
    await tap(p,open);
  }));
  await Promise.all(pages.map(async p=>{
    await received(p,room);
    assert.deepEqual(await text(p),[room]);
    assert.equal(await p.$('.mc-log bridge'),null);
  }));
  await confirmed(a,room);
  await shot(rival,'room');
  await Promise.all(pages.map(p=>tap(p,close)));
  console.log('One room message reached all four seats once and markup stayed plain text.');
  for(const [p,target] of [[a,2],[b,1]]){
    await tap(p,'.mh-dock [data-match=scores]');
    await tap(p,'[data-match="treaty:'+target+'"]');
  }
  await tap(a,'[data-match=ally]');
  await tap(b,'[data-match^="accept:"]');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__hc.app.s.war[1][2]===0)));
  await Promise.all([a,b].map(async p=>{
    await tap(p,'.mh-heading [data-match=close]');
    if(await p.$('.mh-heading [data-match=close]'))await tap(p,'.mh-heading [data-match=close]');
    await tap(p,open);await tap(p,allies);
  }));
  const privateCall='Watch the ridge';
  await send(a,privateCall);
  await Promise.all([a,b].map(p=>received(p,privateCall)));
  await confirmed(a,privateCall);
  await shot(a,'allies');
  await Promise.all([host,rival].map(async p=>{
    await tap(p,open);await tap(p,allies);
    assert(await p.$eval('.mc-text input',input=>input.disabled));
    assert.deepEqual(await text(p),[]);
  }));
  const after='Back at the keep';
  await Promise.all(pages.map(p=>tap(p,'[data-channel=room]')));
  await send(b,after);
  await Promise.all(pages.map(async p=>{
    await received(p,after);
    assert.deepEqual(await text(p),[room,after]);
    await tap(p,allies);
    assert.deepEqual(await text(p),p===a||p===b?[privateCall]:[]);
    assert(!await p.evaluate(v=>JSON.stringify(localStorage).includes(v),privateCall));
  }));
  // A draft remains unsent if the player closes chat to sign a new treaty.
  // Exercise the actual diplomacy controls while both recipients are present.
  const plan='Bring supplies to the north gate';
  await a.type('.mc-text input',plan);
  for(const [p,target] of [[a,3],[rival,1]]){
    await tap(p,close);
    await tap(p,'.mh-dock [data-match=scores]');
    await tap(p,'[data-match="treaty:'+target+'"]');
  }
  await tap(a,'[data-match=ally]');
  await tap(rival,'[data-match^="accept:"]');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__hc.app.s.war[1][3]===0)));
  for(const p of [a,rival]){
    await tap(p,'.mh-heading [data-match=close]');
    if(await p.$('.mh-heading [data-match=close]'))await tap(p,'.mh-heading [data-match=close]');
    await tap(p,open);await tap(p,allies);
  }
  await a.waitForSelector('.mc-review',{visible:true});
  assert.equal(await a.$eval('.mc-text input',el=>el.value),plan);
  assert(await a.$eval('.mc-text [type=submit]',b=>b.disabled));
  await a.focus('.mc-text input');await a.keyboard.press('Enter');
  await wait(400);
  assert.deepEqual(await text(rival),[]);
  await shot(a,'review');
  await tap(a,'.mc-review');
  await tap(a,'.mc-text [type=submit]');
  await Promise.all([a,b,rival].map(p=>received(p,plan)));
  await confirmed(a,plan);
  assert.deepEqual(await text(rival),[plan]);
  assert.deepEqual(await text(host),[]);
  console.log('Newly allied commander received only the message approved after the audience changed.');
  assert.deepEqual(errors,[]);
  console.log('Guests allied without the host. Only their logs contained the allied message. Gameplay continued and no chat was saved.');
}finally{await browser.close();await server?.close()}
