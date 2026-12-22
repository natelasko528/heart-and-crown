// VIEW=2d or VIEW=3d, VW=390 VH=844 DPR=1 node scripts/qa.mjs scripts/hero-e2e.mjs
import assert from 'node:assert/strict';

export const waitUntil = 'domcontentloaded';
export default async function hero({page, tapSel, ff, state, shot, evalJs, drag, mdrag, VW, VH, viewMode, wait}) {
  const tap = async selector => {
    await page.waitForSelector(selector, {visible:true, timeout:30000});
    await page.$eval(selector, el=>el.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(selector), selector);
  };
  const frame = () => evalJs(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type(process.env.WALL==='1'?'34346':'1739');
  for (const step of ['tut:0','start','brief-go']) await tap('[data-s="'+step+'"]');
  await page.waitForFunction(()=>window.__hc.app.s && !window.__hc.view.pending,{timeout:60000});
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');
  assert.equal((await state()).speed,0);
  await tap('#nav-army');
  await tap('#train-militia');
  await ff(16); // Finish training. Only the simulation clock is accelerated.

  await frame();
  await shot('army');
  await tap('#general-open');
  await shot('commander');
  const get=()=>evalJs(()=>{const {s,speed,cam,settings}=window.__hc.app;
    const h=s.generals[0];
    return {name:h.order, hp:h.hp,x:h.x,y:h.y,guards:h.guards.length,time:s.time,ready:h.readyAt,yaw:h.yaw,speed,cam,three:settings.three};
  });
  const before=await get();
  console.log({before});
  const wall=process.env.WALL==='1' && await evalJs(()=>{
    const s=window.__hc.app.s,h=s.generals[0],k=s.kingdoms[0];
    h.x=k.hx-.65;h.y=k.hy+.3;h.yaw=Math.PI/2;
    return k.hx;
  });
  if(viewMode!=='fallback')await tap('#hero-enter');
  const enabled=viewMode==='3d'||process.env.HERO_GL==='1';
  if(!enabled){
    await page.waitForFunction(()=>document.querySelector('#hero-hint')?.textContent.includes('WebGL'));
    await shot('fallback');
    await tap('[data-hero="follow"]');
    assert.equal((await get()).name,'follow');
    assert.equal((await get()).speed,0);
    console.log('PASS map command after WebGL unavailable');
    return;
  }
  await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
  await frame();
  await shot('field');
  const start=await get();
  console.log({start});
  assert.equal(start.speed,1);
  assert.equal(start.three,before.three);
  if (process.env.DUEL === '1') {
    // Stage a stationary rival on each side of the general's forward arc.
    // Both attempts use the actual field control, with no time skip.
    const contact = await evalJs(()=>{
      const {s}=window.__hc.app,h=s.generals[0];
      s.war[0][1]=s.war[1][0]=1;
      s.kingdoms[1].ai.next=s.time+120;
      const pair=[-1,1].map(dir=>{
        const x=h.x+dir*Math.sin(h.yaw), y=h.y-dir*Math.cos(h.yaw);
        const c={id:s.nextId++,owner:1,type:'militia',x,y,hp:110,maxHp:110,
          order:{kind:'hold',tx:Math.floor(x),ty:Math.floor(y),k:-1},
          stance:2,ab:1000,path:[],repath:0,fight:0};
        s.companies.push(c);
        return c.id;
      });
      return pair;
    });
    await page.waitForSelector('#hero-aim.ready',{timeout:15000});
    await shot('in-reach');
    await tap('[data-hero="strike"]');
    await page.waitForFunction(()=>__hc.app.s.generals[0].strikeAt>__hc.app.s.time,{timeout:15000});
    const health=await evalJs(pair=>pair.map(id=>__hc.app.s.companies.find(c=>c.id===id).hp),contact);
    assert.equal(health[0],110);
    assert(health[1]<110);
    console.log('PASS live Strike hit the indicated opponent and spared the one behind',health);
    await tap('#hero-map');
    return;
  }
  await tap('[data-hero="guard"]');
  assert.equal((await get()).guards,1);
  await tap('[data-hero="rally"]');
  assert.ok((await get()).ready>before.time+40);
  await shot('rally');
  await tap('[data-hero="strike"]');
  // Start west of the keep and cross its entire footprint on live input.
  if(wall!==false){
    const touch=process.env.INPUT!=='mouse';
    if(touch){
      const [x,y]=await page.$eval('#hero-stick',el=>{
        const r=el.getBoundingClientRect();return [r.x+r.width*.5,r.y+r.height*.16];
      });
      await page.touchscreen.touchStart(x,y);
    }else await page.keyboard.down('w');
    await page.waitForFunction(x=>__hc.app.s.generals[0].x>x+1.05,{timeout:25000},wall);
    if(touch)await page.touchscreen.touchEnd();
    else await page.keyboard.up('w');
    await frame();
    const h=await get();
    console.log('Head-on position',h,wall);
    assert.ok(h.x>wall+1 && Math.abs(h.y-(Math.floor(start.y)+.3))<.05,'cross the keep without bouncing or teleporting');
    await shot('wall');
    await page.keyboard.press('Escape');
    return;
  }
  const turn=process.env.INPUT==='mouse'?mdrag:drag;
  await turn(VW*.23,VH*.5,VW*.77,VH*.52);
  await frame();
  const turned=await get();
  console.log({turned});
  assert.ok(Math.abs(turned.yaw-start.yaw)>.6,'look drag');
  await shot('turn');
  const stick=await page.$eval('#hero-stick',e=>{
    const r=e.getBoundingClientRect();return r.width>0?[r.x+r.width/2,r.y+r.height*.2]:null;
  });
  if(stick)await page.touchscreen.touchStart(...stick);
  else await page.keyboard.down('w');
  await page.waitForFunction(({x,y})=>{const h=window.__hc.app.s.generals[0];return Math.hypot(x-h.x,y-h.y)>.35},{timeout:9000},turned);
  if(stick)await page.touchscreen.touchEnd();
  else await page.keyboard.up('w');
  await frame();
  await shot('walk');
  if(process.env.ROTATE==='1'){
    const before=await get(),v=page.viewport();
    await page.setViewport({...v,width:v.height,height:v.width});
    await page.waitForFunction(t=>window.__hc.app.s.time>t+.2,{timeout:20000},before.time);
    await frame();
    await shot('rotated');
    assert.equal(await page.$eval('#valley',e=>Math.round(e.getBoundingClientRect().width)),v.height);
    await page.setViewport(v);
    await frame();
  }
  await tap('#hero-pause');
  const paused=await get();
  assert.equal(paused.speed,0);
  await wait(430);
  assert.deepEqual(await get(),paused);
  if(process.env.RESTORE==='1'){
    await page.waitForFunction(t=>{
      const save=JSON.parse(localStorage.getItem('hc_save_v1')||'null');
      return save?.generals?.[0]?.guards?.length===1 && save.time===t && save.resume.paused;
    },{timeout:30000},paused.time);
    await page.reload({waitUntil:'load',timeout:60000});
    await tap('[data-s="continue"]');
    await page.waitForFunction(()=>!!window.__hc.app.s && !window.__hc.view.pending,{timeout:60000});
    await frame();
    const back=await get();
    assert.deepEqual([back.x,back.y,back.hp,back.time,back.ready,back.yaw,back.three],
      [paused.x,paused.y,paused.hp,paused.time,paused.ready,paused.yaw,paused.three]);
    assert.deepEqual([back.speed,back.guards,back.name],[0,0,'hold']);
    assert.equal(await evalJs(()=>!!document.querySelector('#hero-layer.field')),false);
    assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
    await shot('autosave');
    console.log('PASS first-person autosave, no stale controls or escort, matching map');
    return;
  }
  await tap('#hero-pause');
  await tap('#hero-map');
  await frame();
  await shot('return');
  const after=await get();
  assert.equal(after.speed,before.speed);
  assert.equal(after.guards,0);
  assert.deepEqual(after.cam,before.cam);
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  assert.ok(after.time>before.time);
  await page.keyboard.press('j');
  await tap('[data-hero="recall"]');
  assert.equal((await get()).name,'recall');
  await page.keyboard.press('j');
  await tap('#hero-enter');
  await page.waitForSelector('#hero-layer.field',{visible:true,timeout:45000});
  await page.keyboard.down('a');
  await frame();
  await page.keyboard.press('Escape');
  await page.keyboard.up('a');
  await frame();
  const exited=await get();
  assert.equal(exited.name,'hold');
  await ff(3);
  const idle=await get();
  assert.equal(exited.x,idle.x);
  assert.equal(exited.y,idle.y);
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  console.log('PASS live first-person view, movement, look, escort, rally, pause and map return');
}
