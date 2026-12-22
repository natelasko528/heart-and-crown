// VIEW=2d HERO_GL=1 DPR=1 node scripts/qa.mjs scripts/armory-play.mjs
// Add RECORD=1 for a deterministic close-up reel of all five weapons.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function armory({page,evalJs,tapSel,shot,rect,VW,VH}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:30000});
    await page.$eval(selector,b=>b.scrollIntoView({block:'center',behavior:'instant'}));
    assert.ok(await tapSel(selector,{wait:180}),selector);
  };
  const btn=id=>'[data-hero="'+id+'"]';
  const record=!!process.env.RECORD;
  for(const key of ['new','more','pace:short'])await tap('[data-s="'+key+'"]');
  await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const key of ['tut:0','start','brief-go'])await tap('[data-s="'+key+'"]');
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&document.querySelector('#clock'));
  for(const id of ['clock','nav-army','general-open'])await tap('#'+id);
  await evalJs(()=>{
    const {app}=__hc,{s}=app,k=s.kingdoms[0],h=s.generals[0];
    app.settings.weather='clear';app.settings.light='day';
    k.res.gold=100;
    s.camps=[];s.companies=[];
    // Pick a clear courtyard so the player can see the entire attack.
    for(let n=4;n<=9;n++){
      const x=k.hx+.5,y=k.hy+(k.hy>s.h-10?-n:n)+.5;
      if([0,1,2].every(offset=>s.terrain[Math.floor(x)+Math.floor(y-offset)*s.w]<2)){
        h.x=x;h.y=y;break;
      }
    }
    h.yaw=Math.atan2(k.hx+.5-h.x,h.y-k.hy-.5);
    for(const kingdom of s.kingdoms){kingdom.ai.next=1e7;kingdom.autoAb=false}
  });
  await tap('#arm-open');
  await tap(btn('inspect:bow'));
  await tap(btn('upgrade:bow'));
  await tap(btn('equip:bow'));
  assert.deepEqual(await evalJs(()=>{const s=__hc.app.s;return [s.generals[0].armory,s.kingdoms[0].res.gold]}),
    [{equipped:'bow',levels:{bow:1}},88]);
  await shot('armory');
  await tap(btn('close-kit'));
  await tap('#hero-enter');
  await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
  await tap('#arm-open');
  await tap(btn('steady'));
  assert.equal(await evalJs(()=>localStorage.getItem('hc_steady')),'1');
  await tap(btn('steady'));
  await tap(btn('close-kit'));
  assert.equal(await evalJs(()=>__hc.app.speed),1);
  await page.waitForFunction(()=>document.querySelector('#hero-strike').textContent==='Draw');
  const point=await rect(btn('strike'));
  const client=await page.createCDPSession();
  const touch=type=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchStart'?[{x:point.x,y:point.y}]:[]});
  await touch('touchStart');
  await page.waitForFunction(()=>document.querySelector('#hero-strike').textContent==='Release');
  await page.waitForFunction(()=>__hc.view.world?.eyes?.camera.zoom===1.4);
  const centre=await evalJs(()=>{
    const b=document.getElementById('hero-aim').getBoundingClientRect();
    return Math.hypot(b.x+b.width/2-innerWidth/2,b.y+b.height/2-innerHeight/2);
  });
  assert(centre<.5,'Longbow sight must stay centred at full draw');
  await shot('touch-draw');
  await touch('touchEnd');
  await page.waitForFunction(()=>document.querySelector('#hero-strike').textContent==='Draw');
  assert.equal(await evalJs(()=>__hc.view.world.eyes.camera.zoom),1);
  await client.detach();
  console.log('PASS purchase, field armory, motion preference, touch draw and release',VW,VH);
  await evalJs(async()=>{
    const raf=window.requestAnimationFrame.bind(window),queue=[];
    window.requestAnimationFrame=fn=>queue.push(fn);
    let stamp=await new Promise(resolve=>raf(resolve));
    window.advanceArmory=async(seconds)=>{
      stamp+=seconds*1000;
      for(const fn of queue.splice(0))fn(stamp);
      await new Promise(resolve=>raf(resolve));
      return document.querySelector('#hero-strike').textContent;
    };
  });
  let number=0;
  const step=async(t=.1)=>{
    const label=await evalJs(t=>window.advanceArmory(t),t);
    if(record)await page.screenshot({type:'jpeg',quality:93,path:process.env.OUT+'/f'+String(number++).padStart(4,'0')+'.jpg'});
    return label;
  };
  const keys=['sword','spear','axe','bow','crossbow'];
  for(const [i,id] of keys.entries()){
    await page.keyboard.press(String(i+1));
    for(let n=0;n<(record?10:3);n++)await step(record?.05:.16);
    assert.equal(await evalJs(()=>__hc.app.s.generals[0].armory.equipped),id);
    await shot(id);
    await page.keyboard.down('Space');
    const last=i===4?1.35:i===3?.85:i===2?.35:i===1?.25:.2;
    let label;
    for(let n=0;n<Math.round(last/.05);n++)label=await step(.05);
    if(i>=3)assert.equal(label,'Release');
    await shot(id+'-action');
    await page.keyboard.up('Space');
    for(let n=0;n<(record?20:6);n++)await step(record?.05:.17);
    console.log('PASS',id,label);
  }
  await page.keyboard.press('b');
  await step();
  assert.ok(await rect('#armory'));
  await page.keyboard.press('Escape');
  await step();
  assert.equal(await rect('#armory'),null);
  await page.keyboard.press('Escape');
  assert.equal(await rect('#hero-layer.field'),null);
}
