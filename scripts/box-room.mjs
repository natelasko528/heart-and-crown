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
  if(!process.env.LIVE&&players===2&&view==='2d'&&process.env.DIRECT!=='1'){
    // Hold only this local guest's next relay poll. The temporary formation
    // never goes through a match tick. Restore it before resuming the link.
    await guest.evaluate(()=>{
      const fetch=window.fetch;
      window.fetch=(url,...args)=>{
        if(url!=='/api/room')return fetch(url,...args);
        return new Promise(resolve=>{window.resumeRelay=()=>{window.fetch=fetch;resolve(fetch(url,...args))}});
      };
    });
    await guest.waitForFunction(()=>!!window.resumeRelay);
    await new Promise(r=>setTimeout(r,850));
    const before=await orders(host,seat);
    const ids=await guest.evaluate(seat=>{
      const {app,center}=__hc,s=app.s,h=s.generals[seat],c=s.companies.find(c=>c.owner===seat);
      app.cam.z=1;
      center(h.x-.5,h.y-.5,.50);
      const originals=s.companies;
      const stack=Array.from({length:5},(_,i)=>({...structuredClone(c),x:h.x,y:h.y,id:s.nextId+i}));
      const busy={...stack[0],id:s.nextId+5,proj:1};
      const ally={...stack[0],id:s.nextId+6,owner:0};
      s.companies=[...originals.filter(v=>v.owner!==seat),...stack,busy,ally];
      window.restoreStack=()=>{s.companies=originals;window.resumeRelay()};
      return stack.map(c=>c.id);
    },seat);
    await new Promise(r=>setTimeout(r,500));
    const at=await guest.evaluate(seat=>{
      const h=__hc.app.s.generals[seat],r=document.querySelector('.mh-map').getBoundingClientRect();
      const [x,y]=__hc.project(h.x,h.y);
      return [r.x+x,r.y+y];
    },seat);
    const cam=()=>guest.evaluate(()=>[__hc.app.cam.x,__hc.app.cam.y,__hc.app.cam.z]);
    const initial=await cam();
    const roster='.mh-nearby:not([hidden])';
    const wire=await guest.createCDPSession();
    const shortTap=async(x,y)=>{
      const t=Date.now()/1000-.07;
      await Promise.all([
        wire.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:t,touchPoints:[{x,y,id:1}]}),
        wire.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:t+.06,touchPoints:[]})
      ]);
    };
    const pick=async selector=>{
      const center=await guest.$eval(selector,b=>{
        b.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const r=b.getBoundingClientRect();
        return [r.left+r.width/2,r.top+r.height/2];
      });
      await shortTap(...center);
    };
    const show=async()=>{
      await shortTap(...at);
      await guest.waitForSelector(roster,{visible:true,timeout:3000});
    };
    try{
      await show();
      const choices=await guest.$$eval(roster+' button',buttons=>buttons.map(b=>{
        const r=b.getBoundingClientRect();
        return {key:b.dataset.match,size:Math.min(r.width,r.height)};
      }));
      assert.deepEqual(choices.map(c=>c.key),['nearby:all','nearby:general',...ids.map(id=>'nearby:'+id),'close']);
      assert(choices.every(c=>c.size>=44));
      await guest.screenshot({path:out+'/stack.png'});
      for(const id of ids){
        await pick(roster+' [data-match="nearby:'+id+'"]');
        assert.deepEqual(await guest.evaluate(()=>__hc.app.sel),[id]);
        await show();
      }
      await pick(roster+' [data-match="nearby:general"]');
      assert(await guest.$('.mh-orders [data-match=hero]'));
      await show();
      await pick(roster+' [data-match="nearby:all"]');
      assert.deepEqual(await guest.evaluate(()=>__hc.app.sel),ids);
      assert.match(await guest.$eval('[data-stat=squad]',el=>el.textContent),/^General/);
      assert.deepEqual(await cam(),initial);
      await show();
      await pick(roster+' [data-match=close]');
      await guest.waitForSelector(roster,{hidden:true});
      await show();
      await shortTap(at[0]+80,at[1]);
      await guest.waitForSelector(roster,{hidden:true});
      await press(guest,'.mh-orders [data-match=close]');
    }catch(error){
      await guest.screenshot({path:out+'/stack-failure.png'});
      throw error;
    }finally{await wire.detach();await guest.evaluate(()=>window.restoreStack())}
    await guest.waitForFunction(tick=>__hc.app.s?.tick>=tick+5,{timeout:25000},await host.evaluate(()=>__hc.app.s.tick));
    for(const p of all)assert.deepEqual(await orders(p,seat),before);
    console.log('Five stacked companies and general, individual taps, mixed group, dismiss, no camera change or order on either peer PASS');
  }
  assert.deepEqual(errors,[]);
  console.log(players,'players, ally excluded, selection local and no commands on any peer');
}finally{await browser.close();await server?.close()}
