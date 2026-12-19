// Two to four independent touch clients. Only the tested guest needs WebGL.
// PLAYERS=4 VIEW=3d DIRECT=1 node scripts/box-room.mjs. LIVE accepts a deployed origin.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';
import {exercise,orders,press} from './box-play.mjs';

const port=+(process.env.PORT||7549),players=+(process.env.PLAYERS||2);
const view=process.env.VIEW||'2d';
assert([2,3,4].includes(players)&&['2d','3d'].includes(view));
const out=process.env.OUT||'/tmp/box-room-'+port;
mkdirSync(out,{recursive:true});
const server=process.env.LIVE?null:await preview({build:{outDir:process.env.DIST||'dist'},preview:{port,strictPort:true},logLevel:'error'});
const url=(process.env.LIVE||'http://localhost:'+port)+'/multiplayer?view=';
const browser=await puppeteer.launch({protocolTimeout:55000,acceptInsecureCerts:!!process.env.LIVE,
  executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
  args:['--no-sandbox','--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',...(view==='3d'?['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-compositing']:['--disable-gpu'])]});
const errors=[];
async function player(i){
  const p=await (await browser.createBrowserContext()).newPage();
  p.setDefaultTimeout(65000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push(new URL(r.url()).pathname)});
  const last=i===players-1;
  await p.setViewport({width:last?+(process.env.VW||390):390,height:last?+(process.env.VH||844):844,
    isMobile:true,hasTouch:true,deviceScaleFactor:1});
  if(process.env.DIRECT!=='1')await p.evaluateOnNewDocument(()=>{window.RTCPeerConnection=undefined});
  await p.goto(url+(last?view:'2d'),{waitUntil:'domcontentloaded'});
  try{
    await p.waitForSelector('#seat-name',{visible:true});
    await p.waitForSelector('#boot',{hidden:true});
  }catch(error){
    console.error('Lobby not ready, seat',i,errors);
    await p.screenshot({path:out+'/lobby-'+i+'.png'});
    throw error;
  }
  await p.type('#seat-name',['Ash','Birch','Maple','Alder'][i]);
  return p;
}

try{
  const all=await Promise.all(Array.from({length:players},(_,i)=>player(i)));
  const host=all[0],guest=all.at(-1);
  await press(host,'[data-room=host]');
  await press(host,'[data-room=coop]');
  const roster=(p,n)=>p.waitForFunction(n=>document.querySelectorAll('#room-list li').length===n,{},n);
  for(let i=1;i<players;i++){
    await all[i].$eval('#seat-code',(el,code)=>{el.value=code},await host.$eval('#invite',el=>el.value));
    await press(all[i],'[data-room=join]');
    await roster(host,i+1);
  }
  for(const p of all.slice(1)){
    await roster(p,players);
    if(await p.$('[data-room=ready]'))await press(p,'[data-room=ready]');
  }
  await host.waitForSelector('[data-room=start]:enabled');
  await press(host,'[data-room=start]');
  await guest.bringToFront();
  console.log('Started',players,'player room. Waiting for',view,'guest.');
  await Promise.all(all.map(async (p,i)=>{
    try{
      await p.waitForFunction(()=>__hc.app.s?.tick>=3&&!__hc.view.pending,{polling:250,timeout:view==='3d'?100000:65000});
    }catch(error){
      console.error('Start timeout, seat',i,await p.evaluate(()=>({tick:__hc.app.s?.tick,loading:!!__hc.view.pending,
        failed:__hc.view.failed,ui:document.body.innerText.slice(0,200)})),errors);
      await p.screenshot({path:out+'/start-'+i+'.png'});
      throw error;
    }
  }));
  const seat=players-1;
  assert.equal(await guest.evaluate(()=>__hc.app.onlineSeat),seat);
  console.log('Host and guest are ticking.');
  const original=await orders(host,seat);
  try{
    await exercise(guest,name=>guest.screenshot({path:out+'/'+name+'.png'}),view);
  }catch(error){
    console.error('Gesture failure',error);
    await guest.screenshot({path:out+'/failure.png'});
    throw error;
  }
  // Let any erroneous guest command reach the host before checking it.
  const tick=await guest.evaluate(()=>__hc.app.s.tick);
  await host.waitForFunction(tick=>__hc.app.s.tick>=tick+6,{polling:200},tick);
  for(const p of all){
    if(p!==guest)assert.deepEqual(await p.evaluate(()=>__hc.app.sel),[]);
    assert.deepEqual(await orders(p,seat),original);
  }
  if(process.env.SAME_TYPE==='1'){
    await press(guest,'.mh-orders [data-match=close]');
    await press(guest,'[data-match=recruit]');
    await press(guest,'[data-match="train:militia"]');
    await press(guest,'.mh-heading [data-match=close]');
    await guest.waitForFunction(seat=>__hc.app.s.companies.filter(c=>c.owner===seat).length===2,{},seat);
    const before=await orders(guest,seat);
    await guest.evaluate(seat=>{
      const {app,center}=__hc,k=app.s.kingdoms[seat];
      app.cam.z=.91;
      center(k.hx,k.hy+1,.47);
    },seat);
    const {spot,ids}=await guest.evaluate(seat=>{
      const {app:{s},project}=__hc,h=s.generals[seat];
      const d=c=>Math.hypot(h.x-c.x,h.y-c.y);
      const own=s.companies.filter(c=>c.owner===seat&&c.type==='militia').sort((a,b)=>d(b)-d(a));
      return {spot:project(own[0].x,own[0].y),ids:own.map(c=>c.id)};
    },seat);
    // Deliver two ordinary taps 150ms apart, independent of CDP latency.
    const wire=await guest.createCDPSession(),start=Date.now()/1000-.2;
    const [x,y]=spot;
    try{
      await Promise.all([start,start+.15].flatMap(time=>[
        wire.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:time,touchPoints:[{x,y,id:1}]}),
        wire.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:time+.05,touchPoints:[]})
      ]));
      await guest.waitForFunction(()=>__hc.app.sel.length===2,{timeout:5000});
    }catch(error){
      await guest.screenshot({path:out+'/same-type-failure.png'});
      throw error;
    }finally{await wire.detach()}
    assert.deepEqual((await guest.evaluate(()=>__hc.app.sel)).sort(),ids.sort());
    await host.waitForFunction(tick=>__hc.app.s.tick>=tick+6,{},await guest.evaluate(()=>__hc.app.s.tick));
    assert.deepEqual(await orders(host,seat),before,'Double-tap may not order movement');
    await guest.screenshot({path:out+'/same-type.png'});
    console.log('Double-tap selected both spearmen without ordering movement');
  }
  assert.deepEqual(errors,[]);
  console.log(players,'players, ally excluded, selection local and no commands on any peer');
}finally{await browser.close();await server?.close()}
